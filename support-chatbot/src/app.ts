import Anthropic from "@anthropic-ai/sdk";
import path from "node:path";
import { loadArticles, splitPassages } from "./articles.ts";
import { buildIndex, type SearchIndex } from "./search.ts";

/** Loads the help center into a search index. Call once at startup. */
export async function loadIndex(dir: string): Promise<SearchIndex> {
  const articles = await loadArticles(path.resolve(dir));
  return buildIndex(articles.flatMap(splitPassages));
}

export function makeClient(): Anthropic {
  return new Anthropic();
}
