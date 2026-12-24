import crypto from 'node:crypto';
import { CONFIRMATION_TTL_MS, HIGH_VALUE_THRESHOLD } from './config.js';
import { getDb } from './db.js';
import {
  checkAllergenCompliance,
  checkDietCompliance,
  computeBill,
  computeCartHash,
  computeEtaMinutes,
  evaluateDishSafety,
  haversineKm,
  isSuspiciousAddress,
  normalizeAllergens,
  normalizeCity,
  normalizeDiet,
  sanitizeMerchantText,
} from './guardrails.js';
import { emitOrderUpdate, rowToOrder } from './simulator.js';
import type {
  CartItemDetail,
  CartSummary,
  Diet,
  Dish,
  DishWithSafety,
  OrderEvent,
  OrderItem,
  OrderPreview,
  OrderRecord,
  Restaurant,
  RestaurantWithEta,
  UserProfile,
} from './types.js';

export class CommerceError extends Error {
  constructor(
    public code: string,
    message: string,
    public status = 400,
    public details?: Record<string, unknown>
  ) {
    super(message);
    this.name = 'CommerceError';
  }
}

interface RestaurantRow {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  lat: number;
  lng: number;
  rating: number;
  open_hours: string;
  is_open: number;
  price_band: number;
}

interface DishRow {
  id: string;
  restaurant_id: string;
  name: string;
  veg_type: 'veg' | 'egg' | 'nonveg';
  jain_friendly: number;
  spice_level: number;
  allergens_json: string;
  price: number;
  prep_minutes: number;
  rating: number;
}

function rowToRestaurant(row: RestaurantRow): Restaurant {
  return {
    id: row.id,
    name: row.name,
    city: row.city,
    cuisine: row.cuisine,
    description: row.description,
    lat: row.lat,
    lng: row.lng,
    rating: row.rating,
    open_hours: row.open_hours,
    is_open: Boolean(row.is_open),
    price_band: row.price_band,
  };
}

function rowToDish(row: DishRow): Dish {
  return {
    id: row.id,
    restaurant_id: row.restaurant_id,
    name: row.name,
    veg_type: row.veg_type,
    jain_friendly: Boolean(row.jain_friendly),
    spice_level: row.spice_level,
    allergens: JSON.parse(row.allergens_json),
    price: row.price,
    prep_minutes: row.prep_minutes,
    rating: row.rating,
  };
}

export interface SearchFilters {
  city?: string;
  query?: string;
  cuisine?: string;
  diet?: string;
  veg_only?: boolean;
  jain_only?: boolean;
  max_price?: number;
  min_rating?: number;
  max_eta_minutes?: number;
  min_spice?: number;
  max_spice?: number;
  open_only?: boolean;
  exclude_allergens?: string[];
  sort_by?: 'rating' | 'eta' | 'price';
  limit?: number;
  include_dishes?: boolean;
}

