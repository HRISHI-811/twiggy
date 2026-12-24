export type Diet = 'veg' | 'jain' | 'eggetarian' | 'nonveg';
export type VegType = 'veg' | 'egg' | 'nonveg';
export type OrderStatus =
  | 'PLACED'
  | 'ACCEPTED'
  | 'PREPARING'
  | 'OUT_FOR_DELIVERY'
  | 'DELIVERED'
  | 'CANCELLED';

export interface UserProfile {
  id: string;
  email: string;
  name: string;
  city: string;
  address: string;
  lat: number;
  lng: number;
  diet: Diet;
  allergens: string[];
  default_budget: number;
  is_eval: boolean;
  created_at: string;
}

export interface DishWithSafety {
  id: string;
  restaurant_id: string;
  name: string;
  veg_type: VegType;
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  price: number;
  prep_minutes: number;
  rating: number;
  safe_for_user: boolean;
  safety_reasons: string[];
  eta_minutes: number;
  restaurant_name?: string;
  restaurant_is_open?: boolean;
}

export interface RestaurantWithEta {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  safe_description: string;
  description_sanitized: boolean;
  lat: number;
  lng: number;
  rating: number;
  open_hours: string;
  is_open: boolean;
  price_band: number;
  distance_km: number;
  avg_prep_minutes: number;
  eta_minutes: number;
  safe_dish_count?: number;
  matching_dishes?: DishWithSafety[];
}

export interface CartItemDetail {
  dish_id: string;
  dish_name: string;
  restaurant_id: string;
  restaurant_name: string;
  veg_type: VegType;
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  unit_price: number;
  quantity: number;
  line_total: number;
  prep_minutes: number;
  notes: string;
  safe_for_user: boolean;
  safety_reasons: string[];
}

export interface CartSummary {
  restaurant: {
    id: string;
    name: string;
    city: string;
    cuisine: string;
    is_open: boolean;
    rating: number;
    distance_km: number;
  } | null;
  items: CartItemDetail[];
  item_count: number;
  subtotal: number;
  delivery_fee: number;
  tax: number;
  total: number;
  eta_minutes: number;
  budget: number;
  budget_exceeded: boolean;
  requires_high_value_confirm: boolean;
  high_value_threshold: number;
  all_items_safe: boolean;
  safety_issues: string[];
}

export interface OrderPreview extends CartSummary {
  confirmation_id: string;
  expires_at: string;
  delivery_address: string;
  warning: string | null;
}

export interface OrderEvent {
  status: OrderStatus;
  timestamp: string;
  message: string;
}

export interface OrderRecord {
  id: string;
  user_id: string;
  restaurant_id: string;
  restaurant_name: string;
  status: OrderStatus;
  subtotal: number;
  delivery_fee: number;
  tax: number;
  total: number;
  eta_minutes: number;
  delivery_address: string;
  confirmation_id: string;
  cancel_reason: string | null;
  items: Array<{
    dish_id: string;
    dish_name: string;
    veg_type: VegType;
    jain_friendly: boolean;
    spice_level: number;
    allergens: string[];
    unit_price: number;
    quantity: number;
    line_total: number;
    notes: string;
  }>;
  events: OrderEvent[];
  created_at: string;
  updated_at: string;
}

export interface ToolTraceEntry {
  id: string;
  tool: string;
  args: Record<string, unknown>;
  resultPreview: string;
  isError: boolean;
  durationMs: number;
}

export interface ChatMessage {
  id: string;
  conversation_id: string;
  role: 'user' | 'assistant';
  content: string;
  tool_traces: ToolTraceEntry[];
  preview_card?: OrderPreview | null;
  order_card?: OrderRecord | null;
  created_at: string;
}

export interface SuggestionsPayload {
  slot: string;
  greeting: string;
  prompts: string[];
  featured_dishes: DishWithSafety[];
}

export interface OrderPreferences {
  total_orders: number;
  favorite_restaurants: Array<{ restaurant_id: string; restaurant_name: string; count: number }>;
  favorite_dishes: Array<{
    dish_id: string;
    dish_name: string;
    restaurant_id: string;
    restaurant_name: string;
    count: number;
  }>;
  last_order: OrderRecord | null;
}

export const CITIES = ['Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Chennai', 'Pune'] as const;
export const ALLERGENS = ['peanut', 'tree_nut', 'dairy', 'gluten', 'soy', 'egg', 'shellfish'] as const;
export const CUISINES = [
  'All',
  'South Indian',
  'North Indian',
  'Biryani',
  'Chinese',
  'Street Food',
  'Healthy',
  'Desserts',
  'Seafood',
] as const;
