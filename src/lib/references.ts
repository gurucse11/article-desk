import type { Plan, Reference } from "./types";
import { citedKeys } from "./checks";

interface CrossrefItem {
  DOI: string;
  title?: string[];
  author?: { given?: string; family?: string; name?: string }[];
  issued?: { "date-parts"?: (number | null)[][] };
  "container-title"?: string[];
  volume?: string;
  issue?: string;
  page?: string;
  abstract?: string;
}

const FIELDS = "DOI,title,author,issued,container-title,volume,issue,page,abstract";
const TYPES = "type:journal-article,type:proceedings-article,type:book-chapter";

async function search(query: string, rows: number, signal?: AbortSignal): Promise<Omit<Reference, "key" | "include">[]> {
  const params = new URLSearchParams({ "query.bibliographic": query, rows: String(rows), filter: TYPES, select: FIELDS });
  const res = await fetch(`https://api.crossref.org/works?${params}`, { signal });
  if (!res.ok) throw new Error(`Crossref answered with status ${res.status}.`);
  const items: CrossrefItem[] = (await res.json()).message.items;
  return items.filter((i) => i.title?.[0] && i.author?.length).map(fromCrossref);
}

const plain = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/\s+/g, " ").trim();

function fromCrossref(i: CrossrefItem): Omit<Reference, "key" | "include"> {
  return {
    title: plain(i.title![0]),
    authors: i.author!.map((a) => a.name ?? [a.given, a.family].filter(Boolean).join(" ")),
    year: String(i.issued?.["date-parts"]?.[0]?.[0] ?? ""),
    venue: plain(i["container-title"]?.[0] ?? ""),
    volume: i.volume,
    issue: i.issue,
    pages: i.page,
    doi: i.DOI,
    abstract: i.abstract ? plain(i.abstract).slice(0, 1500) : undefined,
  };
}

const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/** Real, DOI-registered papers for the reference list. The base paper always comes first. */
export async function findReferences(plan: Plan, signal?: AbortSignal): Promise<{ references: Reference[]; failed: boolean }> {
  const { base_paper: base } = plan;
  const lookups = await Promise.allSettled([search(base.title, 3, signal), ...plan.search_queries.slice(0, 6).map((q) => search(q, 5, signal))]);
  signal?.throwIfAborted();
  const [baseHits, ...related] = lookups.map((l) => (l.status === "fulfilled" ? l.value : []));
  const match = baseHits.find((h) => norm(h.title) === norm(base.title));
  const basePaper: Omit<Reference, "key" | "include"> = match ?? { title: base.title, authors: base.authors, year: base.year, venue: base.venue, doi: base.doi || undefined };
  const seen = new Set([norm(basePaper.title)]);
  const unique = related.flat().filter((r) => {
    const t = norm(r.title);
    return seen.has(t) ? false : (seen.add(t), true);
  });
  const references = [{ ...basePaper, isBasePaper: true }, ...unique].map((r, i) => ({ ...r, key: `R${i + 1}`, include: true }));
  return { references, failed: lookups.every((l) => l.status === "rejected") };
}

/** Replace [R3, R7] with [1, 2], numbered in order of first use, and return the cited references in that order. */
export function numberCitations(article: string, references: Reference[]): { text: string; cited: Reference[] } {
  const byKey = new Map(references.filter((r) => r.include).map((r) => [r.key, r]));
  const order: string[] = [];
  for (const key of citedKeys(article)) if (byKey.has(key) && !order.includes(key)) order.push(key);
  const text = article.replace(/\[((?:R\d+(?:\s*,\s*)?)+)\]/g, (_, group: string) => {
    const parts = group.split(/\s*,\s*/).filter(Boolean).map((k) => (order.includes(k) ? order.indexOf(k) + 1 : k));
    return `[${parts.join(", ")}]`;
  });
  return { text, cited: order.map((k) => byKey.get(k)!) };
}

export function formatReference(r: Reference): string {
  const authors = r.authors.length > 6 ? `${r.authors[0]} et al.` : r.authors.join(", ");
  const parts = [authors, `“${r.title},”`.replace(/([?!.]),”$/, "$1”"), r.venue, r.volume && `vol. ${r.volume}`, r.issue && `no. ${r.issue}`, r.pages && `pp. ${r.pages}`, r.year];
  const body = parts.filter(Boolean).join(", ").replace(/([,?!.]”),/g, "$1");
  return `${body}.${r.doi ? ` doi: ${r.doi}` : ""}`;
}
