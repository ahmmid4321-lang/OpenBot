import Anthropic from "@anthropic-ai/sdk";
import { type Passage } from "./articles.ts";
import { search, type SearchIndex } from "./search.ts";
import { SYSTEM_PROMPT, buildUserTurn } from "./prompt.ts";

export const DEFAULT_MODEL = "claude-opus-5-5";

export interface ChatTurn {
  role: "user" | "assistant";
  content: string;
}

export interface AnswerOptions {
  client: Anthropic;
  index: SearchIndex;
  /** Conversation so far, ending with the customer's latest question. */
  history: ChatTurn[];
  model?: string;
  passageCount?: number;
  /** Called with each text fragment as it streams. */
  onText?: (text: string) => void;
}

export interface AnswerResult {
  text: string;
  passages: Passage[];
  stopReason: string | null;
}

/**
 * Answers the latest customer question. Retrieves passages for that question only, places them
 * in the final user turn, and streams Claude's reply. Earlier turns keep their original text.
 */
export async function answer(options: AnswerOptions): Promise<AnswerResult> {
  const { client, index, history, onText } = options;
  const last = history.at(-1);
  if (!last || last.role !== "user" || last.content.trim() === "") {
    throw new TypeError("history must end with a non-empty user message");
  }

  const passages = search(index, last.content, options.passageCount ?? 4);
  const messages: Anthropic.MessageParam[] = [
    ...history.slice(0, -1).map((turn) => ({ role: turn.role, content: turn.content })),
    { role: "user", content: buildUserTurn(last.content, passages) },
  ];

  const stream = client.messages.stream({
    model: options.model ?? process.env.SUPPORT_MODEL ?? DEFAULT_MODEL,
    max_tokens: 4096,
    thinking: { type: "adaptive" },
    output_config: { effort: "medium" },
    system: SYSTEM_PROMPT,
    messages,
  });
  if (onText) stream.on("text", onText);

  const message = await stream.finalMessage();
  const text = message.content
    .flatMap((block) => (block.type === "text" ? [block.text] : []))
    .join("");

  return { text, passages, stopReason: message.stop_reason };
}

