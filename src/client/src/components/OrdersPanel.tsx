import React from 'react';
import { Package, Heart } from 'lucide-react';
import type { OrderPreferences, OrderRecord } from '../types';
import { OrderTrackerCard } from './OrderTrackerCard';

interface OrdersPanelProps {
  orders: OrderRecord[];
  preferences: OrderPreferences | null;
  onCancel: (orderId: string) => void;
  onAdvance: (orderId: string) => void;
  onReorderPrompt: (dishName: string, restaurantName: string) => void;
}

export const OrdersPanel: React.FC<OrdersPanelProps> = ({
  orders,
  preferences,
  onCancel,
  onAdvance,
  onReorderPrompt,
}) => {
  return (
    <div className="h-full overflow-y-auto scrollbar-thin p-4 lg:p-6">
      <div className="max-w-3xl mx-auto space-y-6">
        <div>
          <h1 className="text-xl font-extrabold text-ink">Live Orders &amp; History</h1>
          <p className="text-xs text-stonewarm">
            Status updates stream live via SSE: PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED.
          </p>
        </div>

        {preferences && preferences.favorite_dishes.length > 0 && (
          <div className="p-4 rounded-2xl bg-white border border-borderwarm space-y-2.5">
            <div className="flex items-center gap-1.5 text-xs font-bold text-ink">
              <Heart className="w-4 h-4 text-brand-500" />
              Your Usual Favorites (Preference Memory)
            </div>
            <div className="flex flex-wrap gap-2">
              {preferences.favorite_dishes.map((fav) => (
                <button
                  key={fav.dish_id}
                  onClick={() => onReorderPrompt(fav.dish_name, fav.restaurant_name)}
                  className="px-3 py-1.5 rounded-xl bg-brand-50 border border-brand-200 hover:bg-brand-100 text-xs font-semibold text-brand-700 transition-colors"
                >
                  {fav.dish_name} · {fav.restaurant_name} ({fav.count}×)
                </button>
              ))}
            </div>
          </div>
        )}

        {orders.length === 0 ? (
          <div className="py-16 text-center bg-white rounded-3xl border border-borderwarm">
            <Package className="w-10 h-10 text-stonewarm/50 mx-auto mb-3" />
            <div className="font-bold text-sm text-ink">No orders yet</div>
            <p className="text-xs text-stonewarm mt-1">
              Place your first order via Genie Chat or Browse to watch live SSE tracking!
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {orders.map((order) => (
              <OrderTrackerCard
                key={order.id}
                order={order}
                onCancel={onCancel}
                onAdvance={onAdvance}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
