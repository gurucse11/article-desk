import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { Details, Material, Plan, Reference } from "./lib/types";
import { MAX_TOTAL_BYTES, PAPER_TYPES, RESULT_TYPES, readFile } from "./lib/files";
import { explainError, wasCancelled, type Connection } from "./lib/ai";
import { makePlan, reviseArticle, writeArticle } from "./lib/prompts";
import { loadFiles, saveFiles } from "./lib/store";
import { findReferences, formatReference, numberCitations } from "./lib/references";
import { checkArticle, type Flag } from "./lib/checks";
import { toHtml } from "./lib/markdown";
import { download, toDocx, toLatex, toMarkdown } from "./lib/export";
import { DEPARTMENTS } from "./lib/departments";

const SAVED = "article-desk.draft";
interface Saved { details: Details; plan: Plan | null; title: string; references: Reference[]; article: string }
const EMPTY: Saved = { details: { authors: "", department: "cse", format: "conference", words: 4000, notes: "" }, plan: null, title: "", references: [], article: "" };
const load = (): Saved => {
  try { return { ...EMPTY, ...JSON.parse(localStorage.getItem(SAVED) ?? "{}") }; } catch { return EMPTY; }
};
type Busy = "plan" | "write" | "revise" | null;

export function WriteView({ connection, openSettings }: { connection: Connection | null; openSettings: () => void }) {
  const [saved] = useState(load);
  const [base, setBase] = useState<Material | null>(null);
  const [results, setResults] = useState<Material[]>([]);
  const [details, setDetails] = useState(saved.details);
  const [plan, setPlan] = useState(saved.plan);
  const [title, setTitle] = useState(saved.title);
  const [references, setReferences] = useState(saved.references);
  const [article, setArticle] = useState(saved.article);
  const [streaming, setStreaming] = useState("");
  const [busy, setBusy] = useState<Busy>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const abort = useRef<AbortController | null>(null);

  useEffect(() => {
    try { localStorage.setItem(SAVED, JSON.stringify({ details, plan, title, references, article } satisfies Saved)); } catch { /* storage is full or blocked: the draft still works until the tab closes */ }
  }, [details, plan, title, references, article]);

  // Wait for the saved files before saving, so an empty start never overwrites them.
  const [restored, setRestored] = useState(false);
  useEffect(() => { loadFiles().then((f) => { if (f) { setBase((b) => b ?? f.base); setResults((r) => (r.length ? r : f.results)); } setRestored(true); }); }, []);
  useEffect(() => { if (restored) saveFiles({ base, results }); }, [restored, base, results]);

  const set = <K extends keyof Details>(key: K, value: Details[K]) => setDetails((d) => ({ ...d, [key]: value }));

  async function add(files: File[], into: "base" | "results") {
    setError("");
    for (const file of files) {
      try {
        const used = [base, ...results].reduce((n, m) => n + (m?.data?.length ?? 0) * 0.75, 0);
        if (used + file.size > MAX_TOTAL_BYTES) throw new Error(`${file.name} takes the files over 22 MB in total. Compress it or remove another file.`);
        const material = await readFile(file);
        if (into === "base") setBase(material);
        else setResults((r) => [...r, material]);
      } catch (e) { setError(explainError(e)); }
    }
  }

  async function task(kind: Exclude<Busy, null>, work: (c: Connection, signal: AbortSignal) => Promise<void>) {
    if (!connection) return openSettings();
    const controller = (abort.current = new AbortController());
    setBusy(kind); setError(""); setNotice("");
    try { await work(connection, controller.signal); }
    catch (e) { if (!wasCancelled(e, controller.signal)) setError(explainError(e)); }
    finally { setBusy(null); setStreaming(""); }
  }

  const planIt = () => task("plan", async (c, signal) => {
    const next = await makePlan(c, base!, results, details, { signal });
    setPlan(next); setTitle(next.title_options[0] ?? "");
    const found = await findReferences(next, signal);
    setReferences(found.references);
    if (found.failed) setNotice("Crossref couldn't be reached, so only the base paper is in the reference list. Make the plan again to retry.");
  });
  const writeIt = () => task("write", async (c, signal) => {
    setArticle(await writeArticle(c, { base: base!, results, details, plan: plan!, title, references }, { signal, onText: setStreaming }));
  });
  const reviseIt = (request: string) => task("revise", async (c, signal) => {
    setArticle(await reviseArticle(c, { base: base!, results, details, references, article, request }, { signal, onText: setStreaming }));
  });

  function startOver() {
    if (article && !window.confirm("Clear this draft and its files? Download it first if you want to keep it.")) return;
    setBase(null); setResults([]); setPlan(null); setTitle(""); setReferences([]); setArticle(""); setDetails((d) => ({ ...d, notes: "" })); setError(""); setNotice("");
  }

  const ready = !!base && results.length > 0;
  const shown = busy === "write" || busy === "revise" ? streaming : article;

  return (
    <main className="write">
      <section className="steps" aria-label="Steps">
        <Step n={1} title="Add your material">
          <FilePick label="Base paper" hint="The published paper your work builds on. PDF, Word or text." accept={PAPER_TYPES} onFiles={(f) => add(f, "base")} files={base ? [base] : []} onRemove={() => setBase(null)} />
          <FilePick label="Your results" hint="Tables, graphs and screenshots. Excel, CSV, images, PDF or Word." accept={RESULT_TYPES} multiple onFiles={(f) => add(f, "results")} files={results} onRemove={(id) => setResults((r) => r.filter((m) => m.id !== id))} />
          <label>What you did differently
            <textarea rows={5} value={details.notes} onChange={(e) => set("notes", e.target.value)} placeholder="Your method, dataset, tools and settings. The more you say here, the fewer gaps are left in the article." />
          </label>
          <label>Authors and affiliation
            <textarea rows={3} value={details.authors} onChange={(e) => set("authors", e.target.value)} placeholder={"Names on the first line\nDepartment, college, city"} />
          </label>
          <div className="pair">
            <label>Department<select value={details.department} onChange={(e) => set("department", e.target.value)}>{DEPARTMENTS.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select></label>
            <label>Written for<select value={details.format} onChange={(e) => set("format", e.target.value as Details["format"])}><option value="conference">Conference</option><option value="journal">Journal</option></select></label>
            <label>Length<select value={details.words} onChange={(e) => set("words", Number(e.target.value))}>{[2500, 4000, 6000, 8000].map((w) => <option key={w} value={w}>{w.toLocaleString("en")} words</option>)}</select></label>
          </div>
          <button className={plan ? "" : "primary"} disabled={!ready || !!busy} onClick={planIt}>{plan ? "Make the plan again" : "Make a plan"}</button>
          {!ready && <p className="hint">{plan && !base ? "Add your files again to continue." : "Add a base paper and at least one results file to continue."}</p>}
        </Step>

        {plan && (
          <Step n={2} title="Check the plan">
            <label>Title<textarea rows={2} value={title} onChange={(e) => setTitle(e.target.value)} /></label>
            {plan.title_options.filter((t) => t !== title).length > 0 && <div className="options">{plan.title_options.filter((t) => t !== title).map((t) => <button key={t} className="option" onClick={() => setTitle(t)}>{t}</button>)}</div>}
            <label>What your work adds<textarea rows={4} value={plan.contribution} onChange={(e) => setPlan({ ...plan, contribution: e.target.value })} /></label>
            {plan.missing.length > 0 && <details open><summary>Reviewers will ask</summary><p className="hint">Answer these under “What you did differently” before you write the article.</p><ul>{plan.missing.map((m) => <li key={m}>{m}</li>)}</ul></details>}
            <details><summary>{plan.findings.length} {plan.findings.length === 1 ? "finding" : "findings"} from your files</summary><ul>{plan.findings.map((f) => <li key={f.statement}>{f.statement} <span className="hint">{f.evidence}</span></li>)}</ul></details>
            <details><summary>{references.filter((r) => r.include).length} references available</summary>
              <p className="hint">Published papers found through Crossref. Untick any that don't belong, and read the ones you keep.</p>
              <ul className="refs">{references.map((r) => <li key={r.key}><label className="check"><input type="checkbox" checked={r.include} disabled={r.isBasePaper} onChange={() => setReferences((all) => all.map((x) => (x.key === r.key ? { ...x, include: !x.include } : x)))} /><span>{r.isBasePaper && <b>Base paper. </b>}{r.title} <span className="hint">{[r.venue, r.year].filter(Boolean).join(", ")}</span></span></label></li>)}</ul>
            </details>
            <button className={article ? "" : "primary"} disabled={!ready || !!busy || !title.trim()} onClick={() => { if (!article || window.confirm("Replace the current article with a new one?")) writeIt(); }}>{article ? "Write the article again" : "Write the article"}</button>
          </Step>
        )}
        {(plan || article) && !busy && <button className="quiet" onClick={startOver}>Start over</button>}
      </section>

      <section className="desk" aria-label="Article">
        {error && <p className="alert" role="alert">{error}</p>}
        {notice && <p className="notice" role="status">{notice}</p>}
        {busy && <p className="working" role="status"><span className="pulse" />{busy === "plan" ? connection?.provider === "chat" ? "Making the plan and looking up related papers" : "Reading your files and looking up related papers. This can take a few minutes." : streaming ? `Writing, ${streaming.split(/\s+/).length.toLocaleString("en")} words so far` : connection?.provider === "chat" ? "Waiting for the article from your AI chat" : "Reading your files before writing"}<button className="quiet" onClick={() => abort.current?.abort()}>Stop</button></p>}
        {shown ? <Sheet key={busy ? "live" : "done"} article={shown} live={!!busy} setArticle={setArticle} references={references} results={results} base={base} details={details} plan={plan} canRevise={ready} onRevise={reviseIt} onError={setError} /> : !busy && <Blank />}
      </section>
    </main>
  );
}

function Step({ n, title, children }: { n: number; title: string; children: ReactNode }) {
  return <section className="step"><h2><span>{n}</span> {title}</h2>{children}</section>;
}

function FilePick({ label, hint, accept, multiple, files, onFiles, onRemove }: { label: string; hint: string; accept: string; multiple?: boolean; files: Material[]; onFiles: (f: File[]) => void; onRemove: (id: string) => void }) {
  const [over, setOver] = useState(false);
  return (
    <div className="field">
      {(multiple || !files.length) && (
        <label className={`drop${over ? " over" : ""}`} onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); onFiles([...e.dataTransfer.files]); }}>
          <b>{label}</b><span className="hint">{hint}</span>
          <input type="file" accept={accept} multiple={multiple} onChange={(e) => { onFiles([...(e.target.files ?? [])]); e.target.value = ""; }} />
          <span className="fake-button">{files.length ? "Add more files" : multiple ? "Choose files" : "Choose a file"}</span>
        </label>
      )}
      {files.length > 0 && <ul className="files">{!multiple && <li className="hint">{label}</li>}{files.map((f) => <li key={f.id}><span>{f.name}</span><button className="quiet" aria-label={`Remove ${f.name}`} onClick={() => onRemove(f.id)}>Remove</button></li>)}</ul>}
    </div>
  );
}

