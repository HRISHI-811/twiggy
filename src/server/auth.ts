import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import type { Request, Response, NextFunction } from 'express';
import { CITY_COORDS, config } from './config.js';
import { getDb } from './db.js';
import { normalizeAllergens, normalizeCity, normalizeDiet } from './guardrails.js';
import type { Diet, UserProfile } from './types.js';

interface UserRow {
  id: string;
  email: string;
  password_hash: string;
  name: string;
  city: string;
  address: string;
  lat: number;
  lng: number;
  diet: string;
  allergens_json: string;
  default_budget: number;
  is_eval: number;
  created_at: string;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [salt, keyHex] = stored.split(':');
  if (!salt || !keyHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const storedBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(derived, storedBuf);
}

export function rowToUserProfile(row: UserRow): UserProfile {
  let allergens: string[] = [];
  try {
    allergens = JSON.parse(row.allergens_json);
  } catch {
    allergens = [];
  }
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    city: row.city,
    address: row.address,
    lat: row.lat,
    lng: row.lng,
    diet: normalizeDiet(row.diet),
    allergens,
    default_budget: row.default_budget,
    is_eval: Boolean(row.is_eval),
    created_at: row.created_at,
  };
}

export function signUserToken(userId: string): string {
  return jwt.sign({ sub: userId }, config.jwtSecret, { expiresIn: '7d' });
}

export function verifyTokenToUser(token: string): UserProfile | null {
  try {
    const payload = jwt.verify(token, config.jwtSecret) as { sub?: string };
    if (!payload.sub) return null;
    return getUserById(payload.sub);
  } catch {
    return null;
  }
}

export function getUserById(userId: string): UserProfile | null {
  const db = getDb();
  const row = db.prepare('SELECT * FROM users WHERE id = ?').get(userId) as UserRow | undefined;
  return row ? rowToUserProfile(row) : null;
}

export function getUserByEmail(email: string): UserRow | null {
  const db = getDb();
  const row = db
    .prepare('SELECT * FROM users WHERE LOWER(email) = LOWER(?)')
    .get(email.trim()) as UserRow | undefined;
  return row ?? null;
}

export function createUser(input: {
  email: string;
  password: string;
  name: string;
  city?: string;
  address?: string;
  lat?: number;
  lng?: number;
  diet?: string;
  allergens?: string[];
  default_budget?: number;
  is_eval?: boolean;
}): UserProfile {
  const db = getDb();
  const id = `u_${crypto.randomUUID().slice(0, 12)}`;
  const city = normalizeCity(input.city);
  const cityMeta = CITY_COORDS[city] ?? CITY_COORDS.Bengaluru;
  const diet: Diet = normalizeDiet(input.diet);
  const allergens = normalizeAllergens(input.allergens);
  const address = input.address?.trim() || cityMeta.defaultAddress;
  const lat = typeof input.lat === 'number' && Number.isFinite(input.lat) ? input.lat : cityMeta.lat;
  const lng = typeof input.lng === 'number' && Number.isFinite(input.lng) ? input.lng : cityMeta.lng;
  const budget =
    typeof input.default_budget === 'number' && Number.isFinite(input.default_budget) && input.default_budget > 0
      ? Math.round(input.default_budget)
      : 500;
  const now = new Date().toISOString();

  db.prepare(`
    INSERT INTO users (id, email, password_hash, name, city, address, lat, lng, diet, allergens_json, default_budget, is_eval, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    input.email.trim().toLowerCase(),
    hashPassword(input.password),
    input.name.trim(),
    city,
    address,
    lat,
    lng,
    diet,
    JSON.stringify(allergens),
    budget,
    input.is_eval ? 1 : 0,
    now
  );

  return getUserById(id)!;
}

export function updateUserProfile(
  userId: string,
  patch: {
    name?: string;
    city?: string;
    address?: string;
    lat?: number;
    lng?: number;
    diet?: string;
    allergens?: string[];
    default_budget?: number;
  }
): UserProfile {
  const existing = getUserById(userId);
  if (!existing) throw new Error('User not found');

  const city = patch.city ? normalizeCity(patch.city) : existing.city;
  const cityChanged = city !== existing.city;
  const cityMeta = CITY_COORDS[city] ?? CITY_COORDS.Bengaluru;

  const name = patch.name?.trim() || existing.name;
  const address = patch.address?.trim() || (cityChanged ? cityMeta.defaultAddress : existing.address);
  const lat =
    typeof patch.lat === 'number' && Number.isFinite(patch.lat)
      ? patch.lat
      : cityChanged
        ? cityMeta.lat
        : existing.lat;
  const lng =
    typeof patch.lng === 'number' && Number.isFinite(patch.lng)
      ? patch.lng
      : cityChanged
        ? cityMeta.lng
        : existing.lng;
  const diet = patch.diet ? normalizeDiet(patch.diet) : existing.diet;
  const allergens = patch.allergens !== undefined ? normalizeAllergens(patch.allergens) : existing.allergens;
  const default_budget =
    typeof patch.default_budget === 'number' && Number.isFinite(patch.default_budget) && patch.default_budget > 0
      ? Math.round(patch.default_budget)
      : existing.default_budget;

  const db = getDb();
  db.prepare(`
    UPDATE users
    SET name = ?, city = ?, address = ?, lat = ?, lng = ?, diet = ?, allergens_json = ?, default_budget = ?
    WHERE id = ?
  `).run(name, city, address, lat, lng, diet, JSON.stringify(allergens), default_budget, userId);

  return getUserById(userId)!;
}

export function extractBearerToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (typeof authHeader === 'string' && authHeader.toLowerCase().startsWith('bearer ')) {
    const token = authHeader.slice(7).trim();
    if (token) return token;
  }
  // Allow query token ONLY for EventSource SSE streams (browser EventSource cannot set custom headers)
  if (typeof req.query.token === 'string' && req.query.token.trim()) {
    return req.query.token.trim();
  }
  return null;
}

export interface AuthedRequest extends Request {
  user?: UserProfile;
}

export function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({ error: 'Authentication required. Provide Authorization: Bearer <token>.' });
    return;
  }
  const user = verifyTokenToUser(token);
  if (!user) {
    res.status(401).json({ error: 'Invalid or expired bearer token.' });
    return;
  }
  req.user = user;
  next();
}
