// Run once (and again after editing config.ts). Creates the environment and the
// agent, and stores their IDs in .state/ids.json. Nightly runs read that file.
//
//   ANTHROPIC_API_KEY=... npm run setup    (or sign in with `ant auth login`)

import Anthropic from "@anthropic-ai/sdk";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { AGENT_NAME, ENVIRONMENT_NAME, MODEL, SYSTEM_PROMPT, TOOLS } from "./config.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const statePath = join(root, ".state", "ids.json");

export type State = { environment_id: string; agent_id: string; agent_version: number };

export function readState(): State | null {
  return existsSync(statePath) ? (JSON.parse(readFileSync(statePath, "utf8")) as State) : null;
}

async function main() {
  const client = new Anthropic();
  const previous = readState();

  // Environment: no outbound network. The agent only uses the custom tools below.
  const environment = previous
    ? { id: previous.environment_id }
    : await client.beta.environments.create({
        name: ENVIRONMENT_NAME,
        config: {
          type: "cloud",
          networking: { type: "limited", allow_package_managers: false, allow_mcp_servers: false },
        },
      });

  // Agent: created once. Re-running setup with a changed config updates it, which
  // bumps the version. Sessions pin the version they start with.
  const agent = previous
    ? await client.beta.agents.update(previous.agent_id, {
        version: previous.agent_version,
        name: AGENT_NAME,
        model: MODEL,
        system: SYSTEM_PROMPT,
        tools: TOOLS,
      })
    : await client.beta.agents.create({
        name: AGENT_NAME,
        model: MODEL,
        system: SYSTEM_PROMPT,
        tools: TOOLS,
      });

  const state: State = { environment_id: environment.id, agent_id: agent.id, agent_version: agent.version };
  mkdirSync(dirname(statePath), { recursive: true });
  writeFileSync(statePath, JSON.stringify(state, null, 2) + "\n");
  console.log(`agent ${agent.id} v${agent.version}, environment ${environment.id}`);
  console.log(`saved to ${statePath}`);
}

// Only run when executed directly, not when imported.
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
