# Twiggy Genie 🧞🍛

> Order food from any AI assistant over MCP — safely, every time.

Built for **India AI Open · Round 2 · AI Engineer (Build)**.

Twiggy Genie consists of three tightly integrated pieces served from a single deployable Node.js 22 app:

1. **Twiggy Commerce API** — auth, user profiles (diet, allergens, city, address, budget), 120 seeded restaurants & 3,000 dishes across 6 Indian cities, ETA calculation (`prep_minutes + Haversine travel time`), closed-restaurant rules, carts, order confirmations, and an order-status simulator (`PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED`).
2. **Authenticated Streamable HTTP MCP Server (`/mcp`)** — official `@modelcontextprotocol/sdk` server exposing all 8 required tools (plus 3 multi-turn/history helpers) with typed Zod schemas, per-user Bearer auth, and hard guardrails enforced in code.
3. **Genie Web App** — streaming React chat with collapsible MCP tool-call traces (G1), preference memory from past orders (G2), live SSE order tracking pushed into chat (G3), live cart panel, restaurant browser, MCP Connect helper, plus **voice ordering (speech in & out)**, **Hinglish support**, and **time-of-day suggestions**.

---

## Live Demo & Repo

- **Live URL**: https://twiggy-0dq1.onrender.com
- **MCP Endpoint**: https://twiggy-0dq1.onrender.com/mcp
- **Health Check**: https://twiggy-0dq1.onrender.com/api/health
- **GitHub Repo**: https://github.com/HRISHI-811/twiggy

---

## Quick Start (Local)

Requires **Node.js ≥ 22.13** (uses built-in `node:sqlite` — zero native build dependencies!).

```bash
npm install
cp .env.example .env
# Add ANY ONE key in .env: GEMINI_API_KEY, GROQ_API_KEY, OPENROUTER_API_KEY, or OPENAI_API_KEY
npm run dev
```

- Frontend dev server: `http://localhost:5173` (proxies `/api` and `/mcp` to `:3001`)
- Backend + MCP server: `http://localhost:3001`

### Production Build & Run

```bash
npm run build
npm start
```

---

## Required Contract: Getting a Test Token & Connecting to `/mcp`

### 1. Create a fresh isolated test user & Bearer token

```bash
curl -X POST https://twiggy-0dq1.onrender.com/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'
```

Response (`201 Created`):

```json
{
  "token": "eyJhbGciOiJIUzI1NiIs...",
  "user": { "id": "u_...", "diet": "veg", "allergens": ["peanut"], "city": "Bengaluru", "default_budget": 500 }
}
```

### 2. Connect from Cursor / Claude Desktop / MCP Inspector

Add to your MCP config (or paste directly into MCP Inspector using **Streamable HTTP** transport):

```json
{
  "mcpServers": {
    "twiggy-genie": {
      "url": "https://twiggy-0dq1.onrender.com/mcp",
      "headers": {
        "Authorization": "Bearer <TOKEN_FROM_EVAL_ENDPOINT>"
      }
    }
  }
}
```

### 3. Verify with `curl`

```bash
curl -X POST https://twiggy-0dq1.onrender.com/mcp \
  -H "Content-Type: application/json" \
  -H "Accept: application/json, text/event-stream" \
  -H "Authorization: Bearer <TOKEN>" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'
```

---

## MCP Tools

| Tool | Required | Purpose |
| --- | :---: | --- |
| `search_restaurants` | Yes | Filter by city, cuisine, query, diet, price, rating, ETA, spice level & open status |
| `get_menu` | Yes | Full restaurant menu (preserving `R001`..`R120` & `D0001`..`D3000`) with per-user safety flags |
| `add_to_cart` | Yes | Adds dish; hard-blocks closed restaurants, diet violations, and allergens in code |
| `view_cart` | Yes | Cart breakdown with GST (5%), distance-based delivery fee, ETA, budget & safety audit |
| `preview_order` | Yes | Re-validates cart & issues single-use, 5-min expiring `confirmation_id` bound to cart hash |
| `place_order` | Yes | Requires valid `confirmation_id` (+ `confirm_high_value: true` when total > ₹2,000) |
| `track_order` | Yes | Live order lifecycle status & timeline (strictly user-isolated) |
| `cancel_order` | Yes | Cancels `PLACED` or `ACCEPTED` orders belonging to the authenticated user |
| `update_cart_item` | Helper | Supports multi-turn edits ("make it two", "remove item") |
| `clear_cart` | Helper | Empties the current user's cart |
| `get_order_history` | Helper | Returns past orders & top favorites for preference memory (G2) |

