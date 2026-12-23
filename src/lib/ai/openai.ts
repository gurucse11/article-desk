import OpenAI from "openai";
import { AiError, CUT_OFF, DECLINED, INCOMPLETE, jsonInstruction, type Part, type Send } from "./types";

const block = (p: Part): OpenAI.Responses.ResponseInputContent => {
  if (p.type === "pdf") return { type: "input_file", filename: p.name, file_data: `data:application/pdf;base64,${p.data}` };
  if (p.type === "image") return { type: "input_image", detail: "auto", image_url: `data:${p.mediaType};base64,${p.data}` };
  return { type: "input_text", text: p.text };
};

export const send: Send = async (c, request, { signal, onText }) => {
  const client = new OpenAI({ apiKey: c.apiKey, dangerouslyAllowBrowser: true });
  const content = request.parts.map(block);
  // JSON output and web search don't combine on every model, so a search asks for its JSON in words.
  const strict = request.schema && !request.webSearch;
  if (request.schema && !strict) content.push({ type: "input_text", text: jsonInstruction(request.schema) });
  const stream = await client.responses.create({
    model: c.model,
    instructions: request.system,
    input: [{ role: "user", content }],
    store: false,
    stream: true,
    ...(strict ? { text: { format: { type: "json_schema" as const, name: "answer", strict: true, schema: request.schema! } } } : {}),
    ...(request.webSearch ? { tools: [{ type: "web_search" as const }] } : {}),
  }, { signal });
  let text = "";
  for await (const event of stream) {
    switch (event.type) {
      case "response.output_text.delta": text += event.delta; onText?.(text); break;
      case "response.refusal.done": throw new AiError(DECLINED);
      case "response.incomplete": throw new AiError(event.response.incomplete_details?.reason === "content_filter" ? DECLINED : event.response.incomplete_details?.reason === "max_output_tokens" ? CUT_OFF : INCOMPLETE);
      case "response.failed": throw new AiError(`OpenAI returned an error: ${event.response.error?.message ?? "no details were given"}`);
      case "response.completed": return text;
    }
  }
  throw new AiError(INCOMPLETE);
};
