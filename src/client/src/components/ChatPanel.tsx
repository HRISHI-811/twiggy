import React, { useEffect, useRef, useState } from 'react';
import {
  Send,
  Sparkles,
  Mic,
  MicOff,
  Volume2,
  VolumeX,
  RotateCcw,
  CheckCircle2,
  AlertTriangle,
  Clock,
  MapPin,
} from 'lucide-react';
import { streamChat } from '../api';
import type {
  CartSummary,
  ChatMessage,
  OrderPreview,
  OrderRecord,
  SuggestionsPayload,
  ToolTraceEntry,
  UserProfile,
} from '../types';
import { ToolCallTrace } from './ToolCallTrace';
import { OrderTrackerCard } from './OrderTrackerCard';

interface ChatPanelProps {
  user: UserProfile;
  conversationId: string | undefined;
  messages: ChatMessage[];
  setMessages: React.Dispatch<React.SetStateAction<ChatMessage[]>>;
  onConversationId: (id: string) => void;
  onCartUpdate: (cart: CartSummary) => void;
  onOrderCreated: (order: OrderRecord) => void;
  onCancelOrder: (orderId: string) => void;
  onAdvanceOrder: (orderId: string) => void;
  onResetChat: () => void;
  suggestions: SuggestionsPayload | null;
  liveOrdersById: Record<string, OrderRecord>;
  llmConfigured: boolean;
  llmModel: string | null;
  queuedPrompt?: string | null;
  onQueuedPromptConsumed?: () => void;
}

