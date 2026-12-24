import React, { useCallback, useEffect, useState } from 'react';
import { api, getStoredToken, setStoredToken } from './api';
import type {
  CartSummary,
  ChatMessage,
  OrderPreferences,
  OrderRecord,
  SuggestionsPayload,
  UserProfile,
} from './types';
import { TopBar, type NavTab } from './components/TopBar';
import { AuthModal } from './components/AuthModal';
import { ProfileModal } from './components/ProfileModal';
import { ChatPanel } from './components/ChatPanel';
import { CartPanel } from './components/CartPanel';
import { MenuBrowser } from './components/MenuBrowser';
import { OrdersPanel } from './components/OrdersPanel';
import { McpConnectPanel } from './components/McpConnectPanel';

export default function App() {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [booting, setBooting] = useState(true);
  const [tab, setTab] = useState<NavTab>('chat');
  const [showProfile, setShowProfile] = useState(false);
  const [cartDrawerOpen, setCartDrawerOpen] = useState(false);

  const [cart, setCart] = useState<CartSummary | null>(null);
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [preferences, setPreferences] = useState<OrderPreferences | null>(null);
  const [suggestions, setSuggestions] = useState<SuggestionsPayload | null>(null);

  const [conversationId, setConversationId] = useState<string | undefined>(undefined);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [llmConfigured, setLlmConfigured] = useState(false);
  const [llmModel, setLlmModel] = useState<string | null>(null);
  const [queuedPrompt, setQueuedPrompt] = useState<string | null>(null);

  const loadWorkspace = useCallback(async () => {
    const [cartRes, ordersRes, convRes, sugRes] = await Promise.all([
      api.getCart(),
      api.getOrders(),
      api.getActiveConversation(),
      api.getSuggestions(),
    ]);
    setCart(cartRes);
    setOrders(ordersRes.orders);
    setPreferences(ordersRes.preferences);
    setConversationId(convRes.conversation_id);
    setMessages(convRes.messages);
    setLlmConfigured(convRes.llm_configured);
    setLlmModel(convRes.llm_model);
    setSuggestions(sugRes);
  }, []);

  useEffect(() => {
    const token = getStoredToken();
    if (!token) {
      setBooting(false);
      return;
    }
    api
      .getProfile()
      .then(async (res) => {
        setUser(res.user);
        await loadWorkspace();
      })
      .catch(() => {
        setStoredToken(null);
      })
      .finally(() => setBooting(false));
  }, [loadWorkspace]);

  // G3: Subscribe to user-scoped live order updates via SSE
  useEffect(() => {
    if (!user) return;
    const token = getStoredToken();
    if (!token) return;
    const es = new EventSource(`/api/events/orders?token=${encodeURIComponent(token)}`);
    es.addEventListener('order_update', (ev) => {
      try {
        const updated = JSON.parse((ev as MessageEvent).data) as OrderRecord;
        setOrders((prev) => {
          const exists = prev.some((o) => o.id === updated.id);
          if (exists) return prev.map((o) => (o.id === updated.id ? updated : o));
          return [updated, ...prev];
        });
      } catch {
        // ignore malformed event
      }
    });
    return () => {
      es.close();
    };
  }, [user]);

  const handleAuthenticated = async (nextUser: UserProfile, _token: string) => {
    setUser(nextUser);
    await loadWorkspace();
  };

  const handleLogout = () => {
    setStoredToken(null);
    setUser(null);
    setCart(null);
    setOrders([]);
    setMessages([]);
    setConversationId(undefined);
    setTab('chat');
  };

  const handleProfileSaved = async (updated: UserProfile) => {
    setUser(updated);
    const [cartRes, sugRes] = await Promise.all([api.getCart(), api.getSuggestions()]);
    setCart(cartRes);
    setSuggestions(sugRes);
  };

  const handleOrderCreated = async (order: OrderRecord) => {
    setOrders((prev) => {
      const exists = prev.some((o) => o.id === order.id);
      return exists ? prev.map((o) => (o.id === order.id ? order : o)) : [order, ...prev];
    });
    const cartRes = await api.getCart();
    setCart(cartRes);
  };

  const handleCancelOrder = async (orderId: string) => {
    try {
      const updated = await api.cancelOrder(orderId, 'Cancelled via Twiggy UI');
      setOrders((prev) => prev.map((o) => (o.id === orderId ? updated : o)));
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Could not cancel order');
    }
  };

  const handleAdvanceOrder = async (orderId: string) => {
    try {
      const updated = await api.advanceOrder(orderId);
      setOrders((prev) => prev.map((o) => (o.id === orderId ? updated : o)));
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Could not advance order');
    }
  };

  const handleResetChat = async () => {
    const res = await api.resetConversation();
    setConversationId(res.conversation_id);
    setMessages([]);
  };

  const liveOrdersById: Record<string, OrderRecord> = {};
  for (const o of orders) liveOrdersById[o.id] = o;

  const activeOrdersCount = orders.filter(
    (o) => o.status !== 'DELIVERED' && o.status !== 'CANCELLED'
  ).length;

  if (booting) {
    return (
      <div className="h-screen flex items-center justify-center bg-canvas text-stonewarm text-sm font-semibold">
        Loading Twiggy Genie…
      </div>
    );
  }

  if (!user) {
    return <AuthModal onAuthenticated={handleAuthenticated} />;
  }

  return (
    <div className="h-screen flex flex-col overflow-hidden bg-canvas">
      <TopBar
        user={user}
        tab={tab}
        setTab={setTab}
        cartCount={cart?.item_count ?? 0}
        activeOrdersCount={activeOrdersCount}
        onOpenProfile={() => setShowProfile(true)}
        onLogout={handleLogout}
        onToggleCartDrawer={() => setCartDrawerOpen(true)}
      />

      <div className="flex-1 flex overflow-hidden">
        <main className="flex-1 overflow-hidden">
          {tab === 'chat' && (
            <ChatPanel
              user={user}
              conversationId={conversationId}
              messages={messages}
              setMessages={setMessages}
              onConversationId={setConversationId}
              onCartUpdate={setCart}
              onOrderCreated={handleOrderCreated}
              onCancelOrder={handleCancelOrder}
              onAdvanceOrder={handleAdvanceOrder}
              onResetChat={handleResetChat}
              suggestions={suggestions}
              liveOrdersById={liveOrdersById}
              llmConfigured={llmConfigured}
              llmModel={llmModel}
              queuedPrompt={queuedPrompt}
              onQueuedPromptConsumed={() => setQueuedPrompt(null)}
            />
          )}
          {tab === 'menu' && <MenuBrowser user={user} onCartChange={setCart} />}
          {tab === 'orders' && (
            <OrdersPanel
              orders={orders}
              preferences={preferences}
              onCancel={handleCancelOrder}
              onAdvance={handleAdvanceOrder}
              onReorderPrompt={(dish, rest) => {
                setQueuedPrompt(`Reorder ${dish} from ${rest}`);
                setTab('chat');
              }}
            />
          )}
          {tab === 'mcp' && <McpConnectPanel user={user} />}
        </main>

        {/* Desktop Live Cart Sidebar */}
        <div className="hidden xl:block w-[350px] shrink-0 h-full overflow-hidden">
          <CartPanel
            user={user}
            cart={cart}
            onCartChange={setCart}
            onOrderPlaced={(order) => {
              handleOrderCreated(order);
              setTab('orders');
            }}
          />
        </div>
      </div>

      {/* Mobile/Tablet Cart Drawer */}
      {cartDrawerOpen && (
        <div className="xl:hidden fixed inset-0 z-50 bg-ink/40 backdrop-blur-sm flex justify-end">
          <div className="w-full max-w-[360px] h-full shadow-lift">
            <CartPanel
              user={user}
              cart={cart}
              onCartChange={setCart}
              onOrderPlaced={(order) => {
                handleOrderCreated(order);
                setCartDrawerOpen(false);
                setTab('orders');
              }}
              onCloseDrawer={() => setCartDrawerOpen(false)}
            />
          </div>
        </div>
      )}

      {showProfile && (
        <ProfileModal
          user={user}
          onClose={() => setShowProfile(false)}
          onSaved={handleProfileSaved}
        />
      )}
    </div>
  );
}
