import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { provider, type Connection, type Handoff } from "./lib/ai";
import { CHATS } from "./lib/ai/providers";
import { ChatHandoff, type PendingHandoff } from "./ChatHandoff";
import { ConferencesView } from "./ConferencesView";
import { Settings, loadChoice } from "./Settings";
import { WriteView } from "./WriteView";

const viewFromHash = () => (location.hash === "#conferences" ? "conferences" : "write");

export function App() {
  const [view, setView] = useState(viewFromHash);
  const [choice, setChoice] = useState(loadChoice);
  const [pending, setPending] = useState<PendingHandoff | null>(null);
  const settings = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const onHash = () => setView(viewFromHash());
    addEventListener("hashchange", onHash);
    return () => removeEventListener("hashchange", onHash);
  }, []);

  const handoff = useCallback<Handoff>((request, check, signal) => new Promise((resolve, reject) => {
    const cancel = () => { setPending(null); reject(new DOMException("Cancelled", "AbortError")); };
    signal?.addEventListener("abort", cancel, { once: true });
    setPending({ request, check, cancel, finish: (answer) => { setPending(null); resolve(answer); } });
  }), []);
  const connection = useMemo<Connection | null>(() => choice && { ...choice, handoff }, [choice, handoff]);
  const openSettings = () => settings.current?.showModal();
  const label = !choice ? "Choose your AI" : `AI: ${choice.provider === "chat" ? CHATS.find((c) => c.id === choice.model)?.name : provider(choice.provider).name}`;

  return (
    <>
      <header className="bar">
        <strong className="brand">Article Desk</strong>
        <nav aria-label="Main">
          <a href="#write" aria-current={view === "write" ? "page" : undefined}>Write an article</a>
          <a href="#conferences" aria-current={view === "conferences" ? "page" : undefined}>Find conferences</a>
        </nav>
        <button className="quiet" onClick={openSettings}>{label}</button>
      </header>
      {/* Both stay mounted, so changing tabs never loses a draft in progress. */}
      <div hidden={view !== "write"}><WriteView connection={connection} openSettings={openSettings} /></div>
      <div hidden={view !== "conferences"}><ConferencesView connection={connection} openSettings={openSettings} /></div>
      <Settings dialog={settings} onSave={setChoice} />
      {pending && <ChatHandoff pending={pending} chat={choice?.model ?? "other"} />}
    </>
  );
}