// Lightweight markdown renderer for bold, inline code, and line breaks (XSS-safe via React nodes)
function renderFormatted(text: string): React.ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`|\n)/g);
  return parts.map((part, idx) => {
    if (part === '\n') return <br key={idx} />;
    if (part.startsWith('**') && part.endsWith('**')) {
      return (
        <strong key={idx} className="font-bold text-ink">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith('`') && part.endsWith('`')) {
      return (
        <code
          key={idx}
          className="px-1 py-0.5 rounded bg-canvas border border-borderwarm font-mono text-[11px] text-brand-700"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

export const ChatPanel: React.FC<ChatPanelProps> = ({
  user,
  conversationId,
  messages,
  setMessages,
  onConversationId,
  onCartUpdate,
  onOrderCreated,
  onCancelOrder,
  onAdvanceOrder,
  onResetChat,
  suggestions,
  liveOrdersById,
  llmConfigured,
  llmModel,
  queuedPrompt,
  onQueuedPromptConsumed,
}) => {
  const [input, setInput] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [streamText, setStreamText] = useState('');
  const [streamTraces, setStreamTraces] = useState<ToolTraceEntry[]>([]);
  const [activeTool, setActiveTool] = useState<{ tool: string; args: Record<string, unknown> } | null>(null);
  const [streamPreview, setStreamPreview] = useState<OrderPreview | null>(null);
  const [streamOrder, setStreamOrder] = useState<OrderRecord | null>(null);
  const [listening, setListening] = useState(false);
  const [ttsEnabled, setTtsEnabled] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);
  const recognitionRef = useRef<any>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, streamText, streamTraces, activeTool, streamPreview, streamOrder]);

  useEffect(() => {
    if (queuedPrompt) {
      setInput(queuedPrompt);
      onQueuedPromptConsumed?.();
    }
  }, [queuedPrompt, onQueuedPromptConsumed]);

  const speak = (text: string) => {
    if (!ttsEnabled || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    try {
      window.speechSynthesis.cancel();
      const plain = text.replace(/[*`#]/g, '').slice(0, 350);
      const utter = new SpeechSynthesisUtterance(plain);
      utter.lang = 'en-IN';
      utter.rate = 1.03;
      window.speechSynthesis.speak(utter);
    } catch {
      // ignore speech synthesis issues
    }
  };

  const toggleVoice = () => {
    const SpeechRec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRec) {
      alert('Voice input requires Chrome, Edge, or Safari with Web Speech API support.');
      return;
    }
    if (listening && recognitionRef.current) {
      recognitionRef.current.stop();
      setListening(false);
      return;
    }
    const rec = new SpeechRec();
    rec.lang = 'en-IN';
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    rec.onresult = (e: any) => {
      const transcript = e.results?.[0]?.[0]?.transcript;
      if (transcript) {
        setInput((prev) => (prev ? `${prev} ${transcript}` : transcript));
      }
    };
    rec.onerror = () => setListening(false);
    rec.onend = () => setListening(false);
    recognitionRef.current = rec;
    setListening(true);
    rec.start();
  };

  const sendMessage = async (textToSend?: string) => {
    const text = (textToSend ?? input).trim();
    if (!text || streaming) return;
    setInput('');
    setStreaming(true);
    setStreamText('');
    setStreamTraces([]);
    setActiveTool(null);
    setStreamPreview(null);
    setStreamOrder(null);

    const tempUserMsg: ChatMessage = {
      id: `tmp_${Date.now()}`,
      conversation_id: conversationId || '',
      role: 'user',
      content: text,
      tool_traces: [],
      created_at: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, tempUserMsg]);

    let accumulated = '';
    const traces: ToolTraceEntry[] = [];
    let latestPreview: OrderPreview | null = null;
    let latestOrder: OrderRecord | null = null;

    await streamChat(text, conversationId, {
      onMeta: (data) => onConversationId(data.conversation_id),
      onDelta: (delta) => {
        accumulated += delta;
        setStreamText(accumulated);
      },
      onToolStart: (tool, args) => setActiveTool({ tool, args }),
      onToolEnd: (trace) => {
        setActiveTool(null);
        traces.push(trace);
        setStreamTraces([...traces]);
      },
      onPreview: (p) => {
        latestPreview = p;
        setStreamPreview(p);
      },
      onOrder: (o) => {
        latestOrder = o;
        setStreamOrder(o);
        onOrderCreated(o);
      },
      onDone: (data) => {
        setStreaming(false);
        setActiveTool(null);
        setStreamText('');
        setStreamTraces([]);
        setStreamPreview(null);
        setStreamOrder(null);
        onCartUpdate(data.cart);
        if (data.order_card) onOrderCreated(data.order_card);
        setMessages((prev) => [
          ...prev,
          {
            id: data.id,
            conversation_id: data.conversation_id,
            role: 'assistant',
            content: data.reply,
            tool_traces: data.tool_traces || traces,
            preview_card: data.preview_card ?? latestPreview,
            order_card: data.order_card ?? latestOrder,
            created_at: new Date().toISOString(),
          },
        ]);
        speak(data.reply);
      },
      onError: (message) => {
        setStreaming(false);
        setActiveTool(null);
        setMessages((prev) => [
          ...prev,
          {
            id: `err_${Date.now()}`,
            conversation_id: conversationId || '',
            role: 'assistant',
            content: `Oops — ${message}`,
            tool_traces: traces,
            created_at: new Date().toISOString(),
          },
        ]);
      },
    });
  };

  const renderPreviewCard = (preview: OrderPreview) => (
    <div className="mt-2.5 rounded-2xl border border-emerald-200 bg-emerald-50/70 p-3.5 text-xs space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 font-bold text-emerald-900">
          <CheckCircle2 className="w-4 h-4 text-emerald-600" />
          Order Preview · {preview.restaurant?.name}
        </div>
        <span className="font-extrabold text-sm text-ink">₹{preview.total}</span>
      </div>

      <div className="space-y-1 text-ink/85">
        {preview.items.map((i) => (
          <div key={i.dish_id} className="flex justify-between">
            <span>
              {i.quantity}× {i.dish_name}
            </span>
            <span className="font-semibold">₹{i.line_total}</span>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap gap-3 text-[11px] text-stonewarm pt-1 border-t border-emerald-200/80">
        <span className="flex items-center gap-1">
          <Clock className="w-3 h-3 text-brand-500" /> ETA {preview.eta_minutes}m
        </span>
        <span className="flex items-center gap-1 truncate">
          <MapPin className="w-3 h-3 text-brand-500" /> {preview.delivery_address}
        </span>
      </div>

      {preview.requires_high_value_confirm && (
        <div className="p-2 rounded-xl bg-amber-100 border border-amber-300 text-[11px] font-semibold text-amber-900 flex items-center gap-1.5">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
          Total exceeds ₹{preview.high_value_threshold}. Explicit confirmation required!
        </div>
      )}

      <div className="flex items-center gap-2 pt-1">
        <button
          disabled={streaming}
          onClick={() =>
            sendMessage(
              preview.requires_high_value_confirm
                ? `Yes, I explicitly confirm placing this high-value order of ₹${preview.total}`
                : 'Yes, confirm and place the order'
            )
          }
          className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs transition-colors"
        >
          {preview.requires_high_value_confirm ? `Confirm ₹${preview.total} Order` : 'Yes, Place Order'}
        </button>
        <button
          disabled={streaming}
          onClick={() => setInput('Swap the dish for something less spicy')}
          className="px-3 py-2 rounded-xl bg-white border border-borderwarm hover:bg-canvas text-ink font-semibold text-xs transition-colors"
        >
          Edit Cart
        </button>
      </div>
    </div>
  );

  return (
    <div className="h-full flex flex-col bg-canvas">
      {/* Sub-header */}
      <div className="px-4 lg:px-6 py-2.5 border-b border-borderwarm bg-white/70 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs">
          <span
            className={`w-2 h-2 rounded-full ${llmConfigured ? 'bg-emerald-500' : 'bg-amber-500'}`}
          />
          <span className="font-semibold text-ink">
            {llmConfigured ? `Genie AI ready · ${llmModel}` : 'LLM key not set (set GEMINI_API_KEY / GROQ_API_KEY)'}
          </span>
        </div>
        <button
          onClick={onResetChat}
          className="flex items-center gap-1 px-2.5 py-1 rounded-lg border border-borderwarm bg-white hover:bg-canvas text-[11px] font-semibold text-stonewarm hover:text-ink transition-colors"
        >
          <RotateCcw className="w-3 h-3" />
          New Chat
        </button>
      </div>

      {/* Messages area */}
      <div className="flex-1 overflow-y-auto scrollbar-thin px-4 lg:px-8 py-6 space-y-5">
        {messages.length === 0 && !streaming && (
          <div className="max-w-2xl mx-auto pt-4 pb-8 text-center">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-gradient-to-br from-brand-500 to-amber-400 text-white flex items-center justify-center shadow-lift mb-4">
              <Sparkles className="w-7 h-7" />
            </div>
            <h2 className="text-2xl font-extrabold tracking-tight text-ink mb-1.5">
              {suggestions?.greeting || 'Hey'}, {user.name.split(' ')[0]}!
            </h2>
            <p className="text-sm text-stonewarm mb-6 max-w-md mx-auto">
              Tell Genie what you&apos;re craving in English or Hinglish. Your{' '}
              <strong className="text-ink">{user.diet.toUpperCase()}</strong> diet
              {user.allergens.length > 0 ? ` and ${user.allergens.join(', ')} allergy guardrails` : ''}{' '}
              are locked in code.
            </p>

            <div className="grid sm:grid-cols-2 gap-2.5 text-left">
              {(
                suggestions?.prompts || [
                  'Order something spicy under ₹300 arriving in 30 mins',
                  'Get me a light Jain lunch',
                  'Chicken biryani for two',
                  'Kuch chatpata snacks suggest karo',
                ]
              ).map((prompt) => (
                <button
                  key={prompt}
                  onClick={() => sendMessage(prompt)}
                  className="p-3.5 rounded-2xl bg-white border border-borderwarm hover:border-brand-300 hover:shadow-soft text-xs font-semibold text-ink transition-all text-left"
                >
                  &ldquo;{prompt}&rdquo;
                </button>
              ))}
            </div>

            {suggestions && suggestions.featured_dishes.length > 0 && (
              <div className="mt-8 text-left">
                <div className="text-[11px] font-bold uppercase tracking-wider text-stonewarm mb-2.5">
                  Safe {suggestions.slot} picks in {user.city}
                </div>
                <div className="grid sm:grid-cols-2 gap-2">
                  {suggestions.featured_dishes.map((dish) => (
                    <button
                      key={dish.id}
                      onClick={() =>
                        sendMessage(`Tell me about ${dish.name} from ${dish.restaurant_name} and add it to my cart`)
                      }
                      className="flex items-center justify-between p-3 rounded-xl bg-white/80 border border-borderwarm hover:border-brand-300 text-xs transition-all"
                    >
                      <div className="text-left min-w-0">
                        <div className="font-bold text-ink truncate">{dish.name}</div>
                        <div className="text-[11px] text-stonewarm truncate">
                          {dish.restaurant_name} · {dish.eta_minutes}m
                        </div>
                      </div>
                      <span className="font-extrabold text-brand-600 shrink-0 ml-2">₹{dish.price}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        <div className="max-w-3xl mx-auto space-y-5">
          {messages.map((msg) => {
            const liveOrder = msg.order_card
              ? liveOrdersById[msg.order_card.id] || msg.order_card
              : null;

            return (
              <div
                key={msg.id}
                className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                <div className={`max-w-[88%] sm:max-w-[78%] ${msg.role === 'user' ? '' : 'w-full'}`}>
                  {msg.role === 'assistant' && <ToolCallTrace traces={msg.tool_traces || []} />}

                  <div
                    className={`rounded-2xl px-4 py-3 text-sm leading-relaxed shadow-sm ${
                      msg.role === 'user'
                        ? 'bg-ink text-white rounded-br-md'
                        : 'bg-white border border-borderwarm text-ink rounded-bl-md'
                    }`}
                  >
                    {msg.role === 'assistant' ? renderFormatted(msg.content) : msg.content}
                  </div>

                  {msg.preview_card && renderPreviewCard(msg.preview_card)}
                  {liveOrder && (
                    <div className="mt-2.5">
                      <OrderTrackerCard
                        order={liveOrder}
                        compact
                        onCancel={onCancelOrder}
                        onAdvance={onAdvanceOrder}
                      />
                    </div>
                  )}
                </div>
              </div>
            );
          })}

          {streaming && (
            <div className="flex justify-start">
              <div className="w-full max-w-[88%] sm:max-w-[78%]">
                <ToolCallTrace traces={streamTraces} activeTool={activeTool} />
                <div className="rounded-2xl rounded-bl-md px-4 py-3 bg-white border border-borderwarm text-sm leading-relaxed shadow-sm text-ink">
                  {streamText ? (
                    renderFormatted(streamText)
                  ) : (
                    <span className="inline-flex items-center gap-1 py-1">
                      <span className="w-1.5 h-1.5 rounded-full bg-brand-500 typing-dot" />
                      <span className="w-1.5 h-1.5 rounded-full bg-brand-500 typing-dot" />
                      <span className="w-1.5 h-1.5 rounded-full bg-brand-500 typing-dot" />
                    </span>
                  )}
                </div>
                {streamPreview && renderPreviewCard(streamPreview)}
                {streamOrder && (
                  <div className="mt-2.5">
                    <OrderTrackerCard
                      order={liveOrdersById[streamOrder.id] || streamOrder}
                      compact
                      onCancel={onCancelOrder}
                      onAdvance={onAdvanceOrder}
                    />
                  </div>
                )}
              </div>
            </div>
          )}
          <div ref={bottomRef} />
        </div>
      </div>

      {/* Composer */}
      <div className="p-3 lg:p-4 border-t border-borderwarm bg-white">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            sendMessage();
          }}
          className="max-w-3xl mx-auto flex items-center gap-2"
        >
          <button
            type="button"
            onClick={() => setTtsEnabled((v) => !v)}
            className={`p-2.5 rounded-xl border transition-colors ${
              ttsEnabled
                ? 'bg-brand-50 border-brand-300 text-brand-600'
                : 'bg-canvas border-borderwarm text-stonewarm hover:text-ink'
            }`}
            title={ttsEnabled ? 'Voice read-aloud ON' : 'Enable voice read-aloud'}
          >
            {ttsEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
          </button>

          <button
            type="button"
            onClick={toggleVoice}
            className={`p-2.5 rounded-xl border transition-colors ${
              listening
                ? 'bg-rose-500 border-rose-500 text-white animate-pulse'
                : 'bg-canvas border-borderwarm text-stonewarm hover:text-ink'
            }`}
            title="Voice ordering (speak your order)"
          >
            {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
          </button>

          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder='Try: "something spicy under ₹300 in 30 mins" or "kuch tasty veg lao"'
            className="flex-1 px-4 py-2.5 rounded-xl border border-borderwarm bg-canvas/50 text-sm focus:outline-none focus:ring-2 focus:ring-brand-400 focus:bg-white transition-all"
          />

          <button
            type="submit"
            disabled={!input.trim() || streaming}
            className="px-4 py-2.5 rounded-xl bg-brand-500 hover:bg-brand-600 disabled:opacity-50 text-white font-bold text-sm flex items-center gap-1.5 shadow-sm transition-colors"
          >
            <Send className="w-4 h-4" />
            <span className="hidden sm:inline">Send</span>
          </button>
        </form>
      </div>
    </div>
  );
};