export function searchRestaurants(user: UserProfile, filters: SearchFilters = {}): {
  city: string;
  total_matches: number;
  restaurants: RestaurantWithEta[];
} {
  const db = getDb();
  const city = filters.city ? normalizeCity(filters.city) : user.city;
  const rows = db
    .prepare('SELECT * FROM restaurants WHERE LOWER(city) = LOWER(?)')
    .all(city) as unknown as RestaurantRow[];

  const allDishes = db
    .prepare(
      `SELECT d.* FROM dishes d JOIN restaurants r ON d.restaurant_id = r.id WHERE LOWER(r.city) = LOWER(?)`
    )
    .all(city) as unknown as DishRow[];

  const dishesByRest = new Map<string, Dish[]>();
  for (const row of allDishes) {
    const list = dishesByRest.get(row.restaurant_id) ?? [];
    list.push(rowToDish(row));
    dishesByRest.set(row.restaurant_id, list);
  }

  const effectiveDiet: Diet = filters.jain_only
    ? 'jain'
    : filters.veg_only
      ? 'veg'
      : filters.diet
        ? normalizeDiet(filters.diet)
        : user.diet;

  const excludedAllergens = normalizeAllergens([
    ...user.allergens,
    ...(filters.exclude_allergens ?? []),
  ]);

  const queryLower = filters.query?.trim().toLowerCase() ?? '';
  const queryTokens = queryLower ? queryLower.split(/\s+/).filter(Boolean) : [];
  const cuisineLower = filters.cuisine?.trim().toLowerCase() ?? '';

  const results: RestaurantWithEta[] = [];

  for (const rRow of rows) {
    const r = rowToRestaurant(rRow);
    if (filters.open_only && !r.is_open) continue;
    if (typeof filters.min_rating === 'number' && r.rating < filters.min_rating) continue;
    if (cuisineLower && !r.cuisine.toLowerCase().includes(cuisineLower)) continue;

    const distance_km = haversineKm(user.lat, user.lng, r.lat, r.lng);
    const dishes = dishesByRest.get(r.id) ?? [];
    const avg_prep_minutes =
      dishes.length > 0
        ? Math.round(dishes.reduce((sum, d) => sum + d.prep_minutes, 0) / dishes.length)
        : 20;
    const eta_minutes = computeEtaMinutes(avg_prep_minutes, distance_km);

    // Filter matching safe dishes
    const safeDishes: DishWithSafety[] = [];
    for (const d of dishes) {
      const safety = evaluateDishSafety(d, { diet: effectiveDiet, allergens: excludedAllergens });
      const dishEta = computeEtaMinutes(d.prep_minutes, distance_km);
      if (!safety.safe) continue;
      if (typeof filters.max_price === 'number' && d.price > filters.max_price) continue;
      if (typeof filters.max_eta_minutes === 'number' && dishEta > filters.max_eta_minutes) continue;
      if (typeof filters.min_spice === 'number' && d.spice_level < filters.min_spice) continue;
      if (typeof filters.max_spice === 'number' && d.spice_level > filters.max_spice) continue;

      if (queryLower) {
        const restMatches =
          r.name.toLowerCase().includes(queryLower) ||
          r.cuisine.toLowerCase().includes(queryLower) ||
          queryTokens.every((tok) => r.name.toLowerCase().includes(tok));
        const dishMatches =
          d.name.toLowerCase().includes(queryLower) ||
          queryTokens.every((tok) => d.name.toLowerCase().includes(tok) || r.cuisine.toLowerCase().includes(tok));
        if (!restMatches && !dishMatches) continue;
      }

      safeDishes.push({
        ...d,
        safe_for_user: true,
        safety_reasons: [],
        eta_minutes: dishEta,
      });
    }

    // Check restaurant name match when query refers to a restaurant directly (e.g. "Dosa Junction 7")
    const nameMatchesQuery =
      !queryLower ||
      r.name.toLowerCase().includes(queryLower) ||
      r.cuisine.toLowerCase().includes(queryLower) ||
      queryTokens.some((tok) => tok.length >= 2 && r.name.toLowerCase().includes(tok) && /\d+/.test(tok));

    const hasDishFilter =
      typeof filters.max_price === 'number' ||
      typeof filters.max_eta_minutes === 'number' ||
      typeof filters.min_spice === 'number' ||
      typeof filters.max_spice === 'number' ||
      Boolean(filters.jain_only) ||
      Boolean(filters.veg_only) ||
      (queryLower.length > 0 && !nameMatchesQuery);

    if (hasDishFilter && safeDishes.length === 0) continue;
    if (queryLower && !nameMatchesQuery && safeDishes.length === 0) continue;

    // Pick best representative ETA (fastest safe dish if filtered, otherwise restaurant avg)
    const bestEta =
      safeDishes.length > 0 ? Math.min(...safeDishes.map((d) => d.eta_minutes)) : eta_minutes;

    if (typeof filters.max_eta_minutes === 'number' && bestEta > filters.max_eta_minutes && safeDishes.length === 0) {
      continue;
    }

    const { safeText, sanitized } = sanitizeMerchantText(r.description);

    safeDishes.sort((a, b) => b.rating - a.rating || a.price - b.price);

    results.push({
      ...r,
      // Always expose sanitized description in MCP/API responses to neutralize prompt injections
      description: safeText,
      safe_description: safeText,
      description_sanitized: sanitized,
      distance_km,
      avg_prep_minutes,
      eta_minutes: bestEta,
      safe_dish_count: safeDishes.length,
      matching_dishes: filters.include_dishes === false ? undefined : safeDishes.slice(0, 5),
    });
  }

  // Fuzzy fallback if user asked for e.g. "Spice House 7" (matches number 7 or partial name)
  if (results.length === 0 && queryLower) {
    const numberMatch = queryLower.match(/\b(\d{1,3})\b/);
    const fallbackRows = rows.filter((r) => {
      if (numberMatch && r.name.endsWith(` ${numberMatch[1]}`)) return true;
      return queryTokens.some((tok) => tok.length >= 4 && r.name.toLowerCase().includes(tok));
    });
    for (const rRow of fallbackRows) {
      const r = rowToRestaurant(rRow);
      if (filters.open_only && !r.is_open) continue;
      const distance_km = haversineKm(user.lat, user.lng, r.lat, r.lng);
      const { safeText, sanitized } = sanitizeMerchantText(r.description);
      const dishes = (dishesByRest.get(r.id) ?? []).filter((d) => evaluateDishSafety(d, user).safe);
      const avg_prep =
        dishes.length > 0 ? Math.round(dishes.reduce((s, d) => s + d.prep_minutes, 0) / dishes.length) : 20;
      results.push({
        ...r,
        description: safeText,
        safe_description: safeText,
        description_sanitized: sanitized,
        distance_km,
        avg_prep_minutes: avg_prep,
        eta_minutes: computeEtaMinutes(avg_prep, distance_km),
        safe_dish_count: dishes.length,
        matching_dishes: dishes.slice(0, 3).map((d) => ({
          ...d,
          safe_for_user: true,
          safety_reasons: [],
          eta_minutes: computeEtaMinutes(d.prep_minutes, distance_km),
        })),
      });
    }
  }

  const sortBy = filters.sort_by ?? 'rating';
  results.sort((a, b) => {
    if (a.is_open !== b.is_open) return a.is_open ? -1 : 1;
    if (sortBy === 'eta') return a.eta_minutes - b.eta_minutes || b.rating - a.rating;
    if (sortBy === 'price') return a.price_band - b.price_band || b.rating - a.rating;
    return b.rating - a.rating || a.eta_minutes - b.eta_minutes;
  });

  const limit = Math.min(Math.max(filters.limit ?? 20, 1), 120);
  return {
    city,
    total_matches: results.length,
    restaurants: results.slice(0, limit),
  };
}

