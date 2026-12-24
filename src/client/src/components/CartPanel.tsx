import React, { useState } from 'react';
import {
  ShoppingBag,
  ShieldCheck,
  Minus,
  Plus,
  Trash2,
  Clock,
  AlertTriangle,
  Sparkles,
  CheckCircle2,
  X,
} from 'lucide-react';
import { api } from '../api';
import type { CartSummary, OrderPreview, OrderRecord, UserProfile } from '../types';

interface CartPanelProps {
  user: UserProfile;
  cart: CartSummary | null;
  onCartChange: (cart: CartSummary) => void;
  onOrderPlaced: (order: OrderRecord) => void;
  onCloseDrawer?: () => void;
}

export const CartPanel: React.FC<CartPanelProps> = ({
  user,
  cart,
  onCartChange,
  onOrderPlaced,
  onCloseDrawer,
}) => {
  const [preview, setPreview] = useState<OrderPreview | null>(null);
  const [highValueChecked, setHighValueChecked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleQty = async (dishId: string, nextQty: number) => {
    setBusy(true);
    setError(null);
    setPreview(null);
    setHighValueChecked(false);
    try {
      const updated = await api.updateCartItem(dishId, nextQty);
      onCartChange(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update cart');
    } finally {
      setBusy(false);
    }
  };

  const handleClear = async () => {
    setBusy(true);
    setPreview(null);
    setHighValueChecked(false);
    try {
      const updated = await api.clearCart();
      onCartChange(updated);
    } finally {
      setBusy(false);
    }
  };

  const handlePreview = async () => {
    setBusy(true);
    setError(null);
    try {
      const p = await api.previewOrder();
      setPreview(p);
      setHighValueChecked(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not preview order');
    } finally {
      setBusy(false);
    }
  };

  const handlePlaceOrder = async () => {
    if (!preview) return;
    setBusy(true);
    setError(null);
    try {
      const order = await api.placeOrder(
        preview.confirmation_id,
        preview.requires_high_value_confirm ? highValueChecked : false
      );
      setPreview(null);
      setHighValueChecked(false);
      onOrderPlaced(order);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not place order');
    } finally {
      setBusy(false);
    }
  };

  const budgetPct = cart ? Math.min(100, Math.round((cart.total / Math.max(user.default_budget, 1)) * 100)) : 0;

  return (
    <aside className="h-full flex flex-col bg-white border-l border-borderwarm">
      {/* Header */}
      <div className="p-4 border-b border-borderwarm flex items-center justify-between">
        <div className="flex items-center gap-2">
          <ShoppingBag className="w-4 h-4 text-brand-500" />
          <h2 className="font-extrabold text-sm text-ink">Live Cart</h2>
          {cart && cart.item_count > 0 && (
            <span className="px-2 py-0.5 rounded-full bg-brand-50 text-brand-600 text-[11px] font-bold">
              {cart.item_count}
            </span>
          )}
        </div>
        <div className="flex items-center gap-1">
          {cart && cart.items.length > 0 && (
            <button
              onClick={handleClear}
              disabled={busy}
              className="p-1.5 rounded-lg text-stonewarm hover:text-rose-600 hover:bg-rose-50 transition-colors"
              title="Clear cart"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
          {onCloseDrawer && (
            <button onClick={onCloseDrawer} className="p-1.5 rounded-lg text-stonewarm hover:bg-canvas">
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Active Safety Guardrails Banner */}
      <div className="px-4 py-2.5 bg-canvas/70 border-b border-borderwarm">
        <div className="flex items-center gap-1.5 text-[11px] font-bold text-ink mb-1.5">
          <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
          Active Code Guardrails
        </div>
        <div className="flex flex-wrap gap-1.5">
          <span className="px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[10px] font-bold uppercase">
            {user.diet}
          </span>
          {user.allergens.length > 0 ? (
            user.allergens.map((a) => (
              <span
                key={a}
                className="px-2 py-0.5 rounded-full bg-rose-50 border border-rose-200 text-rose-700 text-[10px] font-bold capitalize"
              >
                No {a.replace('_', ' ')}
              </span>
            ))
          ) : (
            <span className="px-2 py-0.5 rounded-full bg-white border border-borderwarm text-stonewarm text-[10px] font-medium">
              No blocked allergens
            </span>
          )}
          <span className="px-2 py-0.5 rounded-full bg-white border border-borderwarm text-stonewarm text-[10px] font-semibold">
            Budget ₹{user.default_budget}
          </span>
        </div>
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto scrollbar-thin p-4 space-y-4">
        {!cart || cart.items.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center py-10 px-4">
            <div className="w-12 h-12 rounded-2xl bg-brand-50 text-brand-500 flex items-center justify-center mb-3">
              <Sparkles className="w-6 h-6" />
            </div>
            <div className="font-bold text-sm text-ink mb-1">Your cart is empty</div>
            <p className="text-xs text-stonewarm leading-relaxed">
              Ask Genie to find something delicious, or add dishes directly from the Browse tab.
            </p>
          </div>
        ) : (
          <>
            {cart.restaurant && (
              <div className="p-3 rounded-2xl bg-canvas border border-borderwarm">
                <div className="flex items-center justify-between gap-2">
                  <div className="font-bold text-xs text-ink truncate">{cart.restaurant.name}</div>
                  <span className="flex items-center gap-1 text-[11px] font-semibold text-brand-600 shrink-0">
                    <Clock className="w-3 h-3" />
                    {cart.eta_minutes} min
                  </span>
                </div>
                <div className="text-[11px] text-stonewarm mt-0.5">
                  {cart.restaurant.cuisine} · {cart.restaurant.distance_km} km away
                </div>
              </div>
            )}

            <div className="space-y-2.5">
              {cart.items.map((item) => (
                <div
                  key={item.dish_id}
                  className="p-3 rounded-2xl border border-borderwarm bg-white flex items-start justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`w-2.5 h-2.5 rounded-sm border shrink-0 flex items-center justify-center ${
                          item.veg_type === 'veg'
                            ? 'border-emerald-600'
                            : item.veg_type === 'egg'
                              ? 'border-amber-600'
                              : 'border-rose-600'
                        }`}
                      >
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${
                            item.veg_type === 'veg'
                              ? 'bg-emerald-600'
                              : item.veg_type === 'egg'
                                ? 'bg-amber-600'
                                : 'bg-rose-600'
                          }`}
                        />
                      </span>
                      <span className="font-semibold text-xs text-ink truncate">{item.dish_name}</span>
                    </div>
                    <div className="text-[11px] text-stonewarm mt-0.5">
                      ₹{item.unit_price} each
                      {item.jain_friendly ? ' · Jain' : ''}
                    </div>
                  </div>
                  <div className="flex flex-col items-end gap-1.5 shrink-0">
                    <div className="flex items-center border border-borderwarm rounded-lg overflow-hidden bg-canvas">
                      <button
                        disabled={busy}
                        onClick={() => handleQty(item.dish_id, item.quantity - 1)}
                        className="p-1 hover:bg-white text-ink"
                      >
                        <Minus className="w-3 h-3" />
                      </button>
                      <span className="px-2 text-xs font-bold text-ink">{item.quantity}</span>
                      <button
                        disabled={busy}
                        onClick={() => handleQty(item.dish_id, item.quantity + 1)}
                        className="p-1 hover:bg-white text-ink"
                      >
                        <Plus className="w-3 h-3" />
                      </button>
                    </div>
                    <span className="text-xs font-bold text-ink">₹{item.line_total}</span>
                  </div>
                </div>
              ))}
            </div>

            {/* Budget Meter */}
            <div className="space-y-1.5">
              <div className="flex justify-between text-[11px] font-semibold">
                <span className={cart.budget_exceeded ? 'text-amber-700' : 'text-stonewarm'}>
                  {cart.budget_exceeded
                    ? `Over ₹${user.default_budget} budget`
                    : `Budget usage (${budgetPct}%)`}
                </span>
                <span className="text-ink">
                  ₹{cart.total} / ₹{user.default_budget}
                </span>
              </div>
              <div className="h-1.5 bg-canvas rounded-full overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all ${
                    cart.requires_high_value_confirm
                      ? 'bg-rose-500'
                      : cart.budget_exceeded
                        ? 'bg-amber-500'
                        : 'bg-emerald-500'
                  }`}
                  style={{ width: `${budgetPct}%` }}
                />
              </div>
            </div>

            {/* High-value warning */}
            {cart.requires_high_value_confirm && (
              <div className="p-3 rounded-2xl bg-amber-50 border border-amber-300 text-xs text-amber-900 flex gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <div>
                  <div className="font-bold">High-value order (&gt; ₹{cart.high_value_threshold})</div>
                  <div className="text-[11px] mt-0.5">
                    Second explicit confirmation is enforced in code before ordering.
                  </div>
                </div>
              </div>
            )}

            {/* Bill Breakdown */}
            <div className="p-3 rounded-2xl bg-canvas/70 border border-borderwarm space-y-1.5 text-xs">
              <div className="flex justify-between text-stonewarm">
                <span>Item total</span>
                <span>₹{cart.subtotal}</span>
              </div>
              <div className="flex justify-between text-stonewarm">
                <span>Delivery fee</span>
                <span>{cart.delivery_fee === 0 ? 'FREE' : `₹${cart.delivery_fee}`}</span>
              </div>
              <div className="flex justify-between text-stonewarm">
                <span>GST (5%)</span>
                <span>₹{cart.tax}</span>
              </div>
              <div className="pt-2 border-t border-borderwarm flex justify-between font-extrabold text-sm text-ink">
                <span>To Pay</span>
                <span>₹{cart.total}</span>
              </div>
            </div>

            {preview && (
              <div className="p-3 rounded-2xl bg-emerald-50 border border-emerald-200 space-y-2 text-xs">
                <div className="flex items-center gap-1.5 font-bold text-emerald-800">
                  <CheckCircle2 className="w-4 h-4" />
                  Preview Ready
                </div>
                <div className="font-mono text-[10px] text-emerald-700 break-all">
                  confirmation_id: {preview.confirmation_id}
                </div>
                <div className="text-[11px] text-emerald-900">
                  Delivering to: {preview.delivery_address}
                </div>
                {preview.requires_high_value_confirm && (
                  <label className="flex items-start gap-2 pt-1 text-[11px] font-semibold text-amber-900 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={highValueChecked}
                      onChange={(e) => setHighValueChecked(e.target.checked)}
                      className="mt-0.5 accent-brand-500"
                    />
                    I explicitly confirm placing this ₹{preview.total} order (above ₹
                    {preview.high_value_threshold}).
                  </label>
                )}
              </div>
            )}

            {error && (
              <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-[11px] text-rose-700 font-medium">
                {error}
              </div>
            )}
          </>
        )}
      </div>

      {/* Footer CTA */}
      {cart && cart.items.length > 0 && (
        <div className="p-4 border-t border-borderwarm bg-white">
          {!preview ? (
            <button
              disabled={busy}
              onClick={handlePreview}
              className="w-full py-3 rounded-xl bg-brand-500 hover:bg-brand-600 disabled:opacity-60 text-white font-bold text-sm shadow-sm transition-colors"
            >
              Preview Order · ₹{cart.total}
            </button>
          ) : (
            <button
              disabled={busy || (preview.requires_high_value_confirm && !highValueChecked)}
              onClick={handlePlaceOrder}
              className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-bold text-sm shadow-sm transition-colors"
            >
              Confirm &amp; Place Order · ₹{preview.total}
            </button>
          )}
        </div>
      )}
    </aside>
  );
};
