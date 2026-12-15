# Support chatbot

A customer support chatbot that answers from your help-center articles, built on the Claude API
(TypeScript, `@anthropic-ai/sdk`, model `claude-opus-5-5`).

## How it works

1. **Load** – every `.md` file under `help-center/` is read. The first `# Heading` is the article title, and each `## Heading` becomes a passage.
2. **Retrieve** – for each customer question, a BM25 search over the passages picks the best matches (no vector database, no extra dependencies).
3. **Answer** – Claude gets the system prompt (answer only from passages, say so when the help center does not cover the question, cite article titles) and the passages placed in front of the customer's question. The reply streams back.

Earlier turns of a conversation are sent as-is, so follow-up questions work. Retrieval runs on the latest question.

## Setup

```bash
npm install
cp .env.example .env     # set ANTHROPIC_API_KEY, or run `ant auth login` instead
```

Put your help-center export in `help-center/` (Markdown, one article per file), then check what will load:

```bash
npm run ingest
```

## Run

```bash
npm run chat      # terminal chat
npm run serve     # HTTP API on PORT (default 8787)
```

HTTP API:

- `GET /health` → `{"ok": true}`
- `POST /chat` with `{"messages": [{"role": "user", "content": "..."}, ...]}` → streamed `text/plain` reply. Turns must alternate and end with a user message; at most 40 turns and 4000 characters per turn.

## Test

```bash
npm test          # retrieval, prompt and request-validation tests (no API calls)
npm run typecheck
```

The tests use `test/fixtures/help-center/`, not your real articles. There is no test that calls the live API yet.

## Layout

| File | Purpose |
|---|---|
| `src/articles.ts` | Reads Markdown articles, splits them into passages |
| `src/search.ts` | BM25 index and search |
| `src/prompt.ts` | System prompt and the per-question context block |
| `src/chat.ts` | Retrieval + streamed Claude call |
| `src/request.ts` | Validates chat requests from HTTP |
| `src/server.ts`, `src/cli.ts`, `src/ingest.ts` | Entry points |

## Notes

- Model is `claude-opus-5-5` (override with `SUPPORT_MODEL`). Adaptive thinking is on and effort is `medium`; raise it if answers are too thin.
- Only Opus 5.5 is used unless you change `SUPPORT_MODEL`.
- No conversation storage, authentication or rate limiting yet. Add them before exposing `/chat` publicly.