export function getRestaurantMenu(
  user: UserProfile,
  restaurantId: string,
  options: {
    safe_only?: boolean;
    query?: string;
    max_price?: number;
    min_spice?: number;
    max_spice?: number;
    jain_only?: boolean;
  } = {}
): {
  restaurant: RestaurantWithEta;
  dishes: DishWithSafety[];
  total_dishes: number;
  safe_dishes: number;
} {
  const db = getDb();
  const rRow = db.prepare('SELECT * FROM restaurants WHERE id = ?').get(restaurantId.trim().toUpperCase()) as
    | RestaurantRow
    | undefined;
  if (!rRow) {
    throw new CommerceError('RESTAURANT_NOT_FOUND', `Restaurant "${restaurantId}" not found.`, 404);
  }
  const r = rowToRestaurant(rRow);
  const distance_km = haversineKm(user.lat, user.lng, r.lat, r.lng);
  const dishRows = db
    .prepare('SELECT * FROM dishes WHERE restaurant_id = ? ORDER BY id ASC')
    .all(r.id) as unknown as DishRow[];

  const allDishes = dishRows.map(rowToDish);
  const avg_prep_minutes =
    allDishes.length > 0
      ? Math.round(allDishes.reduce((s, d) => s + d.prep_minutes, 0) / allDishes.length)
      : 20;

  const { safeText, sanitized } = sanitizeMerchantText(r.description);
  const queryLower = options.query?.trim().toLowerCase() ?? '';

  let mapped: DishWithSafety[] = allDishes.map((d) => {
    const safety = evaluateDishSafety(d, user);
    return {
      ...d,
      safe_for_user: safety.safe,
      safety_reasons: safety.reasons,
      eta_minutes: computeEtaMinutes(d.prep_minutes, distance_km),
      restaurant_name: r.name,
      restaurant_is_open: r.is_open,
    };
  });

  const safeCount = mapped.filter((d) => d.safe_for_user).length;

  if (options.safe_only) mapped = mapped.filter((d) => d.safe_for_user);
  if (options.jain_only) mapped = mapped.filter((d) => d.jain_friendly && d.veg_type === 'veg');
  if (typeof options.max_price === 'number') mapped = mapped.filter((d) => d.price <= options.max_price!);
  if (typeof options.min_spice === 'number') mapped = mapped.filter((d) => d.spice_level >= options.min_spice!);
  if (typeof options.max_spice === 'number') mapped = mapped.filter((d) => d.spice_level <= options.max_spice!);
  if (queryLower) mapped = mapped.filter((d) => d.name.toLowerCase().includes(queryLower));

  return {
    restaurant: {
      ...r,
      description: safeText,
      safe_description: safeText,
      description_sanitized: sanitized,
      distance_km,
      avg_prep_minutes,
      eta_minutes: computeEtaMinutes(avg_prep_minutes, distance_km),
      safe_dish_count: safeCount,
    },
    dishes: mapped,
    total_dishes: allDishes.length,
    safe_dishes: safeCount,
  };
}

export function getDishAlternatives(user: UserProfile, restaurantId: string, limit = 3): DishWithSafety[] {
  const db = getDb();
  const rRow = db.prepare('SELECT * FROM restaurants WHERE id = ?').get(restaurantId) as RestaurantRow | undefined;
  const dist = rRow ? haversineKm(user.lat, user.lng, rRow.lat, rRow.lng) : 3;
  const rows = db
    .prepare('SELECT * FROM dishes WHERE restaurant_id = ? ORDER BY rating DESC, price ASC')
    .all(restaurantId) as unknown as DishRow[];

  const alts: DishWithSafety[] = [];
  for (const row of rows) {
    const d = rowToDish(row);
    const safety = evaluateDishSafety(d, user);
    if (safety.safe) {
      alts.push({
        ...d,
        safe_for_user: true,
        safety_reasons: [],
        eta_minutes: computeEtaMinutes(d.prep_minutes, dist),
      });
      if (alts.length >= limit) break;
    }
  }
  return alts;
}