function Blank() {
  return (
    <article className="sheet blank">
      <h1>Your article will be written here</h1>
      <p>Add the base paper and your results on the left. You check a plan first, then the full draft is written from it.</p>
      <p>The draft uses only the numbers in your files. Anything it can't find is left as a marked gap for you to fill, and every number, citation and borrowed phrase is checked against your files before you download it.</p>
      <p className="hint">You use your own AI: a chat such as ChatGPT, Gemini or Claude, or an API key. Your files go only to the one you choose, and are kept on this device until you start over. Paper titles are looked up in Crossref.</p>
    </article>
  );
}

const FLAG_NAMES: Record<Flag["kind"], string> = { gap: "To fill in", number: "Numbers to check", citation: "Unknown citations", overlap: "Too close to the base paper" };

interface SheetProps { article: string; live: boolean; setArticle: (a: string) => void; references: Reference[]; results: Material[]; base: Material | null; details: Details; plan: Plan | null; canRevise: boolean; onRevise: (r: string) => void; onError: (e: string) => void }

function Sheet({ article, live, setArticle, references, results, base, details, plan, canRevise, onRevise, onError }: SheetProps) {
  const [editing, setEditing] = useState(false);
  const [request, setRequest] = useState("");
  const page = useRef<HTMLDivElement>(null);
  const { text, cited } = useMemo(() => numberCitations(article, references), [article, references]);
  const html = useMemo(() => toHtml(text, results), [text, results]);
  const check = useMemo(() => {
    if (live || !base || !results.length) return null;
    const planText = plan ? [plan.base_paper.summary, ...plan.findings.map((f) => f.evidence)].join("\n") : "";
    const hasImageResults = results.some((r) => !r.text.trim());
    // Values read from an image exist only in the plan's evidence, so they count as traced to it only when there is no text to compare.
    const sources = [base.text, ...results.map((r) => r.text), details.notes, ...references.map((r) => r.title), ...(hasImageResults ? [planText] : [])];
    return checkArticle(article, { sources, hasImageResults, baseText: base.text, references });
  }, [article, live, base, results, plan, details.notes, references]);

  useEffect(() => { if (page.current && check && !editing) markFlags(page.current, check.flags); }, [html, check, editing]);

  const input = { article, references, results, details };
  const name = (/^#\s+(.+)$/m.exec(article)?.[1] ?? "article").toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 60).replace(/^-|-$/g, "");
  const save = async (kind: "docx" | "tex" | "md") => {
    try {
      if (kind === "docx") download(`${name}.docx`, await toDocx(input));
      if (kind === "md") download(`${name}.md`, toMarkdown(input));
      if (kind === "tex") {
        const { source, images } = toLatex(input);
        download(`${name}.tex`, source);
        for (const i of images) download(i.name, await (await fetch(`data:${i.material.mediaType};base64,${i.material.data}`)).blob());
      }
    } catch (e) { onError(`The file couldn't be made. ${explainError(e)}`); }
  };
  const groups = check ? (Object.keys(FLAG_NAMES) as Flag["kind"][]).map((k) => [k, check.flags.filter((f) => f.kind === k)] as const).filter(([, f]) => f.length) : [];

  return (
    <>
      {!live && (
        <div className="tools">
          <button onClick={() => setEditing(!editing)}>{editing ? "Show the page" : "Edit the text"}</button>
          <span className="spacer" />
          <span className="hint">Download</span>
          <button className="primary" onClick={() => save("docx")}>Word</button><button onClick={() => save("tex")}>LaTeX</button><button onClick={() => save("md")}>Markdown</button>
        </div>
      )}
      <div className="proof">
        {editing ? <textarea className="sheet editor" aria-label="Article text" value={article} onChange={(e) => setArticle(e.target.value)} spellCheck /> : (
          <article className="sheet">
            <div ref={page} dangerouslySetInnerHTML={{ __html: html }} key={html.length + String(!!check)} />
            {!live && cited.length > 0 && <><h2>References</h2><ol className="bibliography">{cited.map((r) => <li key={r.key}>{formatReference(r)}</li>)}</ol></>}
          </article>
        )}
        {!live && (
          <aside className="margin" aria-label="Checks">
            {!check && <p className="hint">Add the base paper and results again to check this draft against them.</p>}
            {check && <p className="tally">{check.wordCount.toLocaleString("en")} words. {check.overlapPercent === null ? "The base paper has no readable text, so its wording couldn't be compared." : `${check.overlapPercent.toFixed(1)}% shared wording with the base paper.`}</p>}
            {check && !groups.length && <p>Every number and citation traces back to your files. Read the draft closely before you submit it.</p>}
            {groups.map(([kind, flags]) => (
              <details key={kind} className={`flags ${kind}`} open><summary>{FLAG_NAMES[kind]} ({flags.length})</summary>
                <ul>{flags.map((f, i) => <li key={i}><button onClick={() => jumpTo(page.current, f)}>{kind === "overlap" ? `“${f.text.length > 110 ? f.text.slice(0, 110) + "..." : f.text}”` : f.message}</button></li>)}</ul>
              </details>
            ))}
            {/\$[^$]+\$/.test(article) && <p className="hint">Word shows equations as LaTeX code. To convert one, select it, press Alt and =, then choose Convert. The LaTeX download needs no changes.</p>}
            <p className="hint">This compares only with the base paper. Run your college's plagiarism check before submitting.</p>
            <form onSubmit={(e) => { e.preventDefault(); onRevise(request); }}>
              <label>Ask for a change<textarea rows={3} value={request} onChange={(e) => setRequest(e.target.value)} placeholder="Shorten the introduction to three paragraphs" /></label>
              <button disabled={!request.trim() || !canRevise}>Revise the article</button>
            </form>
          </aside>
        )}
      </div>
    </>
  );
}

/** Wraps flagged text on the rendered page in <mark>. Text split across elements is left unmarked. */
function markFlags(root: HTMLElement, flags: Flag[]) {
  root.querySelectorAll("mark").forEach((m) => m.replaceWith(...m.childNodes));
  root.normalize();
  for (const flag of flags) {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const nodes: Text[] = [];
    while (walker.nextNode()) if (!walker.currentNode.parentElement?.closest("mark, .katex, h1, h2, h3")) nodes.push(walker.currentNode as Text);
    for (const node of nodes) {
      let from = 0;
      let rest: Text = node;
      for (;;) {
        const at = rest.data.indexOf(flag.text, from);
        if (at < 0) break;
        const partOfNumber = flag.kind === "number" && (/[\d.]/.test(rest.data[at - 1] ?? "") || /^(\d|\.\d)/.test(rest.data.slice(at + flag.text.length)));
        if (partOfNumber) { from = at + 1; continue; }
        const hit = rest.splitText(at);
        rest = hit.splitText(flag.text.length);
        from = 0;
        const mark = document.createElement("mark");
        mark.className = flag.kind;
        mark.title = flag.message;
        hit.replaceWith(mark);
        mark.append(hit);
      }
    }
  }
}

function jumpTo(root: HTMLElement | null, flag: Flag) {
  const mark = [...(root?.querySelectorAll<HTMLElement>(`mark.${flag.kind}`) ?? [])].find((m) => m.textContent === flag.text);
  if (!mark) return;
  mark.scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  mark.classList.add("found");
  setTimeout(() => mark.classList.remove("found"), 1600);
}
