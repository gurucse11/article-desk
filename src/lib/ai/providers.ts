import type { Connection, ProviderId } from "./types";

export interface Model { id: string; name: string }
export interface Provider {
  id: ProviderId;
  name: string;
  /** Who made the draft, for the declaration in the article. */
  maker: (model: string) => string;
  summary: string;
  models: Model[];
  keyUrl?: string;
  keyHint?: string;
  privacy: string;
}

export const CHATS = [
  { id: "chatgpt", name: "ChatGPT", maker: "ChatGPT (OpenAI)", url: "https://chatgpt.com/" },
  { id: "gemini", name: "Gemini", maker: "Gemini (Google)", url: "https://gemini.google.com/app" },
  { id: "claude", name: "Claude", maker: "Claude (Anthropic)", url: "https://claude.ai/new" },
  { id: "copilot", name: "Microsoft Copilot", maker: "Microsoft Copilot", url: "https://copilot.microsoft.com/" },
  { id: "other", name: "Another AI chat", maker: "[AUTHOR: name of the AI tool you used]", url: "" },
];

export const PROVIDERS: Provider[] = [
  {
    id: "chat", name: "My own AI chat", summary: "No key needed. You copy the instructions into your chat and paste its answer back.",
    models: CHATS, maker: (m) => CHATS.find((c) => c.id === m)?.maker ?? CHATS.at(-1)!.maker,
    privacy: "Nothing is sent until you paste it into your chat yourself. Some chats learn from what you type unless you turn that off in their settings, so check before you share unpublished results.",
  },
  {
    id: "anthropic", name: "Claude key", summary: "Automatic. Anthropic bills your account.",
    models: [{ id: "claude-opus-5-6", name: "Claude Opus 5.6 (best writing)" }, { id: "claude-sonnet-5-6", name: "Claude Sonnet 5.6 (half the cost)" }],
    maker: () => "Claude (Anthropic)", keyUrl: "https://platform.claude.com/settings/keys", keyHint: "sk-ant-...",
    privacy: "The key stays in this browser. The key and your files are sent only to Anthropic.",
  },
  {
    id: "openai", name: "OpenAI key", summary: "Automatic. OpenAI bills your account. A ChatGPT subscription doesn't include this.",
    models: [{ id: "gpt-6.2-sol", name: "GPT-6.2 Sol (balanced)" }, { id: "gpt-6.3-astra", name: "GPT-6.3 Astra (most capable, 4 times the cost)" }],
    maker: (m) => `${m} (OpenAI)`, keyUrl: "https://platform.openai.com/api-keys", keyHint: "sk-...",
    privacy: "The key stays in this browser. The key and your files are sent only to OpenAI.",
  },
  {
    id: "google", name: "Gemini key", summary: "Automatic. Google has a free allowance for some models.",
    models: [{ id: "gemini-3.8-flash", name: "Gemini 3.8 Flash (fast)" }, { id: "gemini-4-argon", name: "Gemini 4 Argon (most capable)" }],
    maker: (m) => `${m} (Google)`, keyUrl: "https://aistudio.google.com/apikey", keyHint: "Paste your Gemini API key",
    privacy: "The key stays in this browser. The key and your files are sent only to Google. On the free allowance, Google may use what you send to improve its products, so use a paid key for unpublished results.",
  },
  {
    id: "openrouter", name: "OpenRouter key", summary: "Automatic. One key for models from many companies.",
    models: [{ id: "openrouter/auto", name: "Chosen for you (openrouter/auto)" }],
    maker: (m) => (m === "openrouter/auto" ? "[AUTHOR: name of the AI model you used]" : `${m} (through OpenRouter)`), keyUrl: "https://openrouter.ai/settings/keys", keyHint: "sk-or-...",
    privacy: "The key stays in this browser. The key and your files are sent to OpenRouter, which passes the files to the company that runs the model.",
  },
];

export const provider = (id: ProviderId): Provider => PROVIDERS.find((p) => p.id === id)!;
export const aiName = (c: Connection) => provider(c.provider).maker(c.model);

/** Models the key can use now, so the app keeps up as companies release and retire them. */
export async function listModels(id: ProviderId, apiKey: string, signal: AbortSignal): Promise<Model[]> {
  const get = async (url: string, headers: Record<string, string>) => {
    const res = await fetch(url, { headers, signal });
    if (!res.ok) throw new Error(String(res.status));
    return res.json();
  };
  const other = /image|audio|video|realtime|transcribe|tts|live|embed|moderation|cyber|search|robotics|computer/i;
  if (id === "openai") {
    const { data } = await get("https://api.openai.com/v1/models", { Authorization: `Bearer ${apiKey}` }) as { data: { id: string; created: number }[] };
    return data.filter((m) => /^(gpt-[5-9]|o\d)/.test(m.id) && !other.test(m.id)).sort((a, b) => b.created - a.created).map((m) => ({ id: m.id, name: m.id }));
  }
  if (id === "google") {
    const { models } = await get("https://generativelanguage.googleapis.com/v1beta/models?pageSize=1000", { "x-goog-api-key": apiKey }) as { models: { name: string; displayName?: string; supportedGenerationMethods?: string[] }[] };
    return models.map((m) => ({ ...m, id: m.name.replace("models/", "") })).filter((m) => /^gemini/.test(m.id) && !other.test(m.id) && m.supportedGenerationMethods?.includes("generateContent")).map((m) => ({ id: m.id, name: m.displayName ?? m.id }));
  }
  if (id === "openrouter") {
    const { data } = await get("https://openrouter.ai/api/v1/models", {}) as { data: { id: string; name: string; architecture?: { output_modalities?: string[] } }[] };
    return data.filter((m) => m.architecture?.output_modalities?.includes("text") ?? true).map((m) => ({ id: m.id, name: m.name })).sort((a, b) => a.name.localeCompare(b.name));
  }
  return [];
}
