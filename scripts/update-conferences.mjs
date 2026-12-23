// Builds public/data/conferences.json from two community-maintained, MIT-licensed lists
// and this repository's own data/extra-conferences.yml. Run with: npm run conferences
import { execFileSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { parse } from "yaml";

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

/** ccf-deadlines categories mapped to departments. */
const CCF_DEPARTMENTS = {
  AI: ["cse", "aiml", "ds"], CG: ["cse", "aiml", "ece"], CT: ["cse", "maths"], DB: ["cse", "ds", "it", "aiml"], DS: ["cse", "ece"],
  HI: ["cse", "it"], MX: ["cse", "it", "ds"], NW: ["cse", "ece", "it", "cyber"], SC: ["cse", "cyber", "it"], SE: ["cse", "it"],
};
/** Conferences whose subject is wider than their ccf-deadlines category. */
const ALSO = { ICRA: ["mech", "ece"], IROS: ["mech", "ece"], RSS: ["mech"], ISMB: ["biotech"], RECOMB: ["biotech"], BIBM: ["biotech", "medicine"], MICCAI: ["biotech", "medicine"], CHASE: ["biotech", "medicine"], APBC: ["biotech"], ISBRA: ["biotech"], ISCAS: ["eee"], SMC: ["eee"], HICSS: ["mba"], ICAIF: ["mba"] };

const iso = (y, m, d) => `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;

/** "June 28 - July 1, 2027" gives start and end dates. Returns nulls when the text is not understood. */
export function parseDateRange(text, year) {
  const clean = String(text ?? "").replace(/\([^)]*\)/g, " ");
  const parts = [...clean.matchAll(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?|\b(\d{4})\b|\b(\d{1,2})(?:st|nd|rd|th)?\b/gi)];
  let month = null;
  const days = [];
  const loose = [];
  for (const [, m, , d] of parts) {
    if (m) {
      month = MONTHS.indexOf(m.toLowerCase()) + 1;
      while (loose.length) days.push([month, loose.shift()]); // "25-27 August"
    } else if (d) month ? days.push([month, Number(d)]) : loose.push(Number(d));
  }
  const valid = days.filter(([, d]) => d >= 1 && d <= 31);
  if (!valid.length) return { start: null, end: null };
  if (valid.every(([m]) => m === valid[0][0])) valid.sort((a, b) => a[1] - b[1]);
  const years = parts.filter((p) => p[2]).map((p) => Number(p[2]));
  const endYear = years.at(-1) ?? year;
  const [first, last] = [valid[0], valid.at(-1)];
  return { start: iso(first[0] > last[0] ? endYear - 1 : endYear, ...first), end: iso(endYear, ...last) };
}

const day = (value) => /^\d{4}-\d{2}-\d{2}/.exec(value instanceof Date ? value.toISOString() : String(value ?? ""))?.[0] ?? null;

export function fromCcf(series) {
  return (series.confs ?? []).map((c) => ({
    id: `ccf-${c.id}`,
    short: `${series.title} ${c.year}`,
    name: series.description,
    link: c.link,
    ...parseDateRange(c.date, c.year),
    dateText: String(c.date ?? ""),
    place: String(c.place ?? ""),
    departments: [...new Set([...(CCF_DEPARTMENTS[series.sub] ?? ["cse"]), ...(ALSO[series.title] ?? [])])],
    rank: [series.rank?.ccf && series.rank.ccf !== "N" && `CCF ${series.rank.ccf}`, series.rank?.core && series.rank.core !== "N" && `CORE ${series.rank.core}`].filter(Boolean).join(", ") || undefined,
    deadlines: (c.timeline ?? []).flatMap((t) => {
      const suffix = t.comment ? ` (${t.comment})` : "";
      return [{ label: `Abstract${suffix}`, date: day(t.abstract_deadline) }, { label: `Paper${suffix}`, date: day(t.deadline) }].filter((d) => d.date);
    }),
    source: "ccf-deadlines",
    sourceUrl: "https://github.com/ccfddl/ccf-deadlines",
  }));
}

export function fromPower(series) {
  return (series.editions ?? []).filter((e) => !e.cancelled).map((e) => ({
    id: `power-${e.id}`,
    short: `${series.name} ${e.year}`,
    name: series.full_name,
    link: e.link ?? series.link,
    start: day(e.start),
    end: day(e.end),
    dateText: String(e.date ?? ""),
    place: [e.city, e.country].filter(Boolean).join(", "),
    departments: ["eee"],
    deadlines: (e.deadlines ?? []).filter((d) => ["abstract", "paper"].includes(d.type) && day(d.date)).map((d) => ({ label: d.label, date: day(d.date) })),
    source: "Power System Deadlines",
    sourceUrl: "https://github.com/langestefan/powersystem-deadlines",
  }));
}

const fromExtra = (c) => ({
  id: `extra-${c.short}`.toLowerCase().replace(/\W+/g, "-"),
  dateText: "",
  ...c,
  start: day(c.start),
  end: day(c.end),
  deadlines: (c.deadlines ?? []).map((d) => ({ label: d.label, date: day(d.date) })),
  source: `Checked by hand on ${day(c.checked)}`,
  sourceUrl: c.link,
  checked: undefined,
});

/** Drops finished events. Merges a conference that two lists carry under the same short name. */
export function combine(all, today) {
  const upcoming = all.filter((c) => (c.end ?? c.start ?? `${/\d{4}/.exec(c.short)?.[0]}-12-31`) >= today && !/cancel/i.test(c.place));
  const byName = new Map();
  for (const c of upcoming) {
    const key = c.short.toLowerCase().replace(/[^a-z0-9]/g, "");
    const existing = byName.get(key);
    if (existing && existing.start === c.start) existing.departments = [...new Set([...existing.departments, ...c.departments])];
    else byName.set(existing ? c.id : key, c);
  }
  return [...byName.values()].sort((a, b) => (a.start ?? "9999").localeCompare(b.start ?? "9999") || a.short.localeCompare(b.short));
}

function readRepo(url, folder, dir) {
  const target = join(dir, url.split("/").at(-1));
  execFileSync("git", ["clone", "--quiet", "--depth", "1", url, target], { stdio: "inherit" });
  const walk = (p) => readdirSync(p, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(p, e.name)) : [join(p, e.name)]));
  return walk(join(target, folder)).filter((f) => f.endsWith(".yml") && !/[\\/](_|types\.yml)/.test(f)).flatMap((f) => {
    try {
      return [parse(readFileSync(f, "utf8"))].flat();
    } catch (e) {
      console.warn(`Skipped ${f}: ${e.message}`);
      return [];
    }
  });
}

function main() {
  const dir = mkdtempSync(join(tmpdir(), "conferences-"));
  try {
    const ccf = readRepo("https://github.com/ccfddl/ccf-deadlines", "conference", dir).flatMap(fromCcf);
    const power = readRepo("https://github.com/langestefan/powersystem-deadlines", "conferences", dir).flatMap(fromPower);
    const extra = parse(readFileSync("data/extra-conferences.yml", "utf8")).map(fromExtra);
    const today = new Date().toISOString().slice(0, 10);
    const conferences = combine([...extra, ...ccf, ...power], today);
    // Keep the last good file rather than publish an empty or broken one.
    if (conferences.length < 50) throw new Error(`Only ${conferences.length} upcoming conferences found, so a source has probably changed format.`);
    writeFileSync("public/data/conferences.json", JSON.stringify({ updated: today, conferences }, null, 1) + "\n");
    console.log(`Wrote ${conferences.length} upcoming conferences.`);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