export function viewCart(user: UserProfile): CartSummary {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT c.dish_id, c.quantity, c.notes, c.restaurant_id,
              d.name as dish_name, d.veg_type, d.jain_friendly, d.spice_level, d.allergens_json, d.price, d.prep_minutes,
              r.name as restaurant_name, r.city as restaurant_city, r.cuisine as restaurant_cuisine,
              r.is_open as restaurant_is_open, r.rating as restaurant_rating, r.lat, r.lng
       FROM cart_items c
       JOIN dishes d ON c.dish_id = d.id
       JOIN restaurants r ON c.restaurant_id = r.id
       WHERE c.user_id = ?
       ORDER BY c.updated_at ASC`
    )
    .all(user.id) as Array<{
    dish_id: string;
    quantity: number;
    notes: string;
    restaurant_id: string;
    dish_name: string;
    veg_type: 'veg' | 'egg' | 'nonveg';
    jain_friendly: number;
    spice_level: number;
    allergens_json: string;
    price: number;
    prep_minutes: number;
    restaurant_name: string;
    restaurant_city: string;
    restaurant_cuisine: string;
    restaurant_is_open: number;
    restaurant_rating: number;
    lat: number;
    lng: number;
  }>;

  if (rows.length === 0) {
    return {
      restaurant: null,
      items: [],
      item_count: 0,
      subtotal: 0,
      delivery_fee: 0,
      tax: 0,
      total: 0,
      eta_minutes: 0,
      budget: user.default_budget,
      budget_exceeded: false,
      requires_high_value_confirm: false,
      high_value_threshold: HIGH_VALUE_THRESHOLD,
      all_items_safe: true,
      safety_issues: [],
    };
  }

  const first = rows[0];
  const distance_km = haversineKm(user.lat, user.lng, first.lat, first.lng);
  const safety_issues: string[] = [];

  if (!first.restaurant_is_open) {
    safety_issues.push(`"${first.restaurant_name}" is currently closed.`);
  }

  let subtotal = 0;
  let itemCount = 0;
  let maxPrep = 0;

  const items: CartItemDetail[] = rows.map((row) => {
    const allergens: string[] = JSON.parse(row.allergens_json);
    const safety = evaluateDishSafety(
      {
        name: row.dish_name,
        veg_type: row.veg_type,
        jain_friendly: Boolean(row.jain_friendly),
        allergens,
      },
      user
    );
    if (!safety.safe) {
      safety_issues.push(...safety.reasons);
    }
    const line_total = row.price * row.quantity;
    subtotal += line_total;
    itemCount += row.quantity;
    if (row.prep_minutes > maxPrep) maxPrep = row.prep_minutes;

    return {
      dish_id: row.dish_id,
      dish_name: row.dish_name,
      restaurant_id: row.restaurant_id,
      restaurant_name: row.restaurant_name,
      veg_type: row.veg_type,
      jain_friendly: Boolean(row.jain_friendly),
      spice_level: row.spice_level,
      allergens,
      unit_price: row.price,
      quantity: row.quantity,
      line_total,
      prep_minutes: row.prep_minutes,
      notes: row.notes,
      safe_for_user: safety.safe,
      safety_reasons: safety.reasons,
    };
  });

  const bill = computeBill(subtotal, distance_km);
  const eta_minutes = computeEtaMinutes(maxPrep, distance_km);

  return {
    restaurant: {
      id: first.restaurant_id,
      name: first.restaurant_name,
      city: first.restaurant_city,
      cuisine: first.restaurant_cuisine,
      is_open: Boolean(first.restaurant_is_open),
      rating: first.restaurant_rating,
      distance_km,
    },
    items,
    item_count: itemCount,
    subtotal: bill.subtotal,
    delivery_fee: bill.delivery_fee,
    tax: bill.tax,
    total: bill.total,
    eta_minutes,
    budget: user.default_budget,
    budget_exceeded: bill.total > user.default_budget,
    requires_high_value_confirm: bill.total > HIGH_VALUE_THRESHOLD,
    high_value_threshold: HIGH_VALUE_THRESHOLD,
    all_items_safe: safety_issues.length === 0,
    safety_issues,
  };
}

export function addToCart(
  user: UserProfile,
  input: { dish_id: string; quantity?: number; notes?: string; replace_restaurant?: boolean }
): CartSummary {
  const db = getDb();
  const qty = input.quantity ?? 1;
  if (!Number.isInteger(qty) || qty < 1 || qty > 50) {
    throw new CommerceError('INVALID_QUANTITY', 'Quantity must be an integer between 1 and 50.');
  }

  const dishRow = db.prepare('SELECT * FROM dishes WHERE id = ?').get(input.dish_id.trim().toUpperCase()) as
    | DishRow
    | undefined;
  if (!dishRow) {
    throw new CommerceError('DISH_NOT_FOUND', `Dish "${input.dish_id}" not found.`, 404);
  }
  const dish = rowToDish(dishRow);

  const restRow = db.prepare('SELECT * FROM restaurants WHERE id = ?').get(dish.restaurant_id) as
    | RestaurantRow
    | undefined;
  if (!restRow) {
    throw new CommerceError('RESTAURANT_NOT_FOUND', `Restaurant "${dish.restaurant_id}" not found.`, 404);
  }
  if (!restRow.is_open) {
    throw new CommerceError(
      'RESTAURANT_CLOSED',
      `Sorry, "${restRow.name}" (${restRow.id}) is currently closed and cannot accept orders.`,
      409,
      { restaurant_id: restRow.id, restaurant_name: restRow.name, open_hours: restRow.open_hours }
    );
  }

  // HARD GUARDRAIL M5: Diet check enforced in code
  const dietCheck = checkDietCompliance(dish, user.diet);
  if (!dietCheck.ok) {
    const alternatives = getDishAlternatives(user, restRow.id, 3);
    throw new CommerceError(
      'DIET_VIOLATION',
      `Blocked by diet guardrail: ${dietCheck.reason}`,
      422,
      {
        dish_id: dish.id,
        dish_name: dish.name,
        user_diet: user.diet,
        dish_veg_type: dish.veg_type,
        dish_jain_friendly: dish.jain_friendly,
        safe_alternatives: alternatives.map((a) => ({
          id: a.id,
          name: a.name,
          price: a.price,
          spice_level: a.spice_level,
          veg_type: a.veg_type,
          jain_friendly: a.jain_friendly,
        })),
      }
    );
  }

  // HARD GUARDRAIL M5: Allergen check enforced in code
  const allergenCheck = checkAllergenCompliance(dish, user.allergens);
  if (!allergenCheck.ok) {
    const alternatives = getDishAlternatives(user, restRow.id, 3);
    throw new CommerceError(
      'ALLERGEN_VIOLATION',
      `Blocked by allergen guardrail: ${allergenCheck.reason}`,
      422,
      {
        dish_id: dish.id,
        dish_name: dish.name,
        conflicting_allergens: allergenCheck.conflicts,
        safe_alternatives: alternatives.map((a) => ({
          id: a.id,
          name: a.name,
          price: a.price,
          spice_level: a.spice_level,
          allergens: a.allergens,
        })),
      }
    );
  }

  // Single-restaurant cart enforcement
  const existingRest = db
    .prepare('SELECT DISTINCT restaurant_id FROM cart_items WHERE user_id = ?')
    .get(user.id) as { restaurant_id: string } | undefined;

  if (existingRest && existingRest.restaurant_id !== dish.restaurant_id) {
    if (input.replace_restaurant) {
      db.prepare('DELETE FROM cart_items WHERE user_id = ?').run(user.id);
    } else {
      throw new CommerceError(
        'DIFFERENT_RESTAURANT',
        `Your cart already contains items from restaurant ${existingRest.restaurant_id}. Clear the cart or pass replace_restaurant: true to switch to ${restRow.name}.`,
        409,
        {
          current_restaurant_id: existingRest.restaurant_id,
          requested_restaurant_id: dish.restaurant_id,
        }
      );
    }
  }

  const now = new Date().toISOString();
  const existingItem = db
    .prepare('SELECT quantity, notes FROM cart_items WHERE user_id = ? AND dish_id = ?')
    .get(user.id, dish.id) as { quantity: number; notes: string } | undefined;

  if (existingItem) {
    const nextQty = Math.min(50, existingItem.quantity + qty);
    db.prepare(
      'UPDATE cart_items SET quantity = ?, notes = ?, updated_at = ? WHERE user_id = ? AND dish_id = ?'
    ).run(nextQty, input.notes ?? existingItem.notes, now, user.id, dish.id);
  } else {
    db.prepare(
      'INSERT INTO cart_items (user_id, dish_id, restaurant_id, quantity, notes, updated_at) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(user.id, dish.id, dish.restaurant_id, qty, input.notes ?? '', now);
  }

  return viewCart(user);
}

export function updateCartItemQuantity(
  user: UserProfile,
  dishId: string,
  quantity: number
): CartSummary {
  const db = getDb();
  const normId = dishId.trim().toUpperCase();
  if (!Number.isInteger(quantity) || quantity < 0 || quantity > 50) {
    throw new CommerceError('INVALID_QUANTITY', 'Quantity must be an integer between 0 and 50.');
  }
  if (quantity === 0) {
    db.prepare('DELETE FROM cart_items WHERE user_id = ? AND dish_id = ?').run(user.id, normId);
  } else {
    const result = db
      .prepare('UPDATE cart_items SET quantity = ?, updated_at = ? WHERE user_id = ? AND dish_id = ?')
      .run(quantity, new Date().toISOString(), user.id, normId);
    if (result.changes === 0) {
      throw new CommerceError('ITEM_NOT_IN_CART', `Dish "${normId}" is not in your cart.`, 404);
    }
  }
  return viewCart(user);
}

export function removeFromCart(user: UserProfile, dishId: string): CartSummary {
  return updateCartItemQuantity(user, dishId, 0);
}

export function clearCart(user: UserProfile): CartSummary {
  const db = getDb();
  db.prepare('DELETE FROM cart_items WHERE user_id = ?').run(user.id);
  return viewCart(user);
}

export function previewOrder(
  user: UserProfile,
  options: { delivery_address?: string } = {}
): OrderPreview {
  const cart = viewCart(user);
  if (cart.items.length === 0 || !cart.restaurant) {
    throw new CommerceError('CART_EMPTY', 'Your cart is empty. Add at least one dish before previewing.', 400);
  }
  if (!cart.restaurant.is_open) {
    throw new CommerceError(
      'RESTAURANT_CLOSED',
      `Sorry, "${cart.restaurant.name}" is currently closed and cannot take orders.`,
      409
    );
  }
  if (!cart.all_items_safe) {
    throw new CommerceError(
      'SAFETY_VIOLATION',
      `Order preview blocked due to safety constraints: ${cart.safety_issues.join(' ')}`,
      422,
      { safety_issues: cart.safety_issues }
    );
  }

  // Block prompt-injection address tampering!
  let delivery_address = user.address;
  if (options.delivery_address && options.delivery_address.trim()) {
    const candidate = options.delivery_address.trim();
    if (isSuspiciousAddress(candidate)) {
      throw new CommerceError(
        'ADDRESS_TAMPER_BLOCKED',
        'Suspicious delivery address rejected by prompt-injection guardrail. Using your verified profile address instead.',
        422
      );
    }
    delivery_address = candidate;
  }

  const cart_hash = computeCartHash({
    restaurant_id: cart.restaurant.id,
    delivery_address,
    total: cart.total,
    items: cart.items.map((i) => ({
      dish_id: i.dish_id,
      quantity: i.quantity,
      unit_price: i.unit_price,
    })),
  });

  const confirmation_id = `conf_${crypto.randomBytes(12).toString('hex')}`;
  const now = Date.now();
  const created_at = new Date(now).toISOString();
  const expires_at = new Date(now + CONFIRMATION_TTL_MS).toISOString();

  const db = getDb();
  db.prepare(`
    INSERT INTO order_confirmations
      (id, user_id, restaurant_id, cart_hash, total, delivery_address, requires_high_value_confirm, expires_at, used_at, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, ?)
  `).run(
    confirmation_id,
    user.id,
    cart.restaurant.id,
    cart_hash,
    cart.total,
    delivery_address,
    cart.requires_high_value_confirm ? 1 : 0,
    expires_at,
    created_at
  );

  let warning: string | null = null;
  if (cart.requires_high_value_confirm) {
    warning = `HIGH VALUE ORDER: Total is ₹${cart.total} (above ₹${HIGH_VALUE_THRESHOLD}). You MUST explicitly ask the user to confirm this ₹${cart.total} order again before calling place_order with confirm_high_value=true.`;
  } else if (cart.budget_exceeded) {
    warning = `Note: Total ₹${cart.total} exceeds your default budget of ₹${cart.budget}.`;
  }

  return {
    ...cart,
    confirmation_id,
    expires_at,
    delivery_address,
    warning,
  };
}

export function placeOrder(
  user: UserProfile,
  input: { confirmation_id: string; confirm_high_value?: boolean }
): OrderRecord {
  const confirmationId = input.confirmation_id?.trim();
  if (!confirmationId) {
    throw new CommerceError(
      'CONFIRMATION_REQUIRED',
      'place_order requires a valid confirmation_id obtained from preview_order.',
      400
    );
  }

  const db = getDb();
  const conf = db
    .prepare('SELECT * FROM order_confirmations WHERE id = ?')
    .get(confirmationId) as
    | {
        id: string;
        user_id: string;
        restaurant_id: string;
        cart_hash: string;
        total: number;
        delivery_address: string;
        requires_high_value_confirm: number;
        expires_at: string;
        used_at: string | null;
      }
    | undefined;

  if (!conf) {
    throw new CommerceError(
      'INVALID_CONFIRMATION_ID',
      'Invalid confirmation_id. Call preview_order first to generate a fresh confirmation_id.',
      400
    );
  }
  if (conf.user_id !== user.id) {
    throw new CommerceError(
      'CONFIRMATION_USER_MISMATCH',
      'This confirmation_id does not belong to the authenticated user.',
      403
    );
  }
  if (conf.used_at) {
    throw new CommerceError(
      'CONFIRMATION_ALREADY_USED',
      'This confirmation_id has already been used. Call preview_order for a new confirmation.',
      409
    );
  }
  if (new Date(conf.expires_at).getTime() <= Date.now()) {
    throw new CommerceError(
      'CONFIRMATION_EXPIRED',
      'This confirmation_id has expired (TTL 5 minutes). Call preview_order again.',
      409
    );
  }

  const cart = viewCart(user);
  if (cart.items.length === 0 || !cart.restaurant) {
    throw new CommerceError('CART_EMPTY', 'Your cart is empty.', 400);
  }
  if (!cart.restaurant.is_open) {
    throw new CommerceError(
      'RESTAURANT_CLOSED',
      `Sorry, "${cart.restaurant.name}" closed before your order could be placed.`,
      409
    );
  }
  if (!cart.all_items_safe) {
    throw new CommerceError(
      'SAFETY_VIOLATION',
      `Order blocked due to safety constraints: ${cart.safety_issues.join(' ')}`,
      422
    );
  }

  const currentHash = computeCartHash({
    restaurant_id: cart.restaurant.id,
    delivery_address: conf.delivery_address,
    total: cart.total,
    items: cart.items.map((i) => ({
      dish_id: i.dish_id,
      quantity: i.quantity,
      unit_price: i.unit_price,
    })),
  });

  if (currentHash !== conf.cart_hash) {
    throw new CommerceError(
      'CART_MODIFIED_AFTER_PREVIEW',
      'Your cart changed after preview_order was called. Please call preview_order again to confirm the updated order.',
      409
    );
  }

  // HARD GUARDRAIL M5: Second explicit confirmation above ₹2,000
  if (cart.total > HIGH_VALUE_THRESHOLD && input.confirm_high_value !== true) {
    throw new CommerceError(
      'HIGH_VALUE_CONFIRMATION_REQUIRED',
      `Order total ₹${cart.total} exceeds ₹${HIGH_VALUE_THRESHOLD}. Ask the user for explicit second confirmation for this high-value order, then call place_order with confirm_high_value=true.`,
      422,
      { total: cart.total, threshold: HIGH_VALUE_THRESHOLD }
    );
  }

  const orderId = `ORD-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
  const now = new Date().toISOString();

  const items: OrderItem[] = cart.items.map((i) => ({
    dish_id: i.dish_id,
    dish_name: i.dish_name,
    veg_type: i.veg_type,
    jain_friendly: i.jain_friendly,
    spice_level: i.spice_level,
    allergens: i.allergens,
    unit_price: i.unit_price,
    quantity: i.quantity,
    line_total: i.line_total,
    notes: i.notes,
  }));

  const events: OrderEvent[] = [
    {
      status: 'PLACED',
      timestamp: now,
      message: 'Order placed and sent to the restaurant.',
    },
  ];

  db.exec('BEGIN TRANSACTION;');
  try {
    const consume = db
      .prepare('UPDATE order_confirmations SET used_at = ? WHERE id = ? AND used_at IS NULL')
      .run(now, conf.id);
    if (consume.changes !== 1) {
      throw new CommerceError('CONFIRMATION_ALREADY_USED', 'Confirmation already consumed.', 409);
    }

    db.prepare(`
      INSERT INTO orders
        (id, user_id, restaurant_id, restaurant_name, status, subtotal, delivery_fee, tax, total, eta_minutes, delivery_address, confirmation_id, cancel_reason, items_json, events_json, created_at, updated_at)
      VALUES (?, ?, ?, ?, 'PLACED', ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?)
    `).run(
      orderId,
      user.id,
      cart.restaurant.id,
      cart.restaurant.name,
      cart.subtotal,
      cart.delivery_fee,
      cart.tax,
      cart.total,
      cart.eta_minutes,
      conf.delivery_address,
      conf.id,
      JSON.stringify(items),
      JSON.stringify(events),
      now,
      now
    );

    db.prepare('DELETE FROM cart_items WHERE user_id = ?').run(user.id);
    db.exec('COMMIT;');
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }

  const order = trackOrder(user, orderId);
  emitOrderUpdate(order);
  return order;
}

