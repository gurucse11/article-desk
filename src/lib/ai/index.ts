import { provider } from "./providers";
import { AiError, type AiRequest, type Connection, type ProviderId, type Send, type SendOptions } from "./types";

// Each company's library loads only when it is used.
const SENDERS: Record<Exclude<ProviderId, "chat">, () => Promise<{ send: Send }>> = {
  anthropic: () => import("./anthropic"),
  openai: () => import("./openai"),
  google: () => import("./google"),
  openrouter: () => import("./openrouter"),
};

/** Sends a request to the person's AI and reads the answer with `read`, which throws an AiError if it isn't usable. */
export async function ask<T>(c: Connection, request: AiRequest, read: (answer: string) => T, options: SendOptions = {}): Promise<T> {
  // In a chat, a bad paste is explained in the dialog, so the person can correct it there.
  if (c.provider === "chat") return read(await c.handoff(request, read, options.signal));
  try {
    const { send } = await SENDERS[c.provider]();
    return read(await send(c, request, options));
  } catch (e) {
    if (e instanceof AiError || options.signal?.aborted) throw e;
    throw new AiError(explain(c, e), { cause: e });
  }
}

function explain(c: Connection, e: unknown): string {
  const { status, message = "", type, code } = (e ?? {}) as { status?: number; message?: string; type?: string; code?: string };
  const company = { anthropic: "Anthropic", openai: "OpenAI", google: "Google", openrouter: "OpenRouter", chat: "" }[c.provider];
  if (status === 401 || /API_KEY_INVALID|API key not valid/i.test(message)) return `${company} didn't accept this API key. Check it in Settings.`;
  if (status === 402 || type === "billing_error" || code === "insufficient_quota" || /credit balance|insufficient_quota|insufficient credits/i.test(message)) return `Your ${company} account has no credit left for this. Add some at ${new URL(provider(c.provider).keyUrl!).host}, or use your own AI chat instead.`;
  if (status === 403) return `This API key isn't allowed to use the chosen model. Pick another model in Settings.`;
  if (status === 404) return `The model ${c.model} isn't available to this key. Pick another model in Settings.`;
  if (status === 413) return "The files are too large to send together. Remove some or compress the PDF.";
  if (status === 429) return `${company}'s limit for this key was reached${c.provider === "google" ? ". The free allowance is small, and doesn't include web search" : ""}. Wait a minute and try again, or pick another model in Settings.`;
  if (status === 503 || status === 529 || type === "overloaded_error") return `${company} is overloaded right now. Try again in a few minutes.`;
  if (!status && /fetch|network|connection/i.test(message)) return `Couldn't reach ${company}. Check your internet connection and try again.`;
  return `${company} returned an error: ${message.slice(0, 300) || "no details were given"}`;
}

export const explainError = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong. Try again.");
/** True when the person pressed Stop or Cancel, which needs no message. */
export const wasCancelled = (e: unknown, signal: AbortSignal) => signal.aborted || (e instanceof DOMException && e.name === "AbortError");
export { provider, aiName } from "./providers";
export type { AiRequest, Connection, Handoff, ProviderId } from "./types";
