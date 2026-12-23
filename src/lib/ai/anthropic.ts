import Anthropic from "@anthropic-ai/sdk";
import { AiError, CUT_OFF, DECLINED, INCOMPLETE, type Part, type Send } from "./types";

type Block = Anthropic.Beta.Messages.BetaContentBlockParam;

const block = (p: Part): Block => {
  if (p.type === "pdf") return { type: "document", title: p.name, source: { type: "base64", media_type: "application/pdf", data: p.data } };
  if (p.type === "image") return { type: "image", source: { type: "base64", media_type: p.mediaType as "image/png", data: p.data } };
  return { type: "text", text: p.text, ...(p.endOfMaterial ? { cache_control: { type: "ephemeral" as const } } : {}) };
};

export const send: Send = async (c, request, { signal, onText }) => {
  const client = new Anthropic({ apiKey: c.apiKey, dangerouslyAllowBrowser: true });
  const messages: Anthropic.Beta.Messages.BetaMessageParam[] = [{ role: "user", content: request.parts.map(block) }];
  for (let turn = 0; turn < 6; turn++) {
    let text = "";
    const stream = client.beta.messages.stream({
      model: c.model,
      max_tokens: request.schema ? 32000 : 64000,
      system: request.system,
      messages,
      output_config: { effort: request.careful ? "high" : "medium", ...(request.schema ? { format: { type: "json_schema" as const, schema: request.schema } } : {}) },
      ...(request.webSearch ? { tools: [{ type: "web_search_20260318" as const, name: "web_search" as const, max_uses: 10 }] } : {}),
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
    }, { signal });
    stream.on("text", (delta) => onText?.((text += delta)));
    const message = await stream.finalMessage();
    if (message.stop_reason === "pause_turn") {
      messages.push({ role: "assistant", content: message.content });
      continue;
    }
    if (message.stop_reason === "refusal") throw new AiError(DECLINED);
    if (message.stop_reason === "max_tokens") throw new AiError(CUT_OFF);
    if (message.stop_reason !== "end_turn") throw new AiError(INCOMPLETE);
    const texts = message.content.filter((b) => b.type === "text");
    // With a schema the answer is the last text block. Prose can be split over several.
    return request.schema ? (texts.at(-1)?.text ?? "") : texts.map((b) => b.text).join("");
  }
  throw new AiError("The search took too long to finish. Try again with a narrower topic.");
};