---

## Automated Tests

```bash
npm test
```

Runs `tests/api-and-mcp.test.ts` covering:
- Dataset seeding (120 restaurants, 3,000 dishes)
- Auth signup/login/duplicates/401 enforcement (M1)
- `/api/eval/token` and real Streamable HTTP `/mcp` client handshake (M3)
- Diet, Jain, allergen, closed-restaurant, and prompt-injection guardrails (M5)
- `confirmation_id` validity, expiry, single-use replay protection, cart-tamper hash check, high-value (> ₹2,000) double confirmation, order lifecycle transitions, cancellation rules, and cross-user isolation (M2/M3)

---

## Evals (M6)

Run the end-to-end eval harness against `twiggy_genie_v1/intents.json` (defaults to 30 intents; pass `--count 40` for all 40):

```bash
GEMINI_API_KEY=your_key npm run eval -- --count 30
```

Results are written to `evals/results.json`.

> **Honest status note:** Before publishing your repo, run `npm run eval -- --count 30` with your live LLM key and paste the exact output table from `evals/results.json` right here!

| Metric | Value |
| --- | --- |
| Provider / Model | `<fill after running npm run eval>` |
| Intents Run | `<e.g. 30>` |
| Task Success Rate | `<% from evals/results.json>` |
| Constraint Violations | `<count from evals/results.json>` |
| Avg Tool Calls | `<from evals/results.json>` |
| Avg / P95 Latency | `<ms from evals/results.json>` |
| Total Cost (USD) | `<$ from evals/results.json>` |

---

## Requirements Coverage

- **M1 Auth & Profile**: Email/password (`scrypt` + timing-safe compare), JWT Bearer auth, editable address/city/diet/allergens/budget, strict per-user isolation on carts, orders, and confirmations.
- **M2 Commerce API**: Filters (cuisine, veg/jain, price, rating, spice, ETA = `prep_minutes + travel time`), closed restaurants blocked, order simulator advancing `PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED`.
- **M3 MCP Server**: Streamable HTTP at `/mcp` with typed Zod schemas, per-user auth, expiring single-use cart-hash-bound `confirmation_id`.
- **M4 Genie Agent**: Connected through the real MCP protocol (`InMemoryTransport` ↔ `createTwiggyMcpServer`), multi-turn edits, clarifying question when ambiguous, preview-and-confirm before ordering.
- **M5 Guardrails in Code**: Hard-blocked allergens, diet/Jain checks, closed restaurants, > ₹2,000 second confirmation, prompt-injection sanitizer + address-tamper guard.
- **M6 Evals**: Reproducible `evals/run_eval.ts` script measuring success, violations, tool calls, latency, tokens, and USD cost.
- **G1 Streaming + Tool Trace**: Live token streaming with collapsible per-tool cards showing args, latency, and result preview.
- **G2 Preference Memory**: Past orders summarized into Genie's context & displayed on the Orders tab for quick "your usual" reorders.
- **G3 Live Order Tracking**: User-scoped SSE stream (`/api/events/orders`) updates order tracker cards inside chat and Orders in real time.
- **Bonus**: Voice ordering (Web Speech API mic + TTS read-aloud), Hinglish support, time-of-day IST meal suggestions.

---

## Deployment (No Docker Needed)

See [render.yaml](render.yaml) for one-click native **Node.js 22** deployment on Render (or Railway/any Node host):

- **Build Command**: `npm install && npm run build`
- **Start Command**: `npm start`
- **Node Version**: `22.18.0` (uses built-in `node:sqlite`)
- **Env Vars**: `JWT_SECRET` + any one of `GEMINI_API_KEY`, `GROQ_API_KEY`, `OPENROUTER_API_KEY`, or `OPENAI_API_KEY`
