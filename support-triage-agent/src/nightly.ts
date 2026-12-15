// One nightly run: start a session on the stored agent, answer its custom tool
// calls from the ticket queue, and write a report. Schedule it with cron or CI,
// e.g. `0 2 * * *` with `npm run nightly`.

import Anthropic from "@anthropic-ai/sdk";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { readState } from "./setup.js";
import { defaultTicketSource, type Triage, type TicketSource } from "./tickets.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

const KICKOFF = `Triage the open support queue now. Start with list_open_tickets, then read each ticket with get_ticket and record its decision with set_triage. Finish with the summary described in your instructions.`;

const PRIORITIES = new Set(["urgent", "high", "normal", "low"]);

// The agent's inputs come from the model, so check the shape before using them.
function asTriage(input: unknown): Triage | string {
  if (!input || typeof input !== "object") return "input must be an object";
  const o = input as Record<string, unknown>;
  for (const key of ["ticket_id", "category", "route_to", "summary", "reason"]) {
    if (typeof o[key] !== "string" || o[key] === "") return `${key} must be a non-empty string`;
  }
  if (typeof o.priority !== "string" || !PRIORITIES.has(o.priority)) return "priority is not valid";
  return o as unknown as Triage;
}

export async function answerTool(
  name: string,
  input: unknown,
  tickets: TicketSource,
): Promise<{ text: string; isError: boolean }> {
  try {
    switch (name) {
      case "list_open_tickets": {
        const limit = Math.min(Math.max(Number((input as { limit?: number })?.limit ?? 50), 1), 100);
        return { text: JSON.stringify(await tickets.listOpen(limit)), isError: false };
      }
      case "get_ticket": {
        const id = (input as { ticket_id?: unknown })?.ticket_id;
        if (typeof id !== "string") return { text: "ticket_id is required", isError: true };
        const ticket = await tickets.get(id);
        return ticket
          ? { text: JSON.stringify(ticket), isError: false }
          : { text: `no ticket ${id}`, isError: true };
      }
      case "set_triage": {
        const checked = asTriage(input);
        if (typeof checked === "string") return { text: checked, isError: true };
        await tickets.recordTriage(checked);
        return { text: "recorded", isError: false };
      }
      default:
        return { text: `unknown tool ${name}`, isError: true };
    }
  } catch (err) {
    return { text: `tool failed: ${(err as Error).message}`, isError: true };
  }
}

async function main() {
  const state = readState();
  if (!state) throw new Error("no .state/ids.json - run `npm run setup` first");

  const client = new Anthropic();
  const tickets = defaultTicketSource(root);

  const session = await client.beta.sessions.create({
    agent: { type: "agent", id: state.agent_id, version: state.agent_version },
    environment_id: state.environment_id,
    async_tools: { type: "enabled" },
    title: `Nightly triage ${new Date().toISOString().slice(0, 10)}`,
  });
  console.log(`session ${session.id}`);

  // Open the stream before sending the kickoff, so no early event is lost.
  const stream = await client.beta.sessions.events.stream(session.id);
  await client.beta.sessions.events.send(session.id, {
    events: [{ type: "user.message", content: [{ type: "text", text: KICKOFF }] }],
  });

  let summary = "";
  for await (const event of stream) {
    if (event.type === "agent.message") {
      for (const block of event.content) if (block.type === "text") summary += block.text;
    } else if (event.type === "agent.custom_tool_use") {
      const result = await answerTool(event.name, event.input, tickets);
      await client.beta.sessions.events.send(session.id, {
        events: [
          {
            type: "user.custom_tool_result",
            custom_tool_use_id: event.id,
            content: [{ type: "text", text: result.text || "(no output)" }],
            is_error: result.isError,
          },
        ],
      });
    } else if (event.type === "session.status_idle" && event.stop_reason.type !== "requires_action") {
      break;
    } else if (event.type === "session.status_terminated") {
      throw new Error(`session ${session.id} terminated before it finished`);
    }
  }

  console.log(summary.trim() || "(no summary from agent)");
  console.log(`report: ${tickets.writeReport(session.id)}`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