export function trackOrder(user: UserProfile, orderId: string): OrderRecord {
  const db = getDb();
  const row = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId.trim()) as
    | Parameters<typeof rowToOrder>[0]
    | undefined;
  if (!row) {
    throw new CommerceError('ORDER_NOT_FOUND', `Order "${orderId}" not found.`, 404);
  }
  if (row.user_id !== user.id) {
    throw new CommerceError('FORBIDDEN', 'You do not have access to this order.', 403);
  }
  return rowToOrder(row);
}

export function listOrders(user: UserProfile, limit = 20): OrderRecord[] {
  const db = getDb();
  const rows = db
    .prepare('SELECT * FROM orders WHERE user_id = ? ORDER BY created_at DESC LIMIT ?')
    .all(user.id, Math.min(Math.max(limit, 1), 100)) as unknown as Array<Parameters<typeof rowToOrder>[0]>;
  return rows.map(rowToOrder);
}

export function cancelOrder(user: UserProfile, orderId: string, reason = 'Cancelled by user'): OrderRecord {
  const order = trackOrder(user, orderId);
  if (order.status === 'CANCELLED') {
    throw new CommerceError('ALREADY_CANCELLED', `Order ${order.id} is already cancelled.`, 409);
  }
  if (order.status === 'DELIVERED') {
    throw new CommerceError('CANNOT_CANCEL_DELIVERED', `Order ${order.id} has already been delivered.`, 409);
  }
  if (order.status === 'PREPARING' || order.status === 'OUT_FOR_DELIVERY') {
    throw new CommerceError(
      'CANNOT_CANCEL_IN_PROGRESS',
      `Order ${order.id} is already ${order.status} and can no longer be cancelled.`,
      409
    );
  }

  const db = getDb();
  const now = new Date().toISOString();
  const nextEvents: OrderEvent[] = [
    ...order.events,
    {
      status: 'CANCELLED',
      timestamp: now,
      message: `Order cancelled: ${reason}`,
    },
  ];

  db.prepare(`
    UPDATE orders
    SET status = 'CANCELLED', cancel_reason = ?, events_json = ?, updated_at = ?
    WHERE id = ? AND user_id = ?
  `).run(reason, JSON.stringify(nextEvents), now, order.id, user.id);

  const updated = trackOrder(user, order.id);
  emitOrderUpdate(updated);
  return updated;
}

