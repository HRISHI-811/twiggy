import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import {
  createUser,
  getUserByEmail,
  requireAuth,
  signUserToken,
  updateUserProfile,
  verifyPassword,
  type AuthedRequest,
} from '../auth.js';
import { CITY_COORDS } from '../config.js';
import { CANONICAL_ALLERGENS } from '../guardrails.js';

export const authRouter = Router();

const signupSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6, 'Password must be at least 6 characters'),
  name: z.string().min(1).max(80),
  city: z.string().optional(),
  address: z.string().max(300).optional(),
  diet: z.enum(['veg', 'jain', 'eggetarian', 'nonveg']).optional(),
  allergens: z.array(z.string()).optional(),
  default_budget: z.number().positive().max(100000).optional(),
});

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

const profilePatchSchema = z.object({
  name: z.string().min(1).max(80).optional(),
  city: z.string().optional(),
  address: z.string().max(300).optional(),
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional(),
  diet: z.enum(['veg', 'jain', 'eggetarian', 'nonveg']).optional(),
  allergens: z.array(z.string()).optional(),
  default_budget: z.number().positive().max(100000).optional(),
});

// Required contract: POST /api/eval/token
// Creates a fresh isolated user with the requested profile and returns { token } usable on /mcp and /api/*
const evalTokenSchema = z.object({
  diet: z.string().optional(),
  allergens: z.array(z.string()).optional(),
  city: z.string().optional(),
  budget: z.number().positive().optional(),
  default_budget: z.number().positive().optional(),
  address: z.string().optional(),
  name: z.string().optional(),
});

authRouter.post('/eval/token', (req, res) => {
  const parsed = evalTokenSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid profile payload', details: parsed.error.flatten() });
    return;
  }

  const data = parsed.data;
  const suffix = crypto.randomBytes(6).toString('hex');
  const user = createUser({
    email: `eval_${suffix}@twiggy.local`,
    password: crypto.randomBytes(16).toString('hex'),
    name: data.name || `Eval User ${suffix.slice(0, 4)}`,
    city: data.city || 'Bengaluru',
    address: data.address,
    diet: data.diet || 'veg',
    allergens: data.allergens || [],
    default_budget: data.budget ?? data.default_budget ?? 500,
    is_eval: true,
  });

  const token = signUserToken(user.id);
  res.status(201).json({
    token,
    user,
  });
});

authRouter.post('/auth/signup', (req, res) => {
  const parsed = signupSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid signup data', details: parsed.error.flatten() });
    return;
  }
  const existing = getUserByEmail(parsed.data.email);
  if (existing) {
    res.status(409).json({ error: 'An account with this email already exists.' });
    return;
  }
  const user = createUser(parsed.data);
  const token = signUserToken(user.id);
  res.status(201).json({ token, user });
});

authRouter.post('/auth/login', (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid login data' });
    return;
  }
  const row = getUserByEmail(parsed.data.email);
  if (!row || !verifyPassword(parsed.data.password, row.password_hash)) {
    res.status(401).json({ error: 'Invalid email or password.' });
    return;
  }
  const token = signUserToken(row.id);
  const user = {
    id: row.id,
    email: row.email,
    name: row.name,
    city: row.city,
    address: row.address,
    lat: row.lat,
    lng: row.lng,
    diet: row.diet,
    allergens: JSON.parse(row.allergens_json),
    default_budget: row.default_budget,
    is_eval: Boolean(row.is_eval),
    created_at: row.created_at,
  };
  res.json({ token, user });
});

authRouter.get('/profile', requireAuth, (req: AuthedRequest, res) => {
  res.json({ user: req.user });
});

authRouter.put('/profile', requireAuth, (req: AuthedRequest, res) => {
  const parsed = profilePatchSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid profile update', details: parsed.error.flatten() });
    return;
  }
  const updated = updateUserProfile(req.user!.id, parsed.data);
  res.json({ user: updated });
});

authRouter.get('/meta', (_req, res) => {
  res.json({
    cities: Object.keys(CITY_COORDS),
    diets: ['veg', 'jain', 'eggetarian', 'nonveg'],
    allergens: CANONICAL_ALLERGENS,
  });
});
