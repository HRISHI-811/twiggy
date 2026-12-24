import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, type AuthedRequest } from '../auth.js';
import { runGenieAgent, type AgentHistoryMessage } from '../agent.js';
import { viewCart } from '../commerce.js';
import { getDb } from '../db.js';
import { getLlmConfig } from '../config.js';
import type { ChatMessage } from '../types.js';

export const chatRouter = Router();
chatRouter.use(requireAuth);

function getOrCreateConversation(userId: string, conversationId?: string, firstPrompt?: string): string {
  const db = getDb();
  if (conversationId) {
    const existing = db
      .prepare('SELECT id FROM conversations WHERE id = ? AND user_id = ?')
      .get(conversationId, userId) as { id: string } | undefined;
    if (existing) return existing.id;
  }

  const latest = db
    .prepare('SELECT id FROM conversations WHERE user_id = ? ORDER BY updated_at DESC LIMIT 1')
    .get(userId) as { id: string } | undefined;
  if (!conversationId && latest) {
    return latest.id;
  }

  const id = `conv_${crypto.randomUUID().slice(0, 12)}`;
  const now = new Date().toISOString();
  const title = (firstPrompt || 'Genie Order Chat').slice(0, 48);
  db.prepare(
    'INSERT INTO conversations (id, user_id, title, created_at, updated_at) VALUES (?, ?, ?, ?, ?)'
  ).run(id, userId, title, now, now);
  return id;
}

function loadMessages(conversationId: string): ChatMessage[] {
  const db = getDb();
  const rows = db
    .prepare('SELECT * FROM messages WHERE conversation_id = ? ORDER BY created_at ASC')
    .all(conversationId) as Array<{
    id: string;
    conversation_id: string;
    role: 'user' | 'assistant';
    content: string;
    tool_traces_json: string;
    preview_card_json: string | null;
    order_card_json: string | null;
    created_at: string;
  }>;

  return rows.map((r) => ({
    id: r.id,
    conversation_id: r.conversation_id,
    role: r.role,
    content: r.content,
    tool_traces: JSON.parse(r.tool_traces_json || '[]'),
    preview_card: r.preview_card_json ? JSON.parse(r.preview_card_json) : null,
    order_card: r.order_card_json ? JSON.parse(r.order_card_json) : null,
    created_at: r.created_at,
  }));
}

chatRouter.get('/conversations/active', (req: AuthedRequest, res) => {
  const convId = getOrCreateConversation(req.user!.id);
  const messages = loadMessages(convId);
  const llm = getLlmConfig();
  res.json({
    conversation_id: convId,
    messages,
    llm_configured: Boolean(llm),
    llm_provider: llm?.provider ?? null,
    llm_model: llm?.model ?? null,
  });
});

chatRouter.post('/conversations/reset', (req: AuthedRequest, res) => {
  const db = getDb();
  const id = `conv_${crypto.randomUUID().slice(0, 12)}`;
  const now = new Date().toISOString();
  db.prepare(
    'INSERT INTO conversations (id, user_id, title, created_at, updated_at) VALUES (?, ?, ?, ?, ?)'
  ).run(id, req.user!.id, 'New Order Chat', now, now);
  res.json({ conversation_id: id, messages: [] });
});

chatRouter.post('/chat', async (req: AuthedRequest, res) => {
  const schema = z.object({
    message: z.string().min(1).max(2000),
    conversation_id: z.string().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Message is required.' });
    return;
  }

  const user = req.user!;
  const db = getDb();
  const convId = getOrCreateConversation(user.id, parsed.data.conversation_id, parsed.data.message);
  const priorMessages = loadMessages(convId);
  const history: AgentHistoryMessage[] = priorMessages.map((m) => ({
    role: m.role,
    content: m.content,
  }));

  const now = new Date().toISOString();
  const userMsgId = `msg_${crypto.randomUUID().slice(0, 10)}`;
  db.prepare(
    `INSERT INTO messages (id, conversation_id, role, content, tool_traces_json, created_at)
     VALUES (?, ?, 'user', ?, '[]', ?)`
  ).run(userMsgId, convId, parsed.data.message, now);

  // Set up SSE response
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  const send = (event: string, data: unknown) => {
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  };

  send('meta', { conversation_id: convId, user_message_id: userMsgId });

  try {
    const result = await runGenieAgent(user, history, parsed.data.message, {
      onDelta: (text) => send('delta', { text }),
      onToolStart: (tool, args) => send('tool_start', { tool, args }),
      onToolEnd: (trace) => send('tool_end', trace),
      onPreview: (preview) => send('preview', preview),
      onOrder: (order) => send('order', order),
    });

    const assistantMsgId = `msg_${crypto.randomUUID().slice(0, 10)}`;
    const assistantNow = new Date().toISOString();
    db.prepare(
      `INSERT INTO messages (id, conversation_id, role, content, tool_traces_json, preview_card_json, order_card_json, created_at)
       VALUES (?, ?, 'assistant', ?, ?, ?, ?, ?)`
    ).run(
      assistantMsgId,
      convId,
      result.reply,
      JSON.stringify(result.toolTraces),
      result.previewCard ? JSON.stringify(result.previewCard) : null,
      result.orderCard ? JSON.stringify(result.orderCard) : null,
      assistantNow
    );
    db.prepare('UPDATE conversations SET updated_at = ? WHERE id = ?').run(assistantNow, convId);

    send('done', {
      id: assistantMsgId,
      conversation_id: convId,
      reply: result.reply,
      tool_traces: result.toolTraces,
      preview_card: result.previewCard,
      order_card: result.orderCard,
      cart: viewCart(user),
      usage: result.usage,
      latency_ms: result.latencyMs,
      provider: result.provider,
      model: result.model,
    });
  } catch (err) {
    send('error', {
      message: err instanceof Error ? err.message : 'Agent error occurred.',
    });
  } finally {
    res.end();
  }
});
