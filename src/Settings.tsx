import { useEffect, useState, type RefObject } from "react";
import { PROVIDERS, listModels, provider, type Model } from "./lib/ai/providers";
import type { ProviderId } from "./lib/ai";

export interface Choice { provider: ProviderId; model: string; apiKey: string }

const PROVIDER = "article-desk.provider";
const keyName = (id: ProviderId) => `article-desk.key.${id}`;
const modelName = (id: ProviderId) => `article-desk.model.${id}`;
const storedKey = (id: ProviderId) => localStorage.getItem(keyName(id)) ?? sessionStorage.getItem(keyName(id)) ?? "";
const storedModel = (id: ProviderId) => localStorage.getItem(modelName(id)) ?? provider(id).models[0].id;

/** The first version kept a single Anthropic key. */
function migrate() {
  for (const store of [localStorage, sessionStorage]) {
    const old = store.getItem("article-desk.key");
    if (!old) continue;
    store.setItem(keyName("anthropic"), old);
    store.removeItem("article-desk.key");
    const model = localStorage.getItem("article-desk.model");
    if (model) localStorage.setItem(modelName("anthropic"), model);
    localStorage.removeItem("article-desk.model");
    localStorage.setItem(PROVIDER, "anthropic");
  }
}

export function loadChoice(): Choice | null {
  migrate();
  const id = PROVIDERS.find((p) => p.id === localStorage.getItem(PROVIDER))?.id;
  if (!id) return null;
  const apiKey = storedKey(id);
  return id === "chat" || apiKey ? { provider: id, model: storedModel(id), apiKey } : null;
}

export function Settings({ dialog, onSave }: { dialog: RefObject<HTMLDialogElement | null>; onSave: (c: Choice) => void }) {
  const [id, setId] = useState<ProviderId>(() => loadChoice()?.provider ?? "chat");
  const [apiKey, setApiKey] = useState(() => storedKey(id));
  const [model, setModel] = useState(() => storedModel(id));
  const [remember, setRemember] = useState(() => !!localStorage.getItem(keyName(id)));
  const [live, setLive] = useState<Model[]>([]);
  const current = provider(id);
  const isChat = id === "chat";

  function choose(next: ProviderId) {
    setId(next); setApiKey(storedKey(next)); setModel(storedModel(next)); setRemember(!!localStorage.getItem(keyName(next))); setLive([]);
  }

  // Ask the company which models this key can use, once the person has stopped typing.
  useEffect(() => {
    if (isChat || id === "anthropic" || apiKey.trim().length < 20) return;
    const controller = new AbortController();
    const timer = setTimeout(() => listModels(id, apiKey.trim(), controller.signal).then(setLive).catch(() => { /* the built-in choices remain */ }), 600);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [id, apiKey, isChat]);

  function save() {
    const key = apiKey.trim();
    localStorage.setItem(PROVIDER, id);
    localStorage.setItem(modelName(id), model);
    localStorage.removeItem(keyName(id));
    sessionStorage.removeItem(keyName(id));
    if (key) (remember ? localStorage : sessionStorage).setItem(keyName(id), key);
    onSave({ provider: id, model, apiKey: key });
    dialog.current?.close();
  }

  const others = live.filter((m) => !current.models.some((x) => x.id === m.id));
  const known = [...current.models, ...others].some((m) => m.id === model);
  return (
    <dialog ref={dialog} aria-labelledby="settings-title">
      <form onSubmit={(e) => { e.preventDefault(); save(); }}>
        <h2 id="settings-title">Choose your AI</h2>
        <fieldset className="choices">
          <legend className="hint">Each person uses their own. Nothing is shared between people who use this app.</legend>
          {PROVIDERS.map((p) => (
            <label key={p.id} className="check"><input type="radio" name="provider" checked={id === p.id} onChange={() => choose(p.id)} /><span><b>{p.name}</b><span className="hint">{p.summary}</span></span></label>
          ))}
        </fieldset>
        {!isChat && (
          <>
            <label>API key
              <input type="password" autoComplete="off" spellCheck={false} required value={apiKey} onChange={(e) => setApiKey(e.target.value)} placeholder={current.keyHint} />
            </label>
            <p className="hint">Create one at <a href={current.keyUrl} target="_blank" rel="noreferrer">{new URL(current.keyUrl!).host}</a>.</p>
            <label className="check"><input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} /> Remember the key on this computer. Leave this off on a shared one.</label>
          </>
        )}
        <label>{isChat ? "Which chat do you use?" : "Model"}
          <select value={model} onChange={(e) => setModel(e.target.value)}>
            {!known && <option value={model}>{model}</option>}
            {current.models.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
            {others.length > 0 && <optgroup label="Also available to you">{others.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</optgroup>}
          </select>
        </label>
        <p className="hint">{current.privacy}</p>
        <div className="row end">
          <button type="button" className="quiet" onClick={() => dialog.current?.close()}>Cancel</button>
          <button className="primary">Save settings</button>
        </div>
      </form>
    </dialog>
  );
}