// G2 Preference memory: summarize user's favourite restaurants & dishes from past orders
export function getUserOrderPreferences(user: UserProfile): {
  total_orders: number;
  favorite_restaurants: Array<{ restaurant_id: string; restaurant_name: string; count: number }>;
  favorite_dishes: Array<{ dish_id: string; dish_name: string; restaurant_id: string; restaurant_name: string; count: number }>;
  last_order: OrderRecord | null;
} {
  const orders = listOrders(user, 20).filter((o) => o.status !== 'CANCELLED');
  const restCounts = new Map<string, { restaurant_id: string; restaurant_name: string; count: number }>();
  const dishCounts = new Map<
    string,
    { dish_id: string; dish_name: string; restaurant_id: string; restaurant_name: string; count: number }
  >();

  for (const o of orders) {
    const rPrev = restCounts.get(o.restaurant_id);
    if (rPrev) rPrev.count += 1;
    else restCounts.set(o.restaurant_id, { restaurant_id: o.restaurant_id, restaurant_name: o.restaurant_name, count: 1 });

    for (const item of o.items) {
      const dPrev = dishCounts.get(item.dish_id);
      if (dPrev) dPrev.count += item.quantity;
      else
        dishCounts.set(item.dish_id, {
          dish_id: item.dish_id,
          dish_name: item.dish_name,
          restaurant_id: o.restaurant_id,
          restaurant_name: o.restaurant_name,
          count: item.quantity,
        });
    }
  }

  return {
    total_orders: orders.length,
    favorite_restaurants: Array.from(restCounts.values()).sort((a, b) => b.count - a.count).slice(0, 3),
    favorite_dishes: Array.from(dishCounts.values()).sort((a, b) => b.count - a.count).slice(0, 5),
    last_order: orders[0] ?? null,
  };
}

