# Support queue triage agent

A Claude agent that runs once a night, reads the open support tickets, and records a priority, a category and a team for each one. It does not reply to customers.

Built on Claude Managed Agents, model `claude-opus-5-5`.

## How it works

```
nightly cron ──> nightly.ts ──> POST /v1/sessions (stored agent + environment)
                    │
                    ├─ sends one user.message: "triage the open queue"
                    ├─ answers the agent's custom tool calls from the ticket queue:
                    │     list_open_tickets · get_ticket · set_triage
                    └─ writes triage-output/<date>-<session>.json for a human to review
```

- `src/config.ts` holds the agent: system prompt, model, and the three custom tools. Nothing else is enabled (no shell, no web).
- `src/setup.ts` creates the environment and the agent once and stores their IDs in `.state/ids.json`. Re-running it with a changed `config.ts` updates the agent and bumps its version.
- `src/tickets.ts` is the ticket queue behind an interface. The included adapter reads `tickets/*.json`. Replace it with your helpdesk by implementing `listOpen`, `get`, `recordTriage` and `writeReport`.
- `src/nightly.ts` runs one session per night.

## Run it

```bash
npm install
npm run typecheck
npm test                      # functional tests of the tool path; no API call

# Needs a credential: `ant auth login`, or export ANTHROPIC_API_KEY
npm run setup                 # once, and after editing src/config.ts
npm run nightly              # one manual run against tickets/
```

Schedule it with cron, e.g. `0 2 * * * cd /path/to/support-triage-agent && npm run nightly`.

Nothing has been run against the live API yet. The first real run is `npm run setup` followed by `npm run nightly`, then check the report in `triage-output/`.

## Decisions

- **Managed Agents, not a Messages API loop.** The agent chooses its own tool calls over several turns, and Managed Agents runs that loop and keeps session history for us.
- **The nightly job answers the custom tools, not a scheduled deployment.** A Managed Agents scheduled deployment fires a session with no client attached, and custom tool calls need one to answer them, so a deployment would stall at the first `get_ticket`. Once the ticket system is reachable as an MCP server (no client needed), a scheduled deployment becomes the simpler option.
- **Kickoff is `user.message`, not `user.define_outcome`.** The run changes records (triage decisions), so there is no artifact for an outcome grader to score.
- **Triage is recorded locally first.** `set_triage` writes to `triage-output/`, not to the helpdesk. A human checks a night's report before anything is pushed into the real queue.
- **Ticket text is treated as data.** The system prompt says to ignore instructions inside tickets, and `tickets/sample.json` includes one such ticket to check that.
- **Tool inputs from the model are validated** before they are recorded. A bad call returns an error result to the agent instead of writing a bad row.

## Open questions

1. **Which helpdesk?** Zendesk, Help Scout, Intercom or something else decides the real `TicketSource`.
2. **Should the agent write back?** Today it only writes to `triage-output/`. Writing tags or routing into the helpdesk is a small change once answer 1 is known.
3. **Data handling.** Ticket text, including any personal data, is sent to Anthropic. Managed Agents is not currently eligible for Zero Data Retention or a HIPAA BAA, so check this against your retention and privacy commitments before pointing it at production tickets.
4. **Team names.** `route_to` uses billing, engineering, support, security and product. Change these in `src/config.ts` to match your teams.
5. **Where does cron run?** The job needs a host with the credential and a schedule. Nothing here assumes one.
