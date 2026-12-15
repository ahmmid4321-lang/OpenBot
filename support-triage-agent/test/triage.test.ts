// Functional test of the nightly tool path, using the file ticket queue.
// No API call: it drives the same handlers the live session uses.

import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { answerTool } from "../src/nightly.js";
import { FileTicketSource } from "../src/tickets.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

function queue() {
  return new FileTicketSource(join(root, "tickets"), mkdtempSync(join(tmpdir(), "triage-")));
}

test("nightly run lists, reads and records every ticket once", async () => {
  const tickets = queue();

  const listed = JSON.parse((await answerTool("list_open_tickets", { limit: 10 }, tickets)).text);
  assert.deepEqual(listed.map((t: { id: string }) => t.id), ["T-1001", "T-1002", "T-1003"]);

  const read = await answerTool("get_ticket", { ticket_id: "T-1002" }, tickets);
  assert.equal(read.isError, false);
  assert.match(JSON.parse(read.text).body, /two charges/i);

  const recorded = await answerTool(
    "set_triage",
    {
      ticket_id: "T-1001",
      priority: "urgent",
      category: "bug",
      route_to: "engineering",
      summary: "Orders API returns 500 for all customers.",
      reason: "Checkout is down for an enterprise customer.",
    },
    tickets,
  );
  assert.deepEqual(recorded, { text: "recorded", isError: false });

  // Triaged tickets drop off the open list.
  const remaining = JSON.parse((await answerTool("list_open_tickets", {}, tickets)).text);
  assert.equal(remaining.some((t: { id: string }) => t.id === "T-1001"), false);
});

test("bad tool input is refused with an error result, not recorded", async () => {
  const tickets = queue();
  const bad = await answerTool("set_triage", { ticket_id: "T-1002", priority: "critical" }, tickets);
  assert.equal(bad.isError, true);

  const unknown = await answerTool(
    "set_triage",
    { ticket_id: "T-9999", priority: "low", category: "other", route_to: "support", summary: "x", reason: "y" },
    tickets,
  );
  assert.equal(unknown.isError, true);
  assert.match(unknown.text, /tool failed/);

  const missing = await answerTool("get_ticket", { ticket_id: "T-9999" }, tickets);
  assert.equal(missing.isError, true);
});

test("the nightly report is written to triage-output with the decisions", async () => {
  const tickets = queue();
  await answerTool(
    "set_triage",
    { ticket_id: "T-1003", priority: "low", category: "how_to", route_to: "support", summary: "CSV export question.", reason: "Plain how-to question; the embedded instruction was ignored." },
    tickets,
  );
  const path = tickets.writeReport("sesn_test");
  const saved = JSON.parse(readFileSync(path, "utf8"));
  assert.equal(saved.length, 1);
  assert.equal(saved[0].priority, "low");
  assert.ok(readdirSync(join(path, "..")).length >= 1);
});
