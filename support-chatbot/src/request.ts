import type { ChatTurn } from "./chat.ts";

export const MAX_TURNS = 40;
export const MAX_TURN_CHARS = 4000;

/** Accepts only a JSON body of the shape { messages: [{ role, content }] } that starts and ends with a user turn. */
export function parseChatBody(raw: string): ChatTurn[] {
  const body = JSON.parse(raw) as unknown;
  const messages = (body as { messages?: unknown } | null)?.messages;
  if (!Array.isArray(messages) || messages.length === 0 || messages.length > MAX_TURNS) {
    throw new TypeError(`messages must be a list of 1-${MAX_TURNS} turns`);
  }
  return messages.map((m, i) => {
    const turn = m as Partial<ChatTurn>;
    const expected = i % 2 === 0 ? "user" : "assistant";
    if (turn.role !== expected || typeof turn.content !== "string" || turn.content.length > MAX_TURN_CHARS) {
      throw new TypeError(`turn ${i} must be a ${expected} message of at most ${MAX_TURN_CHARS} characters`);
    }
    return { role: turn.role, content: turn.content };
  });
}
