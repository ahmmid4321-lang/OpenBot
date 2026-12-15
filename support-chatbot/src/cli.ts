import readline from "node:readline/promises";
import { stdin, stdout } from "node:process";
import { answer, type ChatTurn } from "./chat.ts";
import { loadIndex, makeClient } from "./app.ts";

const dir = process.env.HELP_CENTER_DIR ?? "help-center";
const index = await loadIndex(dir);
const client = makeClient();
const rl = readline.createInterface({ input: stdin, output: stdout });
const history: ChatTurn[] = [];

console.log(`Support chat (${index.passages.length} passages loaded). Type a question, or Ctrl+C to quit.`);
for (;;) {
  const question = (await rl.question("\nYou: ")).trim();
  if (!question) continue;
  history.push({ role: "user", content: question });
  stdout.write("Assistant: ");
  const result = await answer({ client, index, history, onText: (t) => stdout.write(t) });
  stdout.write("\n");
  history.push({ role: "assistant", content: result.text });
}
