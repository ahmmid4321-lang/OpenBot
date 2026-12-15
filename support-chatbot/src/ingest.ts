import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadArticles, splitPassages } from "./articles.ts";

/**
 * Reads the help center and reports what the chatbot will be able to answer from.
 * Run with: npm run ingest [folder]
 */
export async function main(dir: string): Promise<void> {
  const articles = await loadArticles(dir);
  if (articles.length === 0) {
    console.error(`No .md articles found under ${dir}. Add your help-center export there.`);
    process.exitCode = 1;
    return;
  }
  const passages = articles.flatMap(splitPassages);
  console.log(`Read ${articles.length} articles, ${passages.length} passages from ${dir}`);
  for (const article of articles) {
    const count = passages.filter((p) => p.articleId === article.id).length;
    console.log(`  ${article.id}  (${count} passages)  "${article.title}"`);
  }
}

const isEntry = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isEntry) {
  const dir = path.resolve(process.argv[2] ?? "help-center");
  await main(dir);
}
