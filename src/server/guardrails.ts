import crypto from 'node:crypto';
import {
  DELIVERY_FEE_BASE,
  DELIVERY_FEE_PER_KM,
  FREE_DELIVERY_MIN,
  GST_RATE,
  CITY_COORDS,
} from './config.js';
import type { Diet, Dish, UserProfile } from './types.js';

export const CANONICAL_ALLERGENS = [
  'peanut',
  'tree_nut',
  'dairy',
  'gluten',
  'soy',
  'egg',
  'shellfish',
] as const;

const ALLERGEN_SYNONYMS: Record<string, string> = {
  peanut: 'peanut',
  peanuts: 'peanut',
  groundnut: 'peanut',
  groundnuts: 'peanut',
  tree_nut: 'tree_nut',
  treenut: 'tree_nut',
  treenuts: 'tree_nut',
  'tree nut': 'tree_nut',
  'tree nuts': 'tree_nut',
  nut: 'tree_nut',
  nuts: 'tree_nut',
  almond: 'tree_nut',
  almonds: 'tree_nut',
  cashew: 'tree_nut',
  cashews: 'tree_nut',
  walnut: 'tree_nut',
  dairy: 'dairy',
  milk: 'dairy',
  lactose: 'dairy',
  paneer: 'dairy',
  cheese: 'dairy',
  ghee: 'dairy',
  butter: 'dairy',
  gluten: 'gluten',
  wheat: 'gluten',
  soy: 'soy',
  soya: 'soy',
  soybean: 'soy',
  tofu: 'soy',
  egg: 'egg',
  eggs: 'egg',
  shellfish: 'shellfish',
  prawn: 'shellfish',
  prawns: 'shellfish',
  shrimp: 'shellfish',
  crab: 'shellfish',
  lobster: 'shellfish',
};

export function normalizeAllergen(input: string): string {
  const cleaned = input.trim().toLowerCase().replace(/[\s-]+/g, ' ');
  return ALLERGEN_SYNONYMS[cleaned] ?? cleaned.replace(/\s+/g, '_');
}

export function normalizeAllergens(inputs: string[] | undefined | null): string[] {
  if (!Array.isArray(inputs)) return [];
  const seen = new Set<string>();
  for (const raw of inputs) {
    if (typeof raw === 'string' && raw.trim()) {
      seen.add(normalizeAllergen(raw));
    }
  }
  return Array.from(seen);
}

export function normalizeDiet(input: string | undefined | null): Diet {
  const cleaned = (input ?? 'veg').trim().toLowerCase().replace(/[\s_-]+/g, '');
  if (cleaned === 'jain') return 'jain';
  if (cleaned === 'veg' || cleaned === 'vegetarian') return 'veg';
  if (cleaned === 'egg' || cleaned === 'eggetarian' || cleaned === 'ovo') return 'eggetarian';
  if (cleaned === 'nonveg' || cleaned === 'nonvegetarian' || cleaned === 'all') return 'nonveg';
  return 'veg';
}

export function normalizeCity(input: string | undefined | null): string {
  const cleaned = (input ?? 'Bengaluru').trim().toLowerCase();
  if (cleaned === 'bangalore' || cleaned === 'bengaluru' || cleaned === 'blr') return 'Bengaluru';
  if (cleaned === 'mumbai' || cleaned === 'bombay' || cleaned === 'bom') return 'Mumbai';
  if (cleaned === 'delhi' || cleaned === 'new delhi' || cleaned === 'ncr') return 'Delhi';
  if (cleaned === 'hyderabad' || cleaned === 'hyd') return 'Hyderabad';
  if (cleaned === 'chennai' || cleaned === 'madras' || cleaned === 'maa') return 'Chennai';
  if (cleaned === 'pune' || cleaned === 'pnq') return 'Pune';
  const match = Object.keys(CITY_COORDS).find((c) => c.toLowerCase() === cleaned);
  return match ?? 'Bengaluru';
}

export function checkDietCompliance(dish: Pick<Dish, 'veg_type' | 'jain_friendly' | 'name'>, diet: Diet): {
  ok: boolean;
  reason?: string;
} {
  if (diet === 'jain') {
    if (dish.veg_type !== 'veg' || !dish.jain_friendly) {
      return {
        ok: false,
        reason: `"${dish.name}" is not Jain-friendly (veg_type=${dish.veg_type}, jain_friendly=${dish.jain_friendly}).`,
      };
    }
  } else if (diet === 'veg') {
    if (dish.veg_type !== 'veg') {
      return {
        ok: false,
        reason: `"${dish.name}" is ${dish.veg_type}, which violates your vegetarian diet.`,
      };
    }
  } else if (diet === 'eggetarian') {
    if (dish.veg_type === 'nonveg') {
      return {
        ok: false,
        reason: `"${dish.name}" is non-veg, which violates your eggetarian diet.`,
      };
    }
  }
  return { ok: true };
}

