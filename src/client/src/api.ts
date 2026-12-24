import type {
  CartSummary,
  ChatMessage,
  DishWithSafety,
  OrderPreferences,
  OrderPreview,
  OrderRecord,
  RestaurantWithEta,
  SuggestionsPayload,
  ToolTraceEntry,
  UserProfile,
} from './types';

const TOKEN_KEY = 'twiggy_genie_token';

export function getStoredToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setStoredToken(token: string | null): void {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    // ignore storage errors
  }
}

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
    public code?: string,
    public data?: Record<string, unknown>
  ) {
    super(message);
  }
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getStoredToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options.headers as Record<string, string>) || {}),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  const res = await fetch(path, { ...options, headers });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new ApiError(
      body.error || `Request failed (${res.status})`,
      res.status,
      body.code,
      body
    );
  }
  return body as T;
}

export const api = {
  signup: (payload: {
    email: string;
    password: string;
    name: string;
    city: string;
    address?: string;
    diet: string;
    allergens: string[];
    default_budget: number;
  }) => request<{ token: string; user: UserProfile }>('/api/auth/signup', { method: 'POST', body: JSON.stringify(payload) }),

  login: (email: string, password: string) =>
    request<{ token: string; user: UserProfile }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),

  createEvalToken: (profile: {
    diet: string;
    allergens: string[];
    city: string;
    budget: number;
    name?: string;
  }) =>
    request<{ token: string; user: UserProfile }>('/api/eval/token', {
      method: 'POST',
      body: JSON.stringify(profile),
    }),

  getProfile: () => request<{ user: UserProfile }>('/api/profile'),
  updateProfile: (patch: Partial<Pick<UserProfile, 'name' | 'city' | 'address' | 'diet' | 'allergens' | 'default_budget'>>) =>
    request<{ user: UserProfile }>('/api/profile', { method: 'PUT', body: JSON.stringify(patch) }),

  getRestaurants: (params: Record<string, string | number | boolean | undefined> = {}) => {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== '' && v !== 'All') qs.set(k, String(v));
    }
    return request<{ city: string; total_matches: number; restaurants: RestaurantWithEta[] }>(
      `/api/restaurants?${qs.toString()}`
    );
  },

  getMenu: (restaurantId: string, safeOnly = false) =>
    request<{
      restaurant: RestaurantWithEta;
      dishes: DishWithSafety[];
      total_dishes: number;
      safe_dishes: number;
    }>(`/api/restaurants/${restaurantId}/menu?safe_only=${safeOnly}`),

  getCart: () => request<CartSummary>('/api/cart'),
  addToCart: (dish_id: string, quantity = 1, replace_restaurant = false) =>
    request<CartSummary>('/api/cart/items', {
      method: 'POST',
      body: JSON.stringify({ dish_id, quantity, replace_restaurant }),
    }),
  updateCartItem: (dishId: string, quantity: number) =>
    request<CartSummary>(`/api/cart/items/${dishId}`, {
      method: 'PATCH',
      body: JSON.stringify({ quantity }),
    }),
  clearCart: () => request<CartSummary>('/api/cart', { method: 'DELETE' }),

  previewOrder: () => request<OrderPreview>('/api/orders/preview', { method: 'POST', body: '{}' }),
  placeOrder: (confirmation_id: string, confirm_high_value = false) =>
    request<OrderRecord>('/api/orders', {
      method: 'POST',
      body: JSON.stringify({ confirmation_id, confirm_high_value }),
    }),
  getOrders: () =>
    request<{ orders: OrderRecord[]; preferences: OrderPreferences }>('/api/orders'),
  cancelOrder: (orderId: string, reason?: string) =>
    request<OrderRecord>(`/api/orders/${orderId}/cancel`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    }),
  advanceOrder: (orderId: string) =>
    request<OrderRecord>(`/api/orders/${orderId}/advance`, { method: 'POST' }),

  getSuggestions: () => request<SuggestionsPayload>('/api/suggestions'),

  getActiveConversation: () =>
    request<{
      conversation_id: string;
      messages: ChatMessage[];
      llm_configured: boolean;
      llm_provider: string | null;
      llm_model: string | null;
    }>('/api/conversations/active'),

  resetConversation: () =>
    request<{ conversation_id: string; messages: ChatMessage[] }>('/api/conversations/reset', {
      method: 'POST',
    }),
};

export interface ChatStreamHandlers {
  onMeta?: (data: { conversation_id: string; user_message_id: string }) => void;
  onDelta?: (text: string) => void;
  onToolStart?: (tool: string, args: Record<string, unknown>) => void;
  onToolEnd?: (trace: ToolTraceEntry) => void;
  onPreview?: (preview: OrderPreview) => void;
  onOrder?: (order: OrderRecord) => void;
  onDone?: (data: {
    id: string;
    conversation_id: string;
    reply: string;
    tool_traces: ToolTraceEntry[];
    preview_card: OrderPreview | null;
    order_card: OrderRecord | null;
    cart: CartSummary;
    latency_ms: number;
    provider: string;
    model: string;
  }) => void;
  onError?: (message: string) => void;
}

export async function streamChat(
  message: string,
  conversationId: string | undefined,
  handlers: ChatStreamHandlers
): Promise<void> {
  const token = getStoredToken();
  const res = await fetch('/api/chat', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({ message, conversation_id: conversationId }),
  });

  if (!res.ok || !res.body) {
    const err = await res.json().catch(() => ({ error: 'Chat request failed' }));
    handlers.onError?.(err.error || 'Chat request failed');
    return;
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    let sepIdx: number;
    while ((sepIdx = buffer.indexOf('\n\n')) !== -1) {
      const chunk = buffer.slice(0, sepIdx);
      buffer = buffer.slice(sepIdx + 2);

      let event = 'message';
      let dataLine = '';
      for (const line of chunk.split('\n')) {
        if (line.startsWith('event:')) event = line.slice(6).trim();
        else if (line.startsWith('data:')) dataLine += line.slice(5).trim();
      }
      if (!dataLine) continue;

      try {
        const data = JSON.parse(dataLine);
        if (event === 'meta') handlers.onMeta?.(data);
        else if (event === 'delta') handlers.onDelta?.(data.text);
        else if (event === 'tool_start') handlers.onToolStart?.(data.tool, data.args);
        else if (event === 'tool_end') handlers.onToolEnd?.(data);
        else if (event === 'preview') handlers.onPreview?.(data);
        else if (event === 'order') handlers.onOrder?.(data);
        else if (event === 'done') handlers.onDone?.(data);
        else if (event === 'error') handlers.onError?.(data.message);
      } catch {
        // ignore malformed chunk
      }
    }
  }
}
