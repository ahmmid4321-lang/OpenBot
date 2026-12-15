// The ticket queue sits behind this interface. The file adapter below reads
// tickets from ./tickets/*.json and writes decisions to ./triage-output/.
// Swap in a real helpdesk (Zendesk, Help Scout, Intercom, ...) by implementing
// the same three methods. Nothing else in the project depends on the backend.

import { mkdirSync, readFileSync, readdirSync, writeFileSync, existsSync } from "node:fs";
import { join, resolve } from "node:path";

export type Ticket = {
  id: string;
  subject: string;
  body: string;
  created_at: string;
  customer_tier?: string;
};

export type Triage = {
  ticket_id: string;
  priority: "urgent" | "high" | "normal" | "low";
  category: string;
  route_to: string;
  summary: string;
  reason: string;
};

export interface TicketSource {
  listOpen(limit: number): Promise<Array<Pick<Ticket, "id" | "subject" | "created_at">>>;
  get(id: string): Promise<Ticket | null>;
  recordTriage(triage: Triage): Promise<void>;
  writeReport(runId: string): string;
}

export class FileTicketSource implements TicketSource {
  private tickets = new Map<string, Ticket>();
  private triaged = new Map<string, Triage>();

  constructor(
    private readonly ticketDir: string,
    private readonly outputDir: string,
  ) {
    for (const file of readdirSync(ticketDir).filter((f) => f.endsWith(".json"))) {
      const parsed = JSON.parse(readFileSync(join(ticketDir, file), "utf8")) as Ticket[];
      for (const t of parsed) this.tickets.set(t.id, t);
    }
  }

  async listOpen(limit: number) {
    return [...this.tickets.values()]
      .filter((t) => !this.triaged.has(t.id))
      .slice(0, limit)
      .map(({ id, subject, created_at }) => ({ id, subject, created_at }));
  }

  async get(id: string) {
    return this.tickets.get(id) ?? null;
  }

  async recordTriage(triage: Triage) {
    if (!this.tickets.has(triage.ticket_id)) throw new Error(`unknown ticket ${triage.ticket_id}`);
    this.triaged.set(triage.ticket_id, triage);
  }

  // Writes one JSON file per night, so a human can review what the agent did.
  writeReport(runId: string) {
    mkdirSync(this.outputDir, { recursive: true });
    const path = resolve(this.outputDir, `${new Date().toISOString().slice(0, 10)}-${runId}.json`);
    writeFileSync(path, JSON.stringify([...this.triaged.values()], null, 2));
    return path;
  }
}

export function defaultTicketSource(root: string): FileTicketSource {
  const ticketDir = join(root, "tickets");
  if (!existsSync(ticketDir)) throw new Error(`no ticket folder at ${ticketDir}`);
  return new FileTicketSource(ticketDir, join(root, "triage-output"));
}
