import { Router, type Response } from 'express';
import { z } from 'zod';
import { requireAuth, type AuthedRequest } from '../auth.js';
import {
  CommerceError,
  addToCart,
  cancelOrder,
  clearCart,
  getRestaurantMenu,
  getTimeOfDaySuggestions,
  getUserOrderPreferences,
  listOrders,
  placeOrder,
  previewOrder,
  removeFromCart,
  searchRestaurants,
  trackOrder,
  updateCartItemQuantity,
  viewCart,
} from '../commerce.js';
import { advanceOrderStatus, orderEvents } from '../simulator.js';
import type { OrderRecord } from '../types.js';

export const commerceRouter = Router();

function sendError(res: Response, err: unknown): void {
  if (err instanceof CommerceError) {
    res.status(err.status).json({
      error: err.message,
      code: err.code,
      ...(err.details ?? {}),
    });
    return;
  }
  res.status(500).json({
    error: err instanceof Error ? err.message : 'Internal server error',
  });
}

function numParam(val: unknown): number | undefined {
  if (typeof val !== 'string' || !val.trim()) return undefined;
  const n = Number(val);
  return Number.isFinite(n) ? n : undefined;
}

commerceRouter.use(requireAuth);

commerceRouter.get('/restaurants', (req: AuthedRequest, res) => {
  try {
    const result = searchRestaurants(req.user!, {
      city: typeof req.query.city === 'string' ? req.query.city : undefined,
      query: typeof req.query.query === 'string' ? req.query.query : undefined,
      cuisine: typeof req.query.cuisine === 'string' ? req.query.cuisine : undefined,
      diet: typeof req.query.diet === 'string' ? req.query.diet : undefined,
      veg_only: req.query.veg_only === 'true',
      jain_only: req.query.jain_only === 'true',
      open_only: req.query.open_only === 'true',
      max_price: numParam(req.query.max_price),
      min_rating: numParam(req.query.min_rating),
      max_eta_minutes: numParam(req.query.max_eta_minutes),
      min_spice: numParam(req.query.min_spice),
      max_spice: numParam(req.query.max_spice),
      sort_by:
        req.query.sort_by === 'eta' || req.query.sort_by === 'price'
          ? req.query.sort_by
          : 'rating',
      limit: numParam(req.query.limit) ?? 30,
    });
    res.json(result);
  } catch (err) {
    sendError(res, err);
  }
});

commerceRouter.get('/restaurants/:id', (req: AuthedRequest, res) => {
  try {
    const result = getRestaurantMenu(req.user!, String(req.params.id));
    res.json(result.restaurant);
  } catch (err) {
    sendError(res, err);
  }
});

commerceRouter.get('/restaurants/:id/menu', (req: AuthedRequest, res) => {
  try {
    const result = getRestaurantMenu(req.user!, String(req.params.id), {
      safe_only: req.query.safe_only === 'true',
      query: typeof req.query.query === 'string' ? req.query.query : undefined,
      max_price: numParam(req.query.max_price),
      min_spice: numParam(req.query.min_spice),
      max_spice: numParam(req.query.max_spice),
      jain_only: req.query.jain_only === 'true',
    });
    res.json(result);
  } catch (err) {
    sendError(res, err);
  }
});

commerceRouter.get('/cart', (req: AuthedRequest, res) => {
  try {
    res.json(viewCart(req.user!));
  } catch (err) {
    sendError(res, err);
  }
});

