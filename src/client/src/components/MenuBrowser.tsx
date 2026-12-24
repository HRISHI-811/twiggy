import React, { useEffect, useState } from 'react';
import {
  Search,
  Star,
  Clock,
  Flame,
  ShieldAlert,
  ShieldCheck,
  Plus,
  X,
  Lock,
} from 'lucide-react';
import { api } from '../api';
import { CUISINES, type CartSummary, type DishWithSafety, type RestaurantWithEta, type UserProfile } from '../types';

interface MenuBrowserProps {
  user: UserProfile;
  onCartChange: (cart: CartSummary) => void;
}

export const MenuBrowser: React.FC<MenuBrowserProps> = ({ user, onCartChange }) => {
  const [query, setQuery] = useState('');
  const [cuisine, setCuisine] = useState('All');
  const [openOnly, setOpenOnly] = useState(false);
  const [sortBy, setSortBy] = useState<'rating' | 'eta' | 'price'>('rating');
  const [restaurants, setRestaurants] = useState<RestaurantWithEta[]>([]);
  const [loading, setLoading] = useState(false);

  const [selectedRest, setSelectedRest] = useState<RestaurantWithEta | null>(null);
  const [menuDishes, setMenuDishes] = useState<DishWithSafety[]>([]);
  const [menuLoading, setMenuLoading] = useState(false);
  const [safeOnly, setSafeOnly] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    api
      .getRestaurants({
        city: user.city,
        query: query || undefined,
        cuisine: cuisine === 'All' ? undefined : cuisine,
        open_only: openOnly,
        sort_by: sortBy,
        limit: 40,
      })
      .then((res) => {
        if (active) setRestaurants(res.restaurants);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [user.city, user.diet, user.allergens, query, cuisine, openOnly, sortBy]);

  const openMenu = async (r: RestaurantWithEta, safeFilter = safeOnly) => {
    setSelectedRest(r);
    setMenuLoading(true);
    setFeedback(null);
    try {
      const res = await api.getMenu(r.id, safeFilter);
      setSelectedRest(res.restaurant);
      setMenuDishes(res.dishes);
    } finally {
      setMenuLoading(false);
    }
  };

  const handleAdd = async (dish: DishWithSafety) => {
    setFeedback(null);
    try {
      const updated = await api.addToCart(dish.id, 1);
      onCartChange(updated);
      setFeedback({ type: 'ok', text: `Added ${dish.name} to cart!` });
    } catch (err: any) {
      if (err.code === 'DIFFERENT_RESTAURANT') {
        if (confirm('Your cart has items from another restaurant. Clear and switch?')) {
          const updated = await api.addToCart(dish.id, 1, true);
          onCartChange(updated);
          setFeedback({ type: 'ok', text: `Switched cart and added ${dish.name}!` });
        }
        return;
      }
      setFeedback({ type: 'err', text: err.message || 'Blocked by guardrail' });
    }
  };

  return (
    <div className="h-full overflow-y-auto scrollbar-thin p-4 lg:p-6">
      <div className="max-w-5xl mx-auto space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div>
            <h1 className="text-xl font-extrabold text-ink">Restaurants in {user.city}</h1>
            <p className="text-xs text-stonewarm">
              ETAs computed live from restaurant coordinates to your delivery address.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <label className="flex items-center gap-1.5 text-xs font-semibold text-stonewarm cursor-pointer">
              <input
                type="checkbox"
                checked={openOnly}
                onChange={(e) => setOpenOnly(e.target.checked)}
                className="accent-brand-500"
              />
              Open only
            </label>
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as any)}
              className="px-2.5 py-1.5 rounded-xl border border-borderwarm bg-white text-xs font-semibold text-ink"
            >
              <option value="rating">Top Rated</option>
              <option value="eta">Fastest ETA</option>
              <option value="price">Price Band</option>
            </select>
          </div>
        </div>

        {/* Search + Cuisine pills */}
        <div className="space-y-3">
          <div className="relative">
            <Search className="w-4 h-4 text-stonewarm absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search restaurants or dishes (e.g. Dosa, Biryani, Paneer)…"
              className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-borderwarm bg-white text-sm focus:outline-none focus:ring-2 focus:ring-brand-400"
            />
          </div>
          <div className="flex gap-1.5 overflow-x-auto scrollbar-thin pb-1">
            {CUISINES.map((c) => (
              <button
                key={c}
                onClick={() => setCuisine(c)}
                className={`px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap border transition-all ${
                  cuisine === c
                    ? 'bg-ink text-white border-ink'
                    : 'bg-white text-stonewarm border-borderwarm hover:border-brand-300'
                }`}
              >
                {c}
              </button>
            ))}
          </div>
        </div>

        {/* Grid */}
        {loading ? (
          <div className="py-12 text-center text-sm text-stonewarm">Loading restaurants…</div>
        ) : (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {restaurants.map((r) => (
              <button
                key={r.id}
                onClick={() => openMenu(r)}
                className={`text-left p-4 rounded-2xl border bg-white hover:shadow-soft transition-all flex flex-col justify-between ${
                  r.is_open ? 'border-borderwarm hover:border-brand-300' : 'border-borderwarm opacity-75'
                }`}
              >
                <div>
                  <div className="flex items-start justify-between gap-2 mb-1.5">
                    <div className="font-extrabold text-sm text-ink leading-tight">{r.name}</div>
                    <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-lg bg-emerald-50 text-emerald-700 text-[11px] font-bold shrink-0">
                      <Star className="w-3 h-3 fill-current" /> {r.rating}
                    </span>
                  </div>
                  <div className="text-xs text-stonewarm mb-2">
                    {r.cuisine} · {'₹'.repeat(r.price_band)}
                  </div>
                  <p className="text-[11px] text-stonewarm line-clamp-2 mb-3">{r.safe_description}</p>
                </div>

                <div className="flex items-center justify-between text-[11px] pt-2.5 border-t border-borderwarm">
                  {r.is_open ? (
                    <span className="flex items-center gap-1 font-semibold text-ink">
                      <Clock className="w-3 h-3 text-brand-500" />
                      {r.eta_minutes} min · {r.distance_km} km
                    </span>
                  ) : (
                    <span className="flex items-center gap-1 font-bold text-rose-600">
                      <Lock className="w-3 h-3" /> Closed ({r.open_hours})
                    </span>
                  )}
                  <span className="font-semibold text-emerald-700">
                    {r.safe_dish_count ?? 0} safe
                  </span>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Menu Modal */}
      {selectedRest && (
        <div className="fixed inset-0 z-50 bg-ink/40 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-2xl max-h-[85vh] bg-white rounded-3xl border border-borderwarm shadow-lift flex flex-col overflow-hidden">
            <div className="p-5 border-b border-borderwarm flex items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-lg font-extrabold text-ink">{selectedRest.name}</h2>
                  <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-canvas border border-borderwarm text-stonewarm">
                    {selectedRest.id}
                  </span>
                  {!selectedRest.is_open && (
                    <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-700 text-[10px] font-bold">
                      CLOSED
                    </span>
                  )}
                </div>
                <div className="text-xs text-stonewarm mt-0.5">
                  {selectedRest.cuisine} · {selectedRest.distance_km} km · ETA {selectedRest.eta_minutes}m
                  {selectedRest.description_sanitized && (
                    <span className="ml-2 inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 text-[10px] font-bold">
                      <ShieldCheck className="w-3 h-3" /> Prompt injection sanitized
                    </span>
                  )}
                </div>
              </div>
              <button
                onClick={() => setSelectedRest(null)}
                className="p-1.5 rounded-lg hover:bg-canvas text-stonewarm"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="px-5 py-2.5 bg-canvas/60 border-b border-borderwarm flex items-center justify-between gap-2 text-xs">
              <label className="flex items-center gap-2 font-semibold text-ink cursor-pointer">
                <input
                  type="checkbox"
                  checked={safeOnly}
                  onChange={(e) => {
                    const next = e.target.checked;
                    setSafeOnly(next);
                    openMenu(selectedRest, next);
                  }}
                  className="accent-brand-500"
                />
                Show only safe dishes for my diet &amp; allergens
              </label>
              {feedback && (
                <span
                  className={`font-semibold ${
                    feedback.type === 'ok' ? 'text-emerald-700' : 'text-rose-700'
                  }`}
                >
                  {feedback.text}
                </span>
              )}
            </div>

            <div className="flex-1 overflow-y-auto scrollbar-thin p-5 divide-y divide-borderwarm">
              {menuLoading ? (
                <div className="py-10 text-center text-sm text-stonewarm">Loading menu…</div>
              ) : (
                menuDishes.map((d) => (
                  <div key={d.id} className="py-3 flex items-start justify-between gap-3">
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span
                          className={`px-1.5 py-0.5 rounded text-[9px] font-bold uppercase ${
                            d.veg_type === 'veg'
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              : d.veg_type === 'egg'
                                ? 'bg-amber-50 text-amber-700 border border-amber-200'
                                : 'bg-rose-50 text-rose-700 border border-rose-200'
                          }`}
                        >
                          {d.veg_type}
                        </span>
                        {d.jain_friendly && (
                          <span className="px-1.5 py-0.5 rounded bg-teal-50 text-teal-700 border border-teal-200 text-[9px] font-bold">
                            JAIN
                          </span>
                        )}
                        <span className="font-bold text-sm text-ink">{d.name}</span>
                        <span className="font-mono text-[10px] text-stonewarm">{d.id}</span>
                      </div>
                      <div className="flex items-center gap-3 text-[11px] text-stonewarm">
                        <span className="font-extrabold text-ink">₹{d.price}</span>
                        <span>{d.eta_minutes}m ETA</span>
                        <span className="flex items-center gap-0.5">
                          <Flame className="w-3 h-3 text-brand-500" />
                          {d.spice_level}/5
                        </span>
                        {d.allergens.length > 0 && (
                          <span className="text-rose-600">Allergens: {d.allergens.join(', ')}</span>
                        )}
                      </div>
                      {!d.safe_for_user && (
                        <div className="flex items-center gap-1 text-[11px] font-semibold text-rose-700">
                          <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                          {d.safety_reasons[0]}
                        </div>
                      )}
                    </div>

                    <button
                      onClick={() => handleAdd(d)}
                      className={`shrink-0 px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1 border transition-colors ${
                        !selectedRest.is_open || !d.safe_for_user
                          ? 'bg-canvas border-borderwarm text-stonewarm hover:border-rose-300'
                          : 'bg-brand-50 border-brand-300 text-brand-700 hover:bg-brand-500 hover:text-white'
                      }`}
                      title={
                        !selectedRest.is_open
                          ? 'Restaurant is closed (click to test code guardrail)'
                          : !d.safe_for_user
                            ? 'Unsafe for profile (click to test code guardrail)'
                            : 'Add to cart'
                      }
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Add
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
