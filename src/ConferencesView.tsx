import { useEffect, useMemo, useState } from "react";
import type { Conference } from "./lib/types";
import { DEPARTMENTS, departmentName } from "./lib/departments";
import { explainError, wasCancelled, type Connection } from "./lib/ai";
import { searchConferences } from "./lib/prompts";
import { filterConferences, formatDates, formatDay, nextDeadline } from "./lib/conferences";

const today = () => new Date().toLocaleDateString("en-CA");

export function ConferencesView({ connection, openSettings }: { connection: Connection | null; openSettings: () => void }) {
  const [data, setData] = useState<{ updated: string; conferences: Conference[] } | null>(null);
  const [failed, setFailed] = useState(false);
  const [department, setDepartment] = useState(() => localStorage.getItem("article-desk.department") ?? "cse");
  const [query, setQuery] = useState("");
  const [place, setPlace] = useState("");
  const [openOnly, setOpenOnly] = useState(true);
  const [found, setFound] = useState<Conference[]>([]);
  const [searching, setSearching] = useState<AbortController | null>(null);
  const [error, setError] = useState("");
  const [searched, setSearched] = useState(false);

  useEffect(() => { fetch("data/conferences.json").then((r) => (r.ok ? r.json() : Promise.reject())).then(setData).catch(() => setFailed(true)); }, []);
  const shown = useMemo(() => filterConferences([...found, ...(data?.conferences ?? [])], { department, query, place, openOnly, today: today() }), [data, found, department, query, place, openOnly]);

  async function searchWeb() {
    if (!connection) return openSettings();
    const controller = new AbortController();
    setSearching(controller); setError(""); setSearched(false);
    try {
      const rows = await searchConferences(connection, department, query, place, controller.signal);
      setFound((old) => [...rows, ...old.filter((o) => !rows.some((r) => r.id === o.id))]);
      setSearched(true);
    } catch (e) { if (!wasCancelled(e, controller.signal)) setError(explainError(e)); }
    finally { setSearching(null); }
  }

  return (
    <main className="conferences">
      <h1>Conferences for <select aria-label="Department" value={department} onChange={(e) => { setDepartment(e.target.value); setSearched(false); localStorage.setItem("article-desk.department", e.target.value); }}>{DEPARTMENTS.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select></h1>
      <div className="filters">
        <label>Topic or name<input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="networks, vision, ICML" /></label>
        <label>Country or city<input type="search" value={place} onChange={(e) => setPlace(e.target.value)} placeholder="India" /></label>
        <label className="check"><input type="checkbox" checked={openOnly} onChange={(e) => setOpenOnly(e.target.checked)} /> Hide those closed for submission</label>
      </div>
      <div className="websearch">
        <p>{data && <>{shown.length} {shown.length === 1 ? "conference" : "conferences"}. List updated {formatDay(data.updated)}. </>}Confirm dates on the conference's own site before you plan around them.</p>
        {searching ? <button onClick={() => searching.abort()}>Stop searching</button> : <button onClick={searchWeb}>Search the web for more</button>}
      </div>
      {searching && <p className="working" role="status"><span className="pulse" />{connection?.provider === "chat" ? "Waiting for the list from your AI chat" : `Searching the web for ${departmentName(department)} conferences. This can take a few minutes.`}</p>}
      {error && <p className="alert" role="alert">{error}</p>}
      {failed && <p className="alert" role="alert">The conference list couldn't be loaded. Reload the page to try again.</p>}
      {searched && !found.some((f) => f.departments.includes(department)) && <p className="notice" role="status">The web search found nothing new. Try a different topic or place.</p>}
      {data && !shown.length && !searching && (
        <div className="empty"><h2>Nothing in the list matches</h2><p>{openOnly ? "Untick “Hide those closed for submission”, clear" : "Clear"} the topic and place, or search the web. The built-in list is strongest for computing, electronics and electrical engineering. For other departments, use the web search.</p></div>
      )}
      <ul className="listing">{shown.map((c) => <Row key={c.id} c={c} />)}</ul>
    </main>
  );
}

function Row({ c }: { c: Conference }) {
  const now = today();
  const next = nextDeadline(c, now);
  const days = next ? Math.round((Date.parse(next.date) - Date.parse(now)) / 864e5) : null;
  return (
    <li>
      <div className="when">{next
        ? <><b className={days! <= 14 ? "soon" : ""}>{formatDay(next.date)}</b><span>{next.label} due {days === 0 ? "today" : days === 1 ? "tomorrow" : `in ${days} days`}</span></>
        : c.deadlines.length ? <span>Submission closed</span> : <span>No deadline listed</span>}
      </div>
      <div className="what">
        <h2><a href={c.link} target="_blank" rel="noreferrer">{c.short}</a></h2>
        <p>{c.name}</p>
        {c.note && <p className="hint">{c.note}</p>}
        <p className="hint">{c.rank && `Ranked ${c.rank}. `}Source: {c.source.startsWith("Checked") || c.source.startsWith("Web") ? c.source : <a href={c.sourceUrl} target="_blank" rel="noreferrer">{c.source}</a>}</p>
      </div>
      <div className="where"><b>{!c.place || /^tb[da]$/i.test(c.place) ? "Place not announced" : c.place}</b><span>{formatDates(c)}</span></div>
    </li>
  );
}
