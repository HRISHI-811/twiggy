import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import cors from 'cors';
import { config, getLlmConfig } from './config.js';
import { getDb } from './db.js';
import { handleMcpHttpRequest } from './mcp.js';
import { authRouter } from './routes/authRoutes.js';
import { commerceRouter } from './routes/commerceRoutes.js';
import { chatRouter } from './routes/chatRoutes.js';
import { startOrderSimulator, stopOrderSimulator } from './simulator.js';

export function createApp() {
  // Initialize SQLite & seed dataset idempotently
  const db = getDb();

  const app = express();
  app.use(cors());
  app.use(express.json({ limit: '1mb' }));

  // Health endpoint
  app.get('/api/health', (_req, res) => {
    const rCount = (db.prepare('SELECT COUNT(*) as c FROM restaurants').get() as { c: number }).c;
    const dCount = (db.prepare('SELECT COUNT(*) as c FROM dishes').get() as { c: number }).c;
    const llm = getLlmConfig();
    res.json({
      status: 'ok',
      service: 'twiggy-genie',
      restaurants: rCount,
      dishes: dCount,
      mcp_endpoint: '/mcp',
      llm_configured: Boolean(llm),
      llm_provider: llm?.provider ?? null,
      llm_model: llm?.model ?? null,
      timestamp: new Date().toISOString(),
    });
  });

  // Streamable HTTP MCP Server endpoint (authenticated per user via Bearer token)
  app.all('/mcp', (req, res) => {
    handleMcpHttpRequest(req, res).catch((err) => {
      if (!res.headersSent) {
        res.status(500).json({ error: err instanceof Error ? err.message : 'MCP error' });
      }
    });
  });

  // REST API routes
  app.use('/api', authRouter);
  app.use('/api', commerceRouter);
  app.use('/api', chatRouter);

  // Serve built React frontend in production
  if (fs.existsSync(config.clientDistDir)) {
    app.use(express.static(config.clientDistDir));
    app.get(/^(?!\/api\/|\/mcp$).*/, (_req, res) => {
      res.sendFile(path.join(config.clientDistDir, 'index.html'));
    });
  }

  return app;
}

const isDirectRun =
  process.argv[1] &&
  (process.argv[1].endsWith('src/server/index.ts') ||
    process.argv[1].endsWith('src\\server\\index.ts') ||
    process.argv[1].endsWith('dist/server/index.js') ||
    process.argv[1].endsWith('dist\\server\\index.js'));

if (isDirectRun) {
  const app = createApp();
  startOrderSimulator();

  const server = app.listen(config.port, '0.0.0.0', () => {
    const llm = getLlmConfig();
    console.log(`Twiggy Genie listening on http://localhost:${config.port}`);
    console.log(`  MCP endpoint: http://localhost:${config.port}/mcp`);
    console.log(`  Eval token:   POST http://localhost:${config.port}/api/eval/token`);
    console.log(`  LLM status:   ${llm ? `${llm.provider} (${llm.model})` : 'NOT SET (add GEMINI_API_KEY / GROQ_API_KEY / OPENAI_API_KEY)'}`);
  });

  const shutdown = () => {
    stopOrderSimulator();
    server.close(() => process.exit(0));
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}
