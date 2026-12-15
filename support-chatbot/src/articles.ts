import { readdir, readFile } from "node:fs/promises";
import path from "node:path";

/** One help-center article, read from a Markdown file. */
export interface Article {
  /** Path relative to the help-center folder, e.g. "billing/refunds.md". Used as the citation id. */
  id: string;
  title: string;
  body: string;
}

/** A passage of an article: the text under one `##` heading (or the whole article if it has none). */
export interface Passage {
  articleId: string;
  articleTitle: string;
  heading: string;
  text: string;
}

const SKIP_FILES = new Set(["README.md"]);

/** Reads every Markdown article under `dir`, recursively. README.md files are skipped. */
export async function loadArticles(dir: string): Promise<Article[]> {
  const articles: Article[] = [];

  async function walk(current: string): Promise<void> {
    for (const entry of await readdir(current, { withFileTypes: true })) {
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) {
        await walk(full);
      } else if (entry.name.endsWith(".md") && !SKIP_FILES.has(entry.name)) {
        const raw = await readFile(full, "utf8");
        const id = path.relative(dir, full).split(path.sep).join("/");
        const { title, body } = parseArticle(raw, id);
        articles.push({ id, title, body });
      }
    }
  }

  await walk(dir);
  return articles.sort((a, b) => a.id.localeCompare(b.id));
}

/** Takes the first `# Heading` as the title; falls back to the file name. */
export function parseArticle(raw: string, id: string): { title: string; body: string } {
  const match = raw.match(/^#\s+(.+)$/m);
  const fallback = path.basename(id, ".md").replace(/[-_]+/g, " ");
  const title = match ? match[1].trim() : fallback;
  const body = match ? raw.replace(match[0], "").trim() : raw.trim();
  return { title, body };
}

/** Splits an article at `##` headings so each passage is small enough to quote precisely. */
export function splitPassages(article: Article): Passage[] {
  const sections = article.body.split(/^(?=##\s)/m).map((s) => s.trim()).filter(Boolean);
  if (sections.length === 0) return [];
  return sections.map((section) => {
    const heading = section.match(/^##\s+(.+)$/m)?.[1].trim() ?? article.title;
    const text = section.replace(/^##\s+.+$/m, "").trim();
    return { articleId: article.id, articleTitle: article.title, heading, text: text || section };
  });
}
