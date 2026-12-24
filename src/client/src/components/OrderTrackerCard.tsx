import React from 'react';
import {
  CheckCircle2,
  ChefHat,
  Bike,
  PackageCheck,
  Clock,
  XCircle,
  FastForward,
  MapPin,
} from 'lucide-react';
import type { OrderRecord, OrderStatus } from '../types';

const STEPS: Array<{ status: OrderStatus; label: string; icon: React.ReactNode }> = [
  { status: 'PLACED', label: 'Placed', icon: <Clock className="w-3.5 h-3.5" /> },
  { status: 'ACCEPTED', label: 'Accepted', icon: <CheckCircle2 className="w-3.5 h-3.5" /> },
  { status: 'PREPARING', label: 'Preparing', icon: <ChefHat className="w-3.5 h-3.5" /> },
  { status: 'OUT_FOR_DELIVERY', label: 'On the way', icon: <Bike className="w-3.5 h-3.5" /> },
  { status: 'DELIVERED', label: 'Delivered', icon: <PackageCheck className="w-3.5 h-3.5" /> },
];

interface OrderTrackerCardProps {
  order: OrderRecord;
  compact?: boolean;
  onCancel?: (orderId: string) => void;
  onAdvance?: (orderId: string) => void;
}

export const OrderTrackerCard: React.FC<OrderTrackerCardProps> = ({
  order,
  compact = false,
  onCancel,
  onAdvance,
}) => {
  const isCancelled = order.status === 'CANCELLED';
  const currentIdx = STEPS.findIndex((s) => s.status === order.status);
  const canCancel = order.status === 'PLACED' || order.status === 'ACCEPTED';
  const canAdvance = !isCancelled && order.status !== 'DELIVERED';
  const latestEvent = order.events[order.events.length - 1];

  return (
    <div
      className={`rounded-2xl border bg-white shadow-soft overflow-hidden ${
        isCancelled ? 'border-rose-200' : order.status === 'DELIVERED' ? 'border-emerald-200' : 'border-brand-200'
      }`}
    >
      <div
        className={`px-4 py-3 flex items-center justify-between gap-2 ${
          isCancelled
            ? 'bg-rose-50'
            : order.status === 'DELIVERED'
              ? 'bg-emerald-50'
              : 'bg-brand-50'
        }`}
      >
        <div>
          <div className="flex items-center gap-2">
            <span className="font-extrabold text-sm text-ink">{order.restaurant_name}</span>
            <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-white/80 text-stonewarm border border-borderwarm">
              {order.id}
            </span>
          </div>
          <div className="text-[11px] text-stonewarm mt-0.5">
            {latestEvent?.message || `Status: ${order.status}`}
          </div>
        </div>
        <div className="text-right shrink-0">
          <div className="font-extrabold text-sm text-ink">₹{order.total}</div>
          {!isCancelled && order.status !== 'DELIVERED' && (
            <div className="text-[11px] font-semibold text-brand-600">ETA {order.eta_minutes}m</div>
          )}
        </div>
      </div>

      <div className="p-4 space-y-3">
        {isCancelled ? (
          <div className="flex items-center gap-2 text-xs font-semibold text-rose-700">
            <XCircle className="w-4 h-4" />
            Order cancelled{order.cancel_reason ? ` — ${order.cancel_reason}` : ''}
          </div>
        ) : (
          <div className="flex items-center justify-between gap-1">
            {STEPS.map((step, idx) => {
              const done = idx <= currentIdx;
              const active = idx === currentIdx;
              return (
                <React.Fragment key={step.status}>
                  <div className="flex flex-col items-center gap-1 min-w-0">
                    <div
                      className={`w-7 h-7 rounded-full flex items-center justify-center transition-all ${
                        active
                          ? 'bg-brand-500 text-white ring-4 ring-brand-100'
                          : done
                            ? 'bg-emerald-500 text-white'
                            : 'bg-canvas text-stonewarm border border-borderwarm'
                      }`}
                    >
                      {step.icon}
                    </div>
                    <span
                      className={`text-[10px] font-semibold text-center leading-tight ${
                        done ? 'text-ink' : 'text-stonewarm'
                      }`}
                    >
                      {step.label}
                    </span>
                  </div>
                  {idx < STEPS.length - 1 && (
                    <div
                      className={`flex-1 h-0.5 mb-4 rounded-full transition-colors ${
                        idx < currentIdx ? 'bg-emerald-400' : 'bg-borderwarm'
                      }`}
                    />
                  )}
                </React.Fragment>
              );
            })}
          </div>
        )}

        {!compact && (
          <div className="pt-2 border-t border-borderwarm space-y-1.5 text-xs">
            <div className="text-stonewarm flex items-center gap-1.5">
              <MapPin className="w-3.5 h-3.5 text-brand-500 shrink-0" />
              <span className="truncate">{order.delivery_address}</span>
            </div>
            <div className="text-ink/80">
              {order.items.map((i) => `${i.quantity}× ${i.dish_name}`).join(', ')}
            </div>
          </div>
        )}

        {(canCancel || canAdvance) && (
          <div className="flex items-center justify-end gap-2 pt-1">
            {canAdvance && onAdvance && (
              <button
                onClick={() => onAdvance(order.id)}
                className="px-2.5 py-1.5 rounded-lg border border-borderwarm bg-canvas hover:bg-white text-[11px] font-semibold text-ink flex items-center gap-1 transition-colors"
                title="Fast-forward order simulator to next status"
              >
                <FastForward className="w-3 h-3 text-brand-500" />
                Next Stage
              </button>
            )}
            {canCancel && onCancel && (
              <button
                onClick={() => onCancel(order.id)}
                className="px-2.5 py-1.5 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-[11px] font-semibold text-rose-700 transition-colors"
              >
                Cancel Order
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
