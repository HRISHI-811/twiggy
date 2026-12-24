import React from 'react';
import {
  MessageSquare,
  UtensilsCrossed,
  Package,
  Plug,
  Sparkles,
  MapPin,
  ShieldCheck,
  LogOut,
  ShoppingBag,
} from 'lucide-react';
import type { UserProfile } from '../types';

export type NavTab = 'chat' | 'menu' | 'orders' | 'mcp';

interface TopBarProps {
  user: UserProfile;
  tab: NavTab;
  setTab: (tab: NavTab) => void;
  cartCount: number;
  activeOrdersCount: number;
  onOpenProfile: () => void;
  onLogout: () => void;
  onToggleCartDrawer: () => void;
}

const DIET_STYLE: Record<string, { label: string; cls: string }> = {
  veg: { label: 'VEG', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  jain: { label: 'JAIN', cls: 'bg-teal-50 text-teal-700 border-teal-200' },
  eggetarian: { label: 'EGG', cls: 'bg-amber-50 text-amber-700 border-amber-200' },
  nonveg: { label: 'NON-VEG', cls: 'bg-rose-50 text-rose-700 border-rose-200' },
};

export const TopBar: React.FC<TopBarProps> = ({
  user,
  tab,
  setTab,
  cartCount,
  activeOrdersCount,
  onOpenProfile,
  onLogout,
  onToggleCartDrawer,
}) => {
  const dietMeta = DIET_STYLE[user.diet] || DIET_STYLE.veg;

  const navItems: Array<{ id: NavTab; label: string; icon: React.ReactNode; badge?: number }> = [
    { id: 'chat', label: 'Genie Chat', icon: <MessageSquare className="w-4 h-4" /> },
    { id: 'menu', label: 'Browse', icon: <UtensilsCrossed className="w-4 h-4" /> },
    {
      id: 'orders',
      label: 'Orders',
      icon: <Package className="w-4 h-4" />,
      badge: activeOrdersCount || undefined,
    },
    { id: 'mcp', label: 'MCP', icon: <Plug className="w-4 h-4" /> },
  ];

  return (
    <header className="h-16 bg-white/90 backdrop-blur-md border-b border-borderwarm px-4 lg:px-6 flex items-center justify-between gap-3 sticky top-0 z-30">
      {/* Brand */}
      <div className="flex items-center gap-2.5 shrink-0">
        <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-brand-500 to-amber-500 flex items-center justify-center shadow-sm text-white">
          <Sparkles className="w-5 h-5" />
        </div>
        <div className="leading-tight hidden sm:block">
          <div className="font-extrabold text-[15px] tracking-tight text-ink">
            Twiggy <span className="text-brand-500">Genie</span>
          </div>
          <div className="text-[11px] font-medium text-stonewarm">AI food ordering · MCP</div>
        </div>
      </div>

      {/* Navigation */}
      <nav className="flex items-center gap-1 bg-canvas p-1 rounded-xl border border-borderwarm">
        {navItems.map((item) => {
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              onClick={() => setTab(item.id)}
              className={`relative flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                active
                  ? 'bg-white text-ink shadow-sm border border-borderwarm/70'
                  : 'text-stonewarm hover:text-ink'
              }`}
            >
              {item.icon}
              <span className="hidden md:inline">{item.label}</span>
              {item.badge ? (
                <span className="ml-0.5 inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 text-[10px] font-bold bg-brand-500 text-white rounded-full">
                  {item.badge}
                </span>
              ) : null}
            </button>
          );
        })}
      </nav>

      {/* Profile pills + Cart trigger */}
      <div className="flex items-center gap-2 shrink-0">
        <button
          onClick={onOpenProfile}
          className="hidden lg:flex items-center gap-2 px-3 py-1.5 rounded-xl border border-borderwarm bg-white hover:border-brand-300 transition-colors text-xs"
          title="Edit profile, address, diet & allergens"
        >
          <span className="flex items-center gap-1 text-ink font-semibold">
            <MapPin className="w-3.5 h-3.5 text-brand-500" />
            {user.city}
          </span>
          <span className="h-3.5 w-px bg-borderwarm" />
          <span className={`px-1.5 py-0.5 rounded border text-[10px] font-bold ${dietMeta.cls}`}>
            {dietMeta.label}
          </span>
          {user.allergens.length > 0 && (
            <span className="flex items-center gap-1 text-[10px] font-semibold text-rose-700 bg-rose-50 border border-rose-200 px-1.5 py-0.5 rounded">
              <ShieldCheck className="w-3 h-3" />
              No {user.allergens.join(', ')}
            </span>
          )}
        </button>

        <button
          onClick={onToggleCartDrawer}
          className="xl:hidden relative flex items-center gap-1.5 px-3 py-2 rounded-xl bg-brand-500 hover:bg-brand-600 text-white text-xs font-bold transition-colors"
        >
          <ShoppingBag className="w-4 h-4" />
          {cartCount > 0 && (
            <span className="px-1.5 py-0.2 bg-white text-brand-600 rounded-full text-[10px] font-extrabold">
              {cartCount}
            </span>
          )}
        </button>

        <button
          onClick={onOpenProfile}
          className="lg:hidden px-2.5 py-1.5 rounded-xl border border-borderwarm bg-white text-xs font-semibold text-ink"
        >
          {user.city}
        </button>

        <button
          onClick={onLogout}
          className="p-2 rounded-xl border border-borderwarm bg-white text-stonewarm hover:text-rose-600 hover:border-rose-200 transition-colors"
          title="Log out"
        >
          <LogOut className="w-4 h-4" />
        </button>
      </div>
    </header>
  );
};
