import { EventEmitter } from 'node:events';
import { config } from './config.js';
import { getDb } from './db.js';
import { ORDER_LIFECYCLE, type OrderEvent, type OrderRecord, type OrderStatus } from './types.js';

export const orderEvents = new EventEmitter();
orderEvents.setMaxListeners(200);

const STATUS_MESSAGES: Record<OrderStatus, string> = {
  PLACED: 'Order placed and sent to the restaurant.',
  ACCEPTED: 'Restaurant accepted your order and queued it for the kitchen.',
  PREPARING: 'Chef is freshly preparing your dishes.',
  OUT_FOR_DELIVERY: 'Delivery partner picked up your order and is on the way!',
  DELIVERED: 'Order delivered. Enjoy your meal!',
  CANCELLED: 'Order was cancelled.',
};

interface OrderRow {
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
  items_json: string;
  events_json: string;
  created_at: string;
  updated_at: string;
}

export function rowToOrder(row: OrderRow): OrderRecord {
  return {
    id: row.id,
    user_id: row.user_id,
    restaurant_id: row.restaurant_id,
    restaurant_name: row.restaurant_name,
    status: row.status,
    subtotal: row.subtotal,
    delivery_fee: row.delivery_fee,
    tax: row.tax,
    total: row.total,
    eta_minutes: row.eta_minutes,
    delivery_address: row.delivery_address,
    confirmation_id: row.confirmation_id,
    cancel_reason: row.cancel_reason,
    items: JSON.parse(row.items_json),
    events: JSON.parse(row.events_json),
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

export function emitOrderUpdate(order: OrderRecord): void {
  orderEvents.emit(`user:${order.user_id}`, order);
  orderEvents.emit(`order:${order.id}`, order);
}

export function advanceOrderStatus(orderId: string): OrderRecord | null {
  const db = getDb();
  const row = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId) as OrderRow | undefined;
  if (!row) return null;

  const idx = ORDER_LIFECYCLE.indexOf(row.status);
  if (idx === -1 || idx >= ORDER_LIFECYCLE.length - 1) {
    return rowToOrder(row);
  }

  const nextStatus = ORDER_LIFECYCLE[idx + 1];
  const now = new Date().toISOString();
  const events: OrderEvent[] = JSON.parse(row.events_json);
  events.push({
    status: nextStatus,
    timestamp: now,
    message: STATUS_MESSAGES[nextStatus],
  });

  db.prepare(`
    UPDATE orders
    SET status = ?, events_json = ?, updated_at = ?
    WHERE id = ?
  `).run(nextStatus, JSON.stringify(events), now, orderId);

  const updated = rowToOrder(db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId) as unknown as OrderRow);
  emitOrderUpdate(updated);
  return updated;
}

let simTimer: NodeJS.Timeout | null = null;

export function startOrderSimulator(intervalMs = config.orderSimIntervalMs): void {
  if (simTimer) return;
  const tickMs = Math.max(2000, Math.min(intervalMs, 30000));
  simTimer = setInterval(() => {
    try {
      const db = getDb();
      const active = db
        .prepare(
          `SELECT id, updated_at FROM orders WHERE status IN ('PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY')`
        )
        .all() as Array<{ id: string; updated_at: string }>;

      const nowMs = Date.now();
      for (const row of active) {
        const elapsed = nowMs - new Date(row.updated_at).getTime();
        if (elapsed >= intervalMs) {
          advanceOrderStatus(row.id);
        }
      }
    } catch {
      // Ignore transient timer errors during shutdown
    }
  }, tickMs);
  if (typeof simTimer.unref === 'function') {
    simTimer.unref();
  }
}

export function stopOrderSimulator(): void {
  if (simTimer) {
    clearInterval(simTimer);
    simTimer = null;
  }
}
