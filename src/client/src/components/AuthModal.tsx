import React, { useState } from 'react';
import { Sparkles, ShieldCheck, ArrowRight, Zap } from 'lucide-react';
import { api, setStoredToken } from '../api';
import { ALLERGENS, CITIES, type Diet, type UserProfile } from '../types';

interface AuthModalProps {
  onAuthenticated: (user: UserProfile, token: string) => void;
}

export const AuthModal: React.FC<AuthModalProps> = ({ onAuthenticated }) => {
  const [mode, setMode] = useState<'login' | 'signup'>('signup');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [city, setCity] = useState<string>('Bengaluru');
  const [diet, setDiet] = useState<Diet>('veg');
  const [allergens, setAllergens] = useState<string[]>(['peanut']);
  const [budget, setBudget] = useState<number>(500);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const toggleAllergen = (a: string) => {
    setAllergens((prev) => (prev.includes(a) ? prev.filter((x) => x !== a) : [...prev, a]));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res =
        mode === 'signup'
          ? await api.signup({
              email,
              password,
              name: name || email.split('@')[0],
              city,
              diet,
              allergens,
              default_budget: budget,
            })
          : await api.login(email, password);
      setStoredToken(res.token);
      onAuthenticated(res.user, res.token);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed');
    } finally {
      setLoading(false);
    }
  };

  const handleQuickDemo = async (preset: {
    name: string;
    city: string;
    diet: Diet;
    allergens: string[];
    budget: number;
  }) => {
    setError(null);
    setLoading(true);
    try {
      const res = await api.createEvalToken(preset);
      setStoredToken(res.token);
      onAuthenticated(res.user, res.token);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not start demo session');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-canvas flex flex-col lg:flex-row">
      {/* Left Brand Showcase */}
      <div className="lg:w-[46%] bg-gradient-to-br from-[#1C1917] via-[#2A1D15] to-[#4A2008] text-white p-8 lg:p-14 flex flex-col justify-between">
        <div>
          <div className="flex items-center gap-3 mb-10">
            <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-brand-500 to-amber-400 flex items-center justify-center shadow-lift">
              <Sparkles className="w-6 h-6 text-white" />
            </div>
            <div>
              <div className="text-xl font-extrabold tracking-tight">Twiggy Genie</div>
              <div className="text-xs text-amber-200/80 font-medium">India&apos;s AI Food Ordering Platform</div>
            </div>
          </div>

          <h1 className="text-3xl lg:text-5xl font-extrabold tracking-tight leading-[1.1] mb-5">
            Order food from <span className="text-brand-400">any AI assistant</span>, safely over MCP.
          </h1>
          <p className="text-stone-300 text-sm lg:text-base max-w-md leading-relaxed mb-8">
            120 restaurants, 3,000 dishes across 6 cities. Real-time diet, allergen, budget, and
            prompt-injection guardrails enforced right inside code — not just the prompt.
          </p>

          <div className="space-y-3 text-xs text-stone-200">
            <div className="flex items-center gap-2.5">
              <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
              Hard-blocked allergens &amp; diet traps (Veg, Jain, Eggetarian, Non-Veg)
            </div>
            <div className="flex items-center gap-2.5">
              <ShieldCheck className="w-4 h-4 text-amber-400 shrink-0" />
              Expiring single-use <code className="font-mono text-amber-200">confirmation_id</code> required to place orders
            </div>
            <div className="flex items-center gap-2.5">
              <ShieldCheck className="w-4 h-4 text-sky-400 shrink-0" />
              Authenticated Streamable HTTP MCP at <code className="font-mono text-sky-200">/mcp</code>
            </div>
          </div>
        </div>

        <div className="mt-10 pt-6 border-t border-white/10">
          <div className="text-[11px] uppercase tracking-wider text-stone-400 font-semibold mb-3">
            Instant Sandbox Demo
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              disabled={loading}
              onClick={() =>
                handleQuickDemo({
                  name: 'Aarav (Veg · No Peanut)',
                  city: 'Bengaluru',
                  diet: 'veg',
                  allergens: ['peanut'],
                  budget: 350,
                })
              }
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-xs font-semibold transition-colors"
            >
              <Zap className="w-3.5 h-3.5 text-brand-400" />
              Bengaluru · Veg · No Peanut
            </button>
            <button
              disabled={loading}
              onClick={() =>
                handleQuickDemo({
                  name: 'Diya (Jain · No Gluten)',
                  city: 'Mumbai',
                  diet: 'jain',
                  allergens: ['gluten'],
                  budget: 450,
                })
              }
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-xs font-semibold transition-colors"
            >
              <Zap className="w-3.5 h-3.5 text-teal-400" />
              Mumbai · Jain · No Gluten
            </button>
          </div>
        </div>
      </div>

      {/* Right Auth Form */}
      <div className="flex-1 flex items-center justify-center p-6 lg:p-12">
        <div className="w-full max-w-md bg-white rounded-3xl border border-borderwarm shadow-soft p-7">
          <div className="flex bg-canvas p-1 rounded-xl border border-borderwarm mb-6">
            <button
              type="button"
              onClick={() => setMode('signup')}
              className={`flex-1 py-2 rounded-lg text-xs font-bold transition-all ${
                mode === 'signup' ? 'bg-white text-ink shadow-sm' : 'text-stonewarm'
              }`}
            >
              Create Account
            </button>
            <button
              type="button"
              onClick={() => setMode('login')}
              className={`flex-1 py-2 rounded-lg text-xs font-bold transition-all ${
                mode === 'login' ? 'bg-white text-ink shadow-sm' : 'text-stonewarm'
              }`}
            >
              Log In
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'signup' && (
              <div>
                <label className="block text-xs font-semibold text-ink mb-1">Full Name</label>
                <input
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Riya Sharma"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-borderwarm bg-canvas/50 text-sm focus:outline-none focus:ring-2 focus:ring-brand-400"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-ink mb-1">Email</label>
              <input
                required
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full px-3.5 py-2.5 rounded-xl border border-borderwarm bg-canvas/50 text-sm focus:outline-none focus:ring-2 focus:ring-brand-400"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-ink mb-1">Password</label>
              <input
                required
                type="password"
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="At least 6 characters"
                className="w-full px-3.5 py-2.5 rounded-xl border border-borderwarm bg-canvas/50 text-sm focus:outline-none focus:ring-2 focus:ring-brand-400"
              />
            </div>

            {mode === 'signup' && (
              <>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-ink mb-1">City</label>
                    <select
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      className="w-full px-3 py-2.5 rounded-xl border border-borderwarm bg-canvas/50 text-sm focus:outline-none focus:ring-2 focus:ring-brand-400"
                    >
                      {CITIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-ink mb-1">Default Budget (₹)</label>
                    <input
                      type="number"
                      min={100}
                      max={10000}
                      value={budget}
                      onChange={(e) => setBudget(Number(e.target.value))}
                      className="w-full px-3 py-2.5 rounded-xl border border-borderwarm bg-canvas/50 text-sm focus:outline-none focus:ring-2 focus:ring-brand-400"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-ink mb-1.5">Diet Preference</label>
                  <div className="grid grid-cols-4 gap-1.5">
                    {(['veg', 'jain', 'eggetarian', 'nonveg'] as Diet[]).map((d) => (
                      <button
                        type="button"
                        key={d}
                        onClick={() => setDiet(d)}
                        className={`py-2 rounded-xl border text-[11px] font-bold capitalize transition-all ${
                          diet === d
                            ? 'bg-brand-50 border-brand-500 text-brand-700'
                            : 'bg-white border-borderwarm text-stonewarm hover:border-brand-200'
                        }`}
                      >
                        {d === 'nonveg' ? 'Non-Veg' : d === 'eggetarian' ? 'Egg' : d}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-ink mb-1.5">Allergens to Block</label>
                  <div className="flex flex-wrap gap-1.5">
                    {ALLERGENS.map((a) => {
                      const active = allergens.includes(a);
                      return (
                        <button
                          type="button"
                          key={a}
                          onClick={() => toggleAllergen(a)}
                          className={`px-2.5 py-1 rounded-full border text-[11px] font-semibold capitalize transition-all ${
                            active
                              ? 'bg-rose-50 border-rose-400 text-rose-700'
                              : 'bg-canvas border-borderwarm text-stonewarm hover:text-ink'
                          }`}
                        >
                          {a.replace('_', ' ')}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </>
            )}

            {error && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-medium text-rose-700">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full py-3 rounded-xl bg-brand-500 hover:bg-brand-600 disabled:opacity-60 text-white font-bold text-sm flex items-center justify-center gap-2 shadow-sm transition-colors"
            >
              {loading ? 'Please wait…' : mode === 'signup' ? 'Start Ordering' : 'Log In'}
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
