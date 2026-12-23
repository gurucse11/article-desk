import { useEffect, useMemo, useRef, useState } from "react";
import type { AiRequest } from "./lib/ai";
import { toChatMessage } from "./lib/ai/chat";
import { CHATS } from "./lib/ai/providers";
import { download } from "./lib/export";

export interface PendingHandoff { request: AiRequest; check: (answer: string) => void; finish: (answer: string) => void; cancel: () => void }

/** Walks the person through carrying one request to their own AI chat and bringing the answer back. */
export function ChatHandoff({ pending, chat }: { pending: PendingHandoff; chat: string }) {
  const { request } = pending;
  const dialog = useRef<HTMLDialogElement>(null);
  const [copied, setCopied] = useState(false);
  const [answer, setAnswer] = useState("");
  const [error, setError] = useState("");
  const { message, attachments } = useMemo(() => toChatMessage(request), [request]);
  const target = CHATS.find((c) => c.id === chat) ?? CHATS.at(-1)!;
  const name = target.url ? target.name : "your AI chat";
  useEffect(() => { dialog.current?.showModal(); }, []);

  async function copy() {
    try { await navigator.clipboard.writeText(message); setCopied(true); }
    catch { setError("The browser blocked copying. Download the instructions as a file and attach that instead."); }
  }
  function use() {
    try { pending.check(answer); } catch (e) { return setError((e as Error).message); }
    pending.finish(answer);
  }

  return (
    <dialog ref={dialog} className="handoff" aria-labelledby="handoff-title" onCancel={(e) => { e.preventDefault(); pending.cancel(); }}>
      <form onSubmit={(e) => { e.preventDefault(); use(); }}>
        <h2 id="handoff-title">{request.task} with {name}</h2>
        <ol>
          <li>
            <p>Copy the instructions. They include your notes and any tables.</p>
            <div className="row"><button type="button" className={copied ? "" : "primary"} onClick={copy}>{copied ? "Copied" : "Copy instructions"}</button><button type="button" className="quiet" onClick={() => download("instructions.txt", message)}>Download as a file</button></div>
            {message.length > 30_000 && <p className="hint">These are long. If your chat won't accept them as a message, download the file and attach it instead.</p>}
          </li>
          <li>
            <p>{target.url ? <><a href={target.url} target="_blank" rel="noreferrer">Open {target.name}</a> and start</> : "Open your AI chat and start"} a new chat. Paste the instructions{attachments.length ? " and attach these files from your computer:" : "."}{request.webSearch && " Turn on web search if your chat has a switch for it."}</p>
            {attachments.length > 0 && <ul>{attachments.map((a, i) => <li key={i}>{a}</li>)}</ul>}
            {!request.schema && <p className="hint">If the answer stops early, type “continue”. Paste every part below, one after the other.</p>}
          </li>
          <li>
            <label>Copy the answer with the copy button on its code block, and paste it here
              <textarea rows={7} value={answer} onChange={(e) => { setAnswer(e.target.value); setError(""); }} spellCheck={false} />
            </label>
          </li>
        </ol>
        {error && <p className="alert" role="alert">{error}</p>}
        <div className="row end"><button type="button" className="quiet" onClick={pending.cancel}>Cancel</button><button className={copied ? "primary" : ""} disabled={!answer.trim()}>Use this answer</button></div>
      </form>
    </dialog>
  );
}
