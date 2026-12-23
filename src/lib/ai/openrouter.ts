import { AiError, CUT_OFF, DECLINED, INCOMPLETE, jsonInstruction, type Part, type Send } from "./types";

const block = (p: Part) => {
  if (p.type === "pdf") return { type: "file", file: { filename: p.name, file_data: `data:application/pdf;base64,${p.data}` } };
  if (p.type === "image") return { type: "image_url", image_url: { url: `data:${p.mediaType};base64,${p.data}` } };
  return { type: "text", text: p.text };
};

interface Chunk { error?: { code?: number; message?: string }; choices?: { delta?: { content?: string | null }; finish_reason?: string | null; error?: { code?: number; message?: string } }[] }

export const send: Send = async (c, request, { signal, onText }) => {
  const content = request.parts.map(block);
  // Many models here can't enforce a schema, so the JSON is always asked for in words.
  if (request.schema) content.push({ type: "text", text: jsonInstruction(request.schema) });
  const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    signal,
    headers: { Authorization: `Bearer ${c.apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: c.model,
      stream: true,
      messages: [{ role: "system", content: request.system }, { role: "user", content }],
      ...(request.webSearch ? { tools: [{ type: "openrouter:web_search" }] } : {}),
    }),
  });
  if (!res.ok || !res.body) {
    const detail = (await res.json().catch(() => null)) as Chunk | null;
    throw Object.assign(new Error(detail?.error?.message ?? res.statusText), { status: res.status });
  }
  let text = "";
  let finish: string | null | undefined;
  let buffer = "";
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  for (;;) {
    const { done, value } = await reader.read();
    buffer += value ?? "";
    const lines = buffer.split(/\r?\n/);
    buffer = done ? "" : lines.pop()!;
    for (const line of lines) {
      if (!line.startsWith("data:") || line.includes("[DONE]")) continue; // the rest are keep-alive comments
      const chunk = JSON.parse(line.slice(5)) as Chunk;
      const error = chunk.error ?? chunk.choices?.[0]?.error;
      if (error) throw Object.assign(new Error(error.message ?? "no details were given"), { status: error.code });
      const choice = chunk.choices?.[0];
      if (choice?.delta?.content) { text += choice.delta.content; onText?.(text); }
      finish = choice?.finish_reason ?? finish;
    }
    if (done) break;
  }
  if (finish === "length") throw new AiError(CUT_OFF);
  if (finish === "content_filter") throw new AiError(DECLINED);
  if (finish !== "stop" || !text) throw new AiError(INCOMPLETE);
  return text;
};