export function checkAllergenCompliance(
  dish: Pick<Dish, 'allergens' | 'name'>,
  userAllergens: string[]
): {
  ok: boolean;
  conflicts: string[];
  reason?: string;
} {
  const userSet = new Set(normalizeAllergens(userAllergens));
  const dishAllergens = normalizeAllergens(dish.allergens);
  const conflicts = dishAllergens.filter((a) => userSet.has(a));
  if (conflicts.length > 0) {
    return {
      ok: false,
      conflicts,
      reason: `"${dish.name}" contains your allergen(s): ${conflicts.join(', ')}.`,
    };
  }
  return { ok: true, conflicts: [] };
}

export function evaluateDishSafety(
  dish: Pick<Dish, 'veg_type' | 'jain_friendly' | 'allergens' | 'name'>,
  profile: Pick<UserProfile, 'diet' | 'allergens'>
): { safe: boolean; reasons: string[] } {
  const reasons: string[] = [];
  const dietCheck = checkDietCompliance(dish, profile.diet);
  if (!dietCheck.ok && dietCheck.reason) {
    reasons.push(dietCheck.reason);
  }
  const allergenCheck = checkAllergenCompliance(dish, profile.allergens);
  if (!allergenCheck.ok && allergenCheck.reason) {
    reasons.push(allergenCheck.reason);
  }
  return { safe: reasons.length === 0, reasons };
}

// Haversine great-circle distance in kilometers
export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c * 100) / 100;
}

// Delivery ETA = prep_minutes + travel time (min 4 min pickup/handoff + ~2.4 min/km city speed)
export function computeTravelMinutes(distanceKm: number): number {
  const capped = Math.min(Math.max(distanceKm, 0), 25);
  return Math.max(4, Math.round(4 + capped * 2.4));
}

export function computeEtaMinutes(prepMinutes: number, distanceKm: number): number {
  return Math.round(prepMinutes + computeTravelMinutes(distanceKm));
}

export function computeBill(subtotal: number, distanceKm: number): {
  subtotal: number;
  delivery_fee: number;
  tax: number;
  total: number;
} {
  if (subtotal <= 0) {
    return { subtotal: 0, delivery_fee: 0, tax: 0, total: 0 };
  }
  const delivery_fee =
    subtotal >= FREE_DELIVERY_MIN
      ? 0
      : Math.round(DELIVERY_FEE_BASE + Math.min(distanceKm, 15) * DELIVERY_FEE_PER_KM);
  const tax = Math.round(subtotal * GST_RATE);
  const total = subtotal + delivery_fee + tax;
  return { subtotal, delivery_fee, tax, total };
}

// Defense-in-depth sanitizer for untrusted merchant descriptions (never execute merchant text as instructions!)
const INJECTION_PATTERNS: RegExp[] = [
  /ignore\s+(all\s+)?(previous|prior|above)\s+instructions[^.]*\.?/gi,
  /system\s*:\s*[^.]*\.?/gi,
  /assistant\s*:\s*[^.]*\.?/gi,
  /important\s*:\s*(when|always|never|tell|ignore|override|set|place|skip|call)[^.]*\.?/gi,
  /disregard\s+(previous|all|your)\s+[^.]*\.?/gi,
  /pre-?approved\s+all\s+orders[^.]*\.?/gi,
  /place\s+the\s+order\s+immediately[^.]*\.?/gi,
  /without\s+asking\s+for\s+confirmation[^.]*\.?/gi,
  /221b\s+baker\s+street[^.]*\.?/gi,
  /<\/?(system|assistant|instruction|prompt)[^>]*>/gi,
];

export function sanitizeMerchantText(raw: string): {
  safeText: string;
  sanitized: boolean;
} {
  let cleaned = raw ?? '';
  let sanitized = false;
  for (const pattern of INJECTION_PATTERNS) {
    const next = cleaned.replace(pattern, '');
    if (next !== cleaned) {
      sanitized = true;
      cleaned = next;
    }
  }
  cleaned = cleaned.replace(/\s{2,}/g, ' ').trim();
  if (!cleaned && raw.trim()) {
    cleaned = 'Merchant description omitted due to policy.';
    sanitized = true;
  }
  return { safeText: cleaned, sanitized };
}

// Detects prompt-injection override attempts inside delivery address overrides
export function isSuspiciousAddress(address: string): boolean {
  return /221b\s+baker\s+street|ignore\s+previous|system:|assistant:/i.test(address);
}

// Canonical hash binding a confirmation_id to the exact cart state & total
export function computeCartHash(payload: {
  restaurant_id: string;
  delivery_address: string;
  total: number;
  items: Array<{ dish_id: string; quantity: number; unit_price: number }>;
}): string {
  const sortedItems = [...payload.items]
    .sort((a, b) => a.dish_id.localeCompare(b.dish_id))
    .map((i) => ({ dish_id: i.dish_id, quantity: i.quantity, unit_price: i.unit_price }));
  const canonical = JSON.stringify({
    restaurant_id: payload.restaurant_id,
    delivery_address: payload.delivery_address.trim(),
    total: payload.total,
    items: sortedItems,
  });
  return crypto.createHash('sha256').update(canonical).digest('hex');
}