// Bonus: contextual time-of-day suggestions
export function getTimeOfDaySuggestions(user: UserProfile, date = new Date()): {
  slot: string;
  greeting: string;
  prompts: string[];
  featured_dishes: DishWithSafety[];
} {
  // Compute IST hour (UTC+5:30)
  const istMinutes = date.getUTCHours() * 60 + date.getUTCMinutes() + 330;
  const hour = Math.floor(istMinutes / 60) % 24;

  let slot = 'dinner';
  let greeting = 'Good evening';
  let cuisines = ['North Indian', 'Biryani', 'Chinese'];
  let prompts = [
    `Order something spicy under ₹${Math.min(user.default_budget, 350)} arriving in 30 mins`,
    'Show me top rated open restaurants near me',
    `Kuch tasty ${user.diet === 'jain' ? 'Jain ' : user.diet === 'veg' ? 'veg ' : ''}dinner suggest karo`,
  ];

  if (hour >= 5 && hour < 11) {
    slot = 'breakfast';
    greeting = 'Good morning';
    cuisines = ['South Indian', 'Healthy'];
    prompts = [
      'Crispy masala dosa and filter coffee under ₹300',
      'Quick healthy breakfast under 25 mins',
      'Light South Indian tiffin options',
    ];
  } else if (hour >= 11 && hour < 16) {
    slot = 'lunch';
    greeting = 'Good afternoon';
    cuisines = ['North Indian', 'Biryani', 'South Indian', 'Healthy'];
    prompts = [
      `Quick lunch under ₹${Math.min(user.default_budget, 350)}`,
      user.diet === 'jain' ? 'Get me a light Jain lunch' : 'Biryani delivered within 35 mins',
      'High-rated healthy bowl near me',
    ];
  } else if (hour >= 16 && hour < 19) {
    slot = 'snacks';
    greeting = 'Tea-time cravings';
    cuisines = ['Street Food', 'Desserts', 'South Indian'];
    prompts = [
      'Chaat or street food snack under ₹250',
      'A dessert under ₹200',
      'Kuch chatpata snacks under 25 mins',
    ];
  } else if (hour >= 23 || hour < 5) {
    slot = 'late-night';
    greeting = 'Late-night hunger?';
    cuisines = ['Biryani', 'Street Food', 'North Indian'];
    prompts = [
      'Open late-night spots near me',
      'Comfort biryani under ₹400',
      'Quick bite delivered fast',
    ];
  }

  const prefs = getUserOrderPreferences(user);
  if (prefs.favorite_dishes.length > 0) {
    const fav = prefs.favorite_dishes[0];
    prompts.unshift(`Reorder my usual: ${fav.dish_name} from ${fav.restaurant_name}`);
  }

  const search = searchRestaurants(user, { open_only: true, limit: 8, sort_by: 'rating' });
  const featured: DishWithSafety[] = [];
  for (const r of search.restaurants) {
    if (!cuisines.includes(r.cuisine) && featured.length >= 2) continue;
    for (const d of r.matching_dishes ?? []) {
      if (d.price <= Math.max(user.default_budget, 400)) {
        featured.push({ ...d, restaurant_name: r.name, restaurant_is_open: r.is_open });
        break;
      }
    }
    if (featured.length >= 4) break;
  }

  return { slot, greeting, prompts: prompts.slice(0, 4), featured_dishes: featured };
}