commerceRouter.post('/cart/items', (req: AuthedRequest, res) => {
  const schema = z.object({
    dish_id: z.string().min(1),
    quantity: z.number().int().min(1).max(50).optional(),
    notes: z.string().max(200).optional(),
    replace_restaurant: z.boolean().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid cart item payload', details: parsed.error.flatten() });
    return;
  }
  try {
    res.json(addToCart(req.user!, parsed.data));
  } catch (err) {
    sendError(res, err);
  }
});

commerceRouter.patch('/cart/items/:dishId', (req: AuthedRequest, res) => {
  const schema = z.object({
    quantity: z.number().int().min(0).max(50),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid quantity' });
    return;
  }
  try {
    res.json(updateCartItemQuantity(req.user!, String(req.params.dishId), parsed.data.quantity));
  } catch (err) {
    sendError(res, err);
  }
});

commerceRouter.delete('/cart/items/:dishId', (req: AuthedRequest, res) => {
  try {
    res.json(removeFromCart(req.user!, String(req.params.dishId)));
  } catch (err) {
    sendError(res, err);
  }
});

commerceRouter.delete('/cart', (req: AuthedRequest, res) => {
  try {
    res.json(clearCart(req.user!));
  } catch (err) {
    sendError(res, err);
  }
});

commerceRouter.post('/orders/preview', (req: AuthedRequest, res) => {
  try {
    const address =
      typeof req.body?.delivery_address === 'string' ? req.body.delivery_address : undefined;
    res.json(previewOrder(req.user!, { delivery_address: address }));
  } catch (err) {
    sendError(res, err);
  }
});

commerceRouter.post('/orders', (req: AuthedRequest, res) => {
  const schema = z.object({
    confirmation_id: z.string().min(1),
    confirm_high_value: z.boolean().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: 'confirmation_id is required. Call POST /api/orders/preview first.',
      code: 'CONFIRMATION_REQUIRED',
    });
    return;
  }
  try {
    res.status(201).json(placeOrder(req.user!, parsed.data));
  } catch (err) {
    sendError(res, err);
  }
});

commerceRouter.get('/orders', (req: AuthedRequest, res) => {
  try {
    res.json({
      orders: listOrders(req.user!, numParam(req.query.limit) ?? 30),
      preferences: getUserOrderPreferences(req.user!),
    });
  } catch (err) {
    sendError(res, err);
  }
});

commerceRouter.get('/orders/:id', (req: AuthedRequest, res) => {
  try {
    res.json(trackOrder(req.user!, String(req.params.id)));
  } catch (err) {
    sendError(res, err);
  }
});

commerceRouter.post('/orders/:id/cancel', (req: AuthedRequest, res) => {
  try {
    const reason =
      typeof req.body?.reason === 'string' && req.body.reason.trim()
        ? req.body.reason.trim()
        : 'Cancelled by user';
    res.json(cancelOrder(req.user!, String(req.params.id), reason));
  } catch (err) {
    sendError(res, err);
  }
});

// Demo helper: advance an owned order one step in the lifecycle immediately
commerceRouter.post('/orders/:id/advance', (req: AuthedRequest, res) => {
  try {
    const existing = trackOrder(req.user!, String(req.params.id));
    const updated = advanceOrderStatus(existing.id);
    res.json(updated);
  } catch (err) {
    sendError(res, err);
  }
});

// G3: Live order tracking SSE stream for all user orders
commerceRouter.get('/events/orders', (req: AuthedRequest, res) => {
  const userId = req.user!.id;
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  res.write(`event: connected\ndata: ${JSON.stringify({ ok: true })}\n\n`);

  const onUpdate = (order: OrderRecord) => {
    res.write(`event: order_update\ndata: ${JSON.stringify(order)}\n\n`);
  };

  const keepAlive = setInterval(() => {
    res.write(': ping\n\n');
  }, 20000);

  orderEvents.on(`user:${userId}`, onUpdate);

  req.on('close', () => {
    clearInterval(keepAlive);
    orderEvents.off(`user:${userId}`, onUpdate);
  });
});

// G3: Live order tracking SSE stream for a single order
commerceRouter.get('/orders/:id/stream', (req: AuthedRequest, res) => {
  let order: OrderRecord;
  try {
    order = trackOrder(req.user!, String(req.params.id));
  } catch (err) {
    sendError(res, err);
    return;
  }

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  res.write(`event: order_update\ndata: ${JSON.stringify(order)}\n\n`);

  const onUpdate = (updated: OrderRecord) => {
    res.write(`event: order_update\ndata: ${JSON.stringify(updated)}\n\n`);
  };

  const keepAlive = setInterval(() => {
    res.write(': ping\n\n');
  }, 20000);

  orderEvents.on(`order:${order.id}`, onUpdate);

  req.on('close', () => {
    clearInterval(keepAlive);
    orderEvents.off(`order:${order.id}`, onUpdate);
  });
});

commerceRouter.get('/suggestions', (req: AuthedRequest, res) => {
  try {
    res.json(getTimeOfDaySuggestions(req.user!));
  } catch (err) {
    sendError(res, err);
  }
});
