import type { Reference } from "./types";

export interface Flag {
  kind: "number" | "overlap" | "gap" | "citation";
  /** Exact text to mark on the page. */
  text: string;
  message: string;
}

export interface CheckResult { flags: Flag[]; overlapPercent: number | null; wordCount: number }

const NUMBER = /(?<![\w.])[-−]?\d+(?:,\d{3})*(?:\.\d+)?(?:e[-+]?\d+)?/gi;
const parse = (s: string) => Number(s.replace(/,/g, "").replace("−", "-"));
const decimals = (s: string) => /\.(\d+)/.exec(s)?.[1].length ?? 0;

/** Article text with the parts that never hold claims removed. */
function prose(article: string): string {
  return article
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[(?:R\d+(?:\s*,\s*)?)+\]/g, " ")
    .replace(/\[AUTHOR:[^\]]*\]/g, " ")
    .replace(/^#{1,6}\s.*$/gm, " ")
    .replace(/\b(?:Table|Fig(?:ure)?s?\.?|Eq(?:uation)?\.?|Section|Step|Algorithm|Phase)\s*\(?\d+(?:\.\d+)*\)?/gi, " ")
    .replace(/^\s*\d+\.\s/gm, " ");
}

/** Numbers in the article that appear in none of the source texts, allowing for rounding and percent/fraction form. */
export function untracedNumbers(article: string, sources: string[]): string[] {
  const known = sources.flatMap((s) => [...s.matchAll(NUMBER)].map((m) => Math.abs(parse(m[0])))).filter(Number.isFinite);
  const seen = new Set<string>();
  for (const [token] of prose(article).matchAll(NUMBER)) {
    const value = Math.abs(parse(token));
    const places = decimals(token);
    const isInteger = places === 0;
    if (isInteger && value <= 10) continue; // counts such as "three of 5 folds"
    if (isInteger && value >= 1950 && value <= 2035 && !token.includes(",")) continue; // years
    const tolerance = 0.5 * 10 ** -places + 1e-9;
    const traced = known.some((k) => [k, k * 100, k / 100].some((v) => (isInteger && value >= 100 ? v === value || Math.round(v) === value : Math.abs(v - value) <= tolerance)));
    if (!traced) seen.add(token);
  }
  return [...seen];
}

const words = (s: string) => s.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];

/** Runs of `size` or more words that the article shares with the base paper. */
export function sharedPassages(article: string, base: string, size = 8): { passages: string[]; percent: number } {
  const source = words(base);
  const grams = new Set<string>();
  for (let i = 0; i + size <= source.length; i++) grams.add(source.slice(i, i + size).join(" "));
  const text = article.split(/^#{1,3}\s*references\s*$/im)[0];
  const tokens = [...text.matchAll(/[\p{L}\p{N}]+/gu)];
  const hit = new Array<boolean>(tokens.length).fill(false);
  for (let i = 0; i + size <= tokens.length; i++) {
    if (grams.has(tokens.slice(i, i + size).map((t) => t[0].toLowerCase()).join(" "))) hit.fill(true, i, i + size);
  }
  const passages: string[] = [];
  for (let i = 0; i < tokens.length; i++) {
    if (!hit[i]) continue;
    let j = i;
    while (j + 1 < tokens.length && hit[j + 1]) j++;
    passages.push(text.slice(tokens[i].index, tokens[j].index + tokens[j][0].length));
    i = j;
  }
  return { passages, percent: tokens.length ? (100 * hit.filter(Boolean).length) / tokens.length : 0 };
}

export function checkArticle(article: string, input: { sources: string[]; hasImageResults: boolean; baseText: string; references: Reference[] }): CheckResult {
  const flags: Flag[] = [];
  for (const m of article.matchAll(/\[AUTHOR:\s*([^\]]*)\]/g)) flags.push({ kind: "gap", text: m[0], message: `You need to supply: ${m[1]}` });
  const keys = new Set(input.references.filter((r) => r.include).map((r) => r.key));
  for (const key of new Set(citedKeys(article))) {
    if (!keys.has(key)) flags.push({ kind: "citation", text: key, message: `The text cites ${key}, which isn't in your reference list.` });
  }
  for (const n of untracedNumbers(article, input.sources)) {
    flags.push({
      kind: "number",
      text: n,
      message: input.hasImageResults
        ? `${n} isn't in the text of your files. It may come from one of your images, or be calculated. Check it.`
        : `${n} isn't in your files. It may be calculated from them. Check it.`,
    });
  }
  let overlapPercent: number | null = null;
  if (input.baseText.trim().length > 500) {
    const { passages, percent } = sharedPassages(article, input.baseText);
    overlapPercent = percent;
    for (const p of passages) flags.push({ kind: "overlap", text: p, message: "This wording matches the base paper. Rewrite it, or quote and cite it." });
  }
  return { flags, overlapPercent, wordCount: words(prose(article)).length };
}

export const citedKeys = (article: string): string[] =>
  [...article.matchAll(/\[((?:R\d+(?:\s*,\s*)?)+)\]/g)].flatMap((m) => m[1].split(/\s*,\s*/).filter(Boolean));
