import http from "node:http";
import { answer, type ChatTurn } from "./chat.ts";
import { loadIndex, makeClient } from "./app.ts";
import { parseChatBody } from "./request.ts";

const dir = process.env.HELP_CENTER_DIR ?? "help-center";
const port = Number(process.env.PORT ?? 8787);
const MAX_BODY_BYTES = 64 * 1024;

const index = await loadIndex(dir);
const client = makeClient();

async function readBody(req: http.IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    if (size > MAX_BODY_BYTES) throw new RangeError("request body too large");
    chunks.push(chunk as Buffer);
  }
  return Buffer.concat(chunks).toString("utf8");
}

const server = http.createServer(async (req, res) => {
  if (req.method === "GET" && req.url === "/health") {
    res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ ok: true }));
    return;
  }
  if (req.method !== "POST" || req.url !== "/chat") {
    res.writeHead(404).end();
    return;
  }

  let history: ChatTurn[];
  try {
    history = parseChatBody(await readBody(req));
  } catch (error) {
    const status = error instanceof RangeError ? 413 : 400;
    res.writeHead(status, { "content-type": "application/json" })
      .end(JSON.stringify({ error: error instanceof Error ? error.message : "invalid request" }));
    return;
  }

  res.writeHead(200, { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" });
  try {
    await answer({ client, index, history, onText: (t) => res.write(t) });
    res.end();
  } catch (error) {
    // The status line is already sent, so report the failure in the body and log it server-side.
    console.error("chat failed:", error);
    res.end("\n\n[Sorry, something went wrong. Please try again.]");
  }
});

server.listen(port, () => {
  console.log(`Support chatbot listening on http://localhost:${port} (${index.passages.length} passages)`);
});
