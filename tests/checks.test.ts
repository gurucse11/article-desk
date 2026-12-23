import { describe, expect, it } from "vitest";
import { checkArticle, sharedPassages, untracedNumbers } from "../src/lib/checks";
import { formatReference, numberCitations } from "../src/lib/references";
import { readArticle, readPlan, toConferences } from "../src/lib/prompts";
import { filterConferences, formatDates } from "../src/lib/conferences";
import { toLatex, toMarkdown } from "../src/lib/export";
import type { Conference, Reference } from "../src/lib/types";
// @ts-expect-error plain JavaScript build script
import { combine, parseDateRange } from "../scripts/update-conferences.mjs";

const ref = (key: string, title: string, extra: Partial<Reference> = {}): Reference => ({ key, title, authors: ["A. Rao"], year: "2024", venue: "Journal", include: true, ...extra });

describe("numbers", () => {
  it("accepts values from the files, rounded or as percentages", () => {
    expect(untracedNumbers("Accuracy was 94.27%, or 94.3%, against 0.9427. Loss was −0.12.", ["0.9427\t-0.118"])).toEqual([]);
  });
  it("reports a value found in no file", () => {
    expect(untracedNumbers("Accuracy rose to 97.1% on 1,250 images.", ["accuracy 94.27"])).toEqual(["97.1", "1,250"]);
  });
  it("ignores citations, captions, years, headings and small counts", () => {
    expect(untracedNumbers("## 12 Results\nIn 2023, Table 14 and Fig. 11 used 5 folds [R12, R13]. [AUTHOR: size of set 99]", [""])).toEqual([]);
  });
});

describe("shared wording", () => {
  it("finds a long run across punctuation and ignores the rest", () => {
    const base = "We propose a lightweight network that detects leaf disease from phone images in real time.";
    const { passages, percent } = sharedPassages("Earlier work is clear. We propose a lightweight network, that detects leaf disease from phone images. Ours differs.", base);
    expect(passages).toEqual(["We propose a lightweight network, that detects leaf disease from phone images"]);
    expect(percent).toBeGreaterThan(50);
  });
});

it("flags gaps and citations that are not in the list", () => {
  const { flags } = checkArticle("As shown [R1, R9]. Trained on [AUTHOR: GPU model].", { sources: [""], hasImageResults: false, baseText: "", references: [ref("R1", "One")] });
  expect(flags.map((f) => [f.kind, f.text])).toEqual([["gap", "[AUTHOR: GPU model]"], ["citation", "R9"]]);
});

describe("references", () => {
  it("numbers citations by first use and lists only cited work", () => {
    const { text, cited } = numberCitations("A [R3]. B [R1, R3]. C [R2].", [ref("R1", "One"), ref("R2", "Two", { include: false }), ref("R3", "Three")]);
    expect(text).toBe("A [1]. B [2, 1]. C [R2].");
    expect(cited.map((r) => r.title)).toEqual(["Three", "One"]);
  });
  it("formats an entry", () => {
    expect(formatReference(ref("R1", "Is it real?", { volume: "4", pages: "1-9", doi: "10.1/x" }))).toBe("A. Rao, “Is it real?” Journal, vol. 4, pp. 1-9, 2024. doi: 10.1/x");
    expect(formatReference(ref("R1", "One"))).toBe("A. Rao, “One,” Journal, 2024.");
  });
});

it("exports LaTeX and Markdown", () => {
  const input = {
    article: "# Leaf & stem\n\n## Abstract\n\nWe reach 94% [R1].\n\n**Keywords:** leaf, stem\n\n## Method\n\nUse $x_1$.\n\n**Table 1.** Scores_a\n\n| A | B |\n|---|---|\n| 1 | 5% |\n",
    references: [ref("R1", "One_two")], results: [], details: { authors: "G. Rao\nCollege", department: "cse", format: "conference" as const, words: 1, notes: "" },
  };
  const { source } = toLatex(input);
  for (const part of ["\\title{Leaf \\& stem}", "\\begin{abstract}\n\nWe reach 94\\% \\cite{ref1}.", "\\end{abstract}\n\n\\begin{IEEEkeywords}", "Use $x_1$.", "\\caption{Scores\\_a}", "1 & 5\\% \\\\", "\\bibitem{ref1} A. Rao"]) expect(source).toContain(part);
  expect(toMarkdown(input)).toContain("# Leaf & stem\n\nG. Rao  \nCollege");
});

