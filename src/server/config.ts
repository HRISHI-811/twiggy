import 'dotenv/config';
import path from 'node:path';
import crypto from 'node:crypto';

export const HIGH_VALUE_THRESHOLD = 2000;
export const CONFIRMATION_TTL_MS = 5 * 60 * 1000; // 5 minutes
export const DELIVERY_FEE_BASE = 29;
export const DELIVERY_FEE_PER_KM = 6;
export const FREE_DELIVERY_MIN = 499;
export const GST_RATE = 0.05; // 5% restaurant GST in India

export const CITY_COORDS: Record<string, { lat: number; lng: number; defaultAddress: string }> = {
  Bengaluru: {
    lat: 12.96801,
    lng: 77.5871,
    defaultAddress: '42 MG Road, Indiranagar, Bengaluru 560001',
  },
  Mumbai: {
    lat: 19.05897,
    lng: 72.87822,
    defaultAddress: '18 Bandra West, Linking Road, Mumbai 400050',
  },
  Delhi: {
    lat: 28.62248,
    lng: 77.21457,
    defaultAddress: '12 Connaught Place, Block B, New Delhi 110001',
  },
  Hyderabad: {
    lat: 17.38923,
    lng: 78.48036,
    defaultAddress: '7 Jubilee Hills, Road No. 36, Hyderabad 500033',
  },
  Pune: {
    lat: 18.51159,
    lng: 73.87447,
    defaultAddress: '24 Koregaon Park, Lane 6, Pune 411001',
  },
  Chennai: {
    lat: 13.06893,
    lng: 80.27467,
    defaultAddress: '9 Nungambakkam High Road, Chennai 600034',
  },
};

export interface LlmConfig {
  provider: 'gemini' | 'groq' | 'openrouter' | 'openai';
  apiKey: string;
  baseURL: string;
  model: string;
  inputCostPerMillion: number;
  outputCostPerMillion: number;
}

export function getLlmConfig(): LlmConfig | null {
  if (process.env.GEMINI_API_KEY) {
    return {
      provider: 'gemini',
      apiKey: process.env.GEMINI_API_KEY,
      baseURL: process.env.OPENAI_BASE_URL || 'https://generativelanguage.googleapis.com/v1beta/openai/',
      model: process.env.LLM_MODEL || 'gemini-3.5-flash-lite',
      inputCostPerMillion: 0.1,
      outputCostPerMillion: 0.4,
    };
  }
  if (process.env.GROQ_API_KEY) {
    return {
      provider: 'groq',
      apiKey: process.env.GROQ_API_KEY,
      baseURL: process.env.OPENAI_BASE_URL || 'https://api.groq.com/openai/v1',
      model: process.env.LLM_MODEL || 'llama-3.3-70b-versatile',
      inputCostPerMillion: 0.59,
      outputCostPerMillion: 0.79,
    };
  }
  if (process.env.OPENROUTER_API_KEY) {
    return {
      provider: 'openrouter',
      apiKey: process.env.OPENROUTER_API_KEY,
      baseURL: process.env.OPENAI_BASE_URL || 'https://openrouter.ai/api/v1',
      model: process.env.LLM_MODEL || 'google/gemini-2.5-flash',
      inputCostPerMillion: 0.15,
      outputCostPerMillion: 0.6,
    };
  }
  if (process.env.OPENAI_API_KEY) {
    return {
      provider: 'openai',
      apiKey: process.env.OPENAI_API_KEY,
      baseURL: process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1',
      model: process.env.LLM_MODEL || 'gpt-4o-mini',
      inputCostPerMillion: 0.15,
      outputCostPerMillion: 0.6,
    };
  }
  return null;
}

const fallbackSecret = crypto.randomBytes(32).toString('hex');

export const config = {
  port: Number(process.env.PORT || 3001),
  nodeEnv: process.env.NODE_ENV || 'development',
  jwtSecret: process.env.JWT_SECRET || fallbackSecret,
  databasePath: process.env.DATABASE_PATH
    ? process.env.DATABASE_PATH === ':memory:'
      ? ':memory:'
      : path.resolve(process.env.DATABASE_PATH)
    : path.resolve(process.cwd(), 'data', 'twiggy.db'),
  datasetDir: process.env.DATASET_DIR
    ? path.resolve(process.env.DATASET_DIR)
    : path.resolve(process.cwd(), 'twiggy_genie_v1'),
  orderSimIntervalMs: Number(process.env.ORDER_SIM_INTERVAL_MS || 12000),
  clientDistDir: path.resolve(process.cwd(), 'dist', 'client'),
};
