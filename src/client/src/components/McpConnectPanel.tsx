import React, { useState } from 'react';
import { Copy, Check, Plug, Terminal, ShieldCheck, KeyRound } from 'lucide-react';
import { getStoredToken } from '../api';
import type { UserProfile } from '../types';

interface McpConnectPanelProps {
  user: UserProfile;
}

const TOOLS = [
  ['search_restaurants', 'Filter by city, cuisine, diet, price, rating, ETA & spice'],
  ['get_menu', 'Menu with veg_type, jain_friendly, allergens, ETA & safety flags'],
  ['add_to_cart', 'Hard-enforces closed restaurant, diet & allergen guardrails'],
  ['view_cart', 'Subtotal, GST, delivery fee, ETA, budget & safety audit'],
  ['preview_order', 'Issues expiring, single-use confirmation_id tied to cart hash'],
  ['place_order', 'Requires valid confirmation_id (+ second confirm > ₹2,000)'],
  ['track_order', 'Live lifecycle status & timeline (user-isolated)'],
  ['cancel_order', 'Cancels PLACED / ACCEPTED orders (user-isolated)'],
  ['update_cart_item', 'Multi-turn quantity edits & removals'],
  ['clear_cart', 'Empties current user cart'],
  ['get_order_history', 'Preference memory & past orders'],
];

export const McpConnectPanel: React.FC<McpConnectPanelProps> = ({ user }) => {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const token = getStoredToken() || '<YOUR_BEARER_TOKEN>';
  const mcpUrl = `${window.location.origin}/mcp`;

  const copy = (key: string, text: string) => {
    navigator.clipboard.writeText(text).then(() => {
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1800);
    });
  };

  const cursorConfig = JSON.stringify(
    {
      mcpServers: {
        'twiggy-genie': {
          url: mcpUrl,
          headers: {
            Authorization: `Bearer ${token}`,
          },
        },
      },
    },
    null,
    2
  );

  const curlEval = `curl -X POST ${window.location.origin}/api/eval/token \\
  -H "Content-Type: application/json" \\
  -d '{"diet":"veg","allergens":["peanut"],"city":"${user.city}","budget":500}'`;

  const curlMcp = `curl -X POST ${mcpUrl} \\
  -H "Content-Type: application/json" \\
  -H "Accept: application/json, text/event-stream" \\
  -H "Authorization: Bearer ${token}" \\
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'`;

  return (
    <div className="h-full overflow-y-auto scrollbar-thin p-4 lg:p-6">
      <div className="max-w-3xl mx-auto space-y-5">
        <div>
          <div className="flex items-center gap-2">
            <Plug className="w-5 h-5 text-brand-500" />
            <h1 className="text-xl font-extrabold text-ink">Connect Any MCP Client</h1>
          </div>
          <p className="text-xs text-stonewarm mt-1">
            Streamable HTTP endpoint authenticated per user via Bearer token. Connect Claude Desktop,
            Cursor, ChatGPT, or MCP Inspector directly.
          </p>
        </div>

        {/* Endpoint & Token */}
        <div className="p-4 rounded-2xl bg-white border border-borderwarm space-y-3">
          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-stonewarm mb-1">
              MCP Endpoint URL
            </div>
            <div className="flex items-center gap-2">
              <code className="flex-1 px-3 py-2 rounded-xl bg-canvas border border-borderwarm font-mono text-xs text-ink truncate">
                {mcpUrl}
              </code>
              <button
                onClick={() => copy('url', mcpUrl)}
                className="px-3 py-2 rounded-xl border border-borderwarm bg-white hover:bg-canvas text-xs font-semibold flex items-center gap-1"
              >
                {copiedKey === 'url' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                Copy
              </button>
            </div>
          </div>

          <div>
            <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-stonewarm mb-1">
              <KeyRound className="w-3.5 h-3.5" /> Your Bearer Token ({user.diet.toUpperCase()} · {user.city})
            </div>
            <div className="flex items-center gap-2">
              <code className="flex-1 px-3 py-2 rounded-xl bg-canvas border border-borderwarm font-mono text-[11px] text-ink truncate">
                {token}
              </code>
              <button
                onClick={() => copy('tok', token)}
                className="px-3 py-2 rounded-xl border border-borderwarm bg-white hover:bg-canvas text-xs font-semibold flex items-center gap-1"
              >
                {copiedKey === 'tok' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                Copy
              </button>
            </div>
          </div>
        </div>

        {/* Cursor / Claude Desktop Config */}
        <div className="p-4 rounded-2xl bg-white border border-borderwarm space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-ink flex items-center gap-1.5">
              <Terminal className="w-4 h-4 text-brand-500" />
              Cursor / MCP Client JSON Config
            </span>
            <button
              onClick={() => copy('cfg', cursorConfig)}
              className="px-2.5 py-1 rounded-lg border border-borderwarm text-[11px] font-semibold flex items-center gap-1 hover:bg-canvas"
            >
              {copiedKey === 'cfg' ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
              Copy JSON
            </button>
          </div>
          <pre className="p-3 rounded-xl bg-[#1C1917] text-amber-100 font-mono text-[11px] overflow-x-auto leading-relaxed">
            {cursorConfig}
          </pre>
        </div>

        {/* Automated Test Token & cURL */}
        <div className="p-4 rounded-2xl bg-white border border-borderwarm space-y-3">
          <div className="text-xs font-bold text-ink">1. Generate a Fresh Isolated Test Token</div>
          <pre className="p-3 rounded-xl bg-[#1C1917] text-emerald-200 font-mono text-[11px] overflow-x-auto">
            {curlEval}
          </pre>
          <div className="text-xs font-bold text-ink">2. Verify Tools List Over Streamable HTTP</div>
          <pre className="p-3 rounded-xl bg-[#1C1917] text-sky-200 font-mono text-[11px] overflow-x-auto">
            {curlMcp}
          </pre>
        </div>

        {/* Tools Table */}
        <div className="p-4 rounded-2xl bg-white border border-borderwarm">
          <div className="flex items-center gap-1.5 text-xs font-bold text-ink mb-3">
            <ShieldCheck className="w-4 h-4 text-emerald-600" />
            Exposed MCP Tools ({TOOLS.length})
          </div>
          <div className="divide-y divide-borderwarm text-xs">
            {TOOLS.map(([name, desc]) => (
              <div key={name} className="py-2 flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-4">
                <code className="font-mono font-semibold text-brand-700 sm:w-44 shrink-0">{name}</code>
                <span className="text-stonewarm">{desc}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
