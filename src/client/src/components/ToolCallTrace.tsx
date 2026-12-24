import React, { useState } from 'react';
import { ChevronDown, ChevronRight, Wrench, CheckCircle2, AlertTriangle, Loader2 } from 'lucide-react';
import type { ToolTraceEntry } from '../types';

interface ToolCallTraceProps {
  traces: ToolTraceEntry[];
  activeTool?: { tool: string; args: Record<string, unknown> } | null;
}

export const ToolCallTrace: React.FC<ToolCallTraceProps> = ({ traces, activeTool }) => {
  const [expanded, setExpanded] = useState(false);

  if (traces.length === 0 && !activeTool) return null;

  return (
    <div className="mb-2.5 rounded-2xl border border-borderwarm bg-canvas/80 overflow-hidden text-xs">
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        className="w-full px-3 py-2 flex items-center justify-between gap-2 hover:bg-white/60 transition-colors"
      >
        <div className="flex items-center gap-2 min-w-0">
          {activeTool ? (
            <Loader2 className="w-3.5 h-3.5 text-brand-500 animate-spin shrink-0" />
          ) : (
            <Wrench className="w-3.5 h-3.5 text-stonewarm shrink-0" />
          )}
          <span className="font-semibold text-ink truncate">
            {activeTool
              ? `Calling ${activeTool.tool}…`
              : `${traces.length} MCP tool call${traces.length === 1 ? '' : 's'}`}
          </span>
          <div className="hidden sm:flex items-center gap-1 flex-wrap">
            {traces.map((t) => (
              <span
                key={t.id}
                className={`px-1.5 py-0.5 rounded font-mono text-[10px] ${
                  t.isError
                    ? 'bg-rose-100 text-rose-700'
                    : 'bg-white border border-borderwarm text-stonewarm'
                }`}
              >
                {t.tool}
              </span>
            ))}
          </div>
        </div>
        {expanded ? (
          <ChevronDown className="w-3.5 h-3.5 text-stonewarm shrink-0" />
        ) : (
          <ChevronRight className="w-3.5 h-3.5 text-stonewarm shrink-0" />
        )}
      </button>

      {expanded && (
        <div className="border-t border-borderwarm divide-y divide-borderwarm bg-white">
          {traces.map((t) => (
            <div key={t.id} className="p-2.5 space-y-1">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 font-mono font-semibold text-[11px] text-ink">
                  {t.isError ? (
                    <AlertTriangle className="w-3.5 h-3.5 text-rose-500" />
                  ) : (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                  )}
                  {t.tool}
                </div>
                <span className="text-[10px] font-mono text-stonewarm">{t.durationMs} ms</span>
              </div>
              <div className="font-mono text-[10px] text-stonewarm bg-canvas rounded-lg px-2 py-1 overflow-x-auto">
                args: {JSON.stringify(t.args)}
              </div>
              <div className="font-mono text-[10px] text-ink/75 bg-canvas/50 rounded-lg px-2 py-1 break-all">
                {t.resultPreview}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
