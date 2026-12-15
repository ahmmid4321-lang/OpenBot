import type { Passage } from "./articles.ts";

const STOPWORDS = new Set([
  "a", "an", "and", "are", "as", "at", "be", "by", "can", "do", "for", "from", "how", "i",
  "if", "in", "is", "it", "my", "of", "on", "or", "our", "so", "that", "the", "their", "this",
  "to", "was", "we", "what", "when", "where", "which", "who", "why", "will", "with", "you", "your",
]);

export function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length > 1 && !STOPWORDS.has(t));
}

export interface SearchIndex {
  passages: Passage[];
  docFreq: Map<string, number>;
  termFreqs: Map<string, number>[];
  lengths: number[];
  avgLength: number;
}

const K1 = 1.5;
const B = 0.75;

/** Builds a BM25 index over passages. Titles and headings are indexed with the text. */
export function buildIndex(passages: Passage[]): SearchIndex {
  const docFreq = new Map<string, number>();
  const termFreqs: Map<string, number>[] = [];
  const lengths: number[] = [];

  for (const passage of passages) {
    const tokens = tokenize(`${passage.articleTitle} ${passage.heading} ${passage.text}`);
    const tf = new Map<string, number>();
    for (const token of tokens) tf.set(token, (tf.get(token) ?? 0) + 1);
    for (const token of tf.keys()) docFreq.set(token, (docFreq.get(token) ?? 0) + 1);
    termFreqs.push(tf);
    lengths.push(tokens.length);
  }

  const total = lengths.reduce((sum, n) => sum + n, 0);
  return {
    passages,
    docFreq,
    termFreqs,
    lengths,
    avgLength: passages.length ? total / passages.length : 0,
  };
}

/** Returns up to `limit` passages that score above zero for the query, best first. */
export function search(index: SearchIndex, query: string, limit = 4): Passage[] {
  const queryTerms = [...new Set(tokenize(query))];
  const n = index.passages.length;
  const scored: { i: number; score: number }[] = [];

  for (let i = 0; i < n; i++) {
    const tf = index.termFreqs[i];
    let score = 0;
    for (const term of queryTerms) {
      const f = tf.get(term) ?? 0;
      if (f === 0) continue;
      const df = index.docFreq.get(term) ?? 0;
      const idf = Math.log(1 + (n - df + 0.5) / (df + 0.5));
      const norm = f + K1 * (1 - B + (B * index.lengths[i]) / (index.avgLength || 1));
      score += idf * ((f * (K1 + 1)) / norm);
    }
    if (score > 0) scored.push({ i, score });
  }

  scored.sort((a, b) => b.score - a.score || a.i - b.i);
  return scored.slice(0, limit).map((s) => index.passages[s.i]);
}