describe("conference dates", () => {
  it.each([
    ["February 16-23, 2027", "2027-02-16", "2027-02-23"],
    ["June 28 - July 1, 2027", "2027-06-28", "2027-07-01"],
    ["December 30, 2026 - January 2, 2027", "2026-12-30", "2027-01-02"],
    ["May 9-14 (in-person) and 6-7 (virtual), 2027", "2027-05-06", "2027-05-14"],
    ["25-27 August 2027", "2027-08-25", "2027-08-27"],
    ["Sept. 3, 2027", "2027-09-03", "2027-09-03"],
    ["TBD", null, null],
  ])("%s", (text, start, end) => expect(parseDateRange(text, 2027)).toEqual({ start, end }));
});

const conf = (short: string, extra: Partial<Conference>): Conference => ({ id: short, short, name: short, link: "https://x.org", start: "2027-05-01", end: "2027-05-03", dateText: "", place: "Goa, India", departments: ["cse"], deadlines: [], source: "s", sourceUrl: "", ...extra });

describe("conference list", () => {
  it("drops finished events and merges duplicates", () => {
    const out = combine([conf("ACC 2027", {}), conf("ACC 2027", { id: "b", departments: ["eee"] }), conf("OLD 2026", { start: "2026-01-01", end: "2026-01-02" })], "2026-12-23");
    expect(out.map((c: Conference) => [c.short, c.departments])).toEqual([["ACC 2027", ["cse", "eee"]]]);
  });
  it("sorts by next deadline and hides closed ones on request", () => {
    const all = [conf("closed", { deadlines: [{ label: "Paper", date: "2026-10-01" }] }), conf("none", {}), conf("later", { deadlines: [{ label: "Paper", date: "2027-02-01" }] }), conf("soon", { deadlines: [{ label: "Abstract", date: "2026-10-01" }, { label: "Paper", date: "2027-01-01" }] })];
    const f = { department: "cse", query: "", place: "india", today: "2026-12-23" };
    expect(filterConferences(all, { ...f, openOnly: true }).map((c) => c.short)).toEqual(["soon", "later", "none"]);
    expect(filterConferences(all, { ...f, openOnly: false }).at(-1)!.short).toBe("closed");
  });
  it("shows a readable range", () => {
    expect(formatDates(conf("a", {}))).toBe("1 to 3 May 2027");
    expect(formatDates(conf("a", { start: null, end: null, dateText: "TBD" }))).toBe("Dates not announced");
  });
  it("rejects unusable web results", () => {
    const row = { short: "X", name: "X conf", link: "https://x.org", start: "2027-03-01", end: "", place: "Pune", paper_deadline: "soon", organiser: "IEEE", note: "" };
    const out = toConferences([row, { ...row, link: "javascript:alert(1)" }, { ...row, start: "2025-03-01" }], "civil", "2026-12-23");
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ deadlines: [], end: null, note: "Organised by IEEE." });
  });
});

describe("answers pasted from a chat", () => {
  const plan = { title_options: ["T"], base_paper: { title: "B", year: 2023 }, sections: [{ heading: "Introduction", points: ["p"] }] };
  it("reads JSON with or without a code block and fills in what is missing", () => {
    for (const s of [JSON.stringify(plan), `Sure!\n\`\`\`json\n${JSON.stringify(plan)}\n\`\`\`\nAnything else?`]) {
      expect(readPlan(s)).toMatchObject({ title_options: ["T"], base_paper: { title: "B", year: "2023", authors: [] }, findings: [] });
    }
  });
  it.each(["", "I can't do that.", '{"title_options": ["T"', "{}"])("rejects %j with an explanation", (s) => expect(() => readPlan(s)).toThrow(/complete answer|full plan/));
  it("joins an article split over several code blocks, the last one unclosed", () => {
    expect(readArticle("```markdown\n# T\n\n## A\n\nOne.\n```\ncontinue\n```markdown\n## B\n\nTwo.")).toBe("# T\n\n## A\n\nOne.\n\n## B\n\nTwo.");
  });
  it("accepts an article without a code block and drops the greeting", () => {
    expect(readArticle("Here it is:\n\n# T\n\n## A\n\nOne.")).toBe("# T\n\n## A\n\nOne.");
  });
});
