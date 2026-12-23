import { useEffect, useRef, useState } from "react";
import { MODELS, type Connection, type ModelId } from "./lib/claude";
import { WriteView } from "./WriteView";
import { ConferencesView } from "./ConferencesView";

const KEY = "article-desk.key";
const MODEL = "article-desk.model";
const viewFromHash = () => (location.hash === "#conferences" ? "conferences" : "write");

export function App() {
  const [view, setView] = useState(viewFromHash);
  const [apiKey, setApiKey] = useState(() => localStorage.getItem(KEY) ?? sessionStorage.getItem(KEY) ?? "");
  const [model, setModel] = useState<ModelId>(() => MODELS.find((m) => m.id === localStorage.getItem(MODEL))?.id ?? MODELS[0].id);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const onHash = () => setView(viewFromHash());
    addEventListener("hashchange", onHash);
    return () => removeEventListener("hashchange", onHash);
  }, []);

  const connection: Connection | null = apiKey ? { apiKey, model } : null;
  const openSettings = () => dialog.current?.showModal();

  function save(form: FormData) {
    const key = String(form.get("key")).trim();
    const chosen = form.get("model") as ModelId;
    localStorage.removeItem(KEY);
    sessionStorage.removeItem(KEY);
    if (key) (form.get("remember") ? localStorage : sessionStorage).setItem(KEY, key);
    localStorage.setItem(MODEL, chosen);
    setApiKey(key);
    setModel(chosen);
    dialog.current?.close();
  }

  return (
    <>
      <header className="bar">
        <strong className="brand">Article Desk</strong>
        <nav aria-label="Main">
          <a href="#write" aria-current={view === "write" ? "page" : undefined}>Write an article</a>
          <a href="#conferences" aria-current={view === "conferences" ? "page" : undefined}>Find conferences</a>
        </nav>
        <button className="quiet" onClick={openSettings}>{apiKey ? "Settings" : "Add API key"}</button>
      </header>
      {/* Both stay mounted, so changing tabs never loses a draft in progress. */}
      <div hidden={view !== "write"}><WriteView connection={connection} openSettings={openSettings} /></div>
      <div hidden={view !== "conferences"}><ConferencesView connection={connection} openSettings={openSettings} /></div>

      <dialog ref={dialog} aria-labelledby="settings-title">
        <form onSubmit={(e) => { e.preventDefault(); save(new FormData(e.currentTarget)); }}>
          <h2 id="settings-title">Settings</h2>
          <label>Anthropic API key
            <input name="key" type="password" autoComplete="off" spellCheck={false} defaultValue={apiKey} placeholder="sk-ant-..." />
          </label>
          <p className="hint">Create one at <a href="https://platform.claude.com/settings/keys" target="_blank" rel="noreferrer">platform.claude.com</a>. Anthropic bills your account for each article. The key stays in this browser and is sent only to Anthropic.</p>
          <label className="check"><input name="remember" type="checkbox" defaultChecked={!!localStorage.getItem(KEY)} /> Remember the key on this computer. Leave this off on a shared one.</label>
          <label>Model
            <select name="model" defaultValue={model}>{MODELS.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select>
          </label>
          <div className="row end">
            <button type="button" className="quiet" onClick={() => dialog.current?.close()}>Cancel</button>
            <button className="primary">Save settings</button>
          </div>
        </form>
      </dialog>
    </>
  );
}
