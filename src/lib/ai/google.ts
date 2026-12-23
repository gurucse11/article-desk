import { GoogleGenAI, type Part as GooglePart } from "@google/genai";
import { AiError, CUT_OFF, DECLINED, INCOMPLETE, jsonInstruction, type Part, type Send } from "./types";

const block = (p: Part): GooglePart => {
  if (p.type === "text") return { text: p.text };
  return { inlineData: { mimeType: p.type === "pdf" ? "application/pdf" : p.mediaType, data: p.data } };
};

export const send: Send = async (c, request, { signal, onText }) => {
  const client = new GoogleGenAI({ apiKey: c.apiKey });
  const parts = request.parts.map(block);
  // Only some models accept a schema together with search, so a search asks for its JSON in words.
  const strict = request.schema && !request.webSearch;
  if (request.schema && !strict) parts.push({ text: jsonInstruction(request.schema) });
  const stream = await client.models.generateContentStream({
    model: c.model,
    contents: [{ role: "user", parts }],
    config: {
      systemInstruction: request.system,
      maxOutputTokens: 65536,
      abortSignal: signal,
      ...(strict ? { responseMimeType: "application/json", responseJsonSchema: request.schema } : {}),
      ...(request.webSearch ? { tools: [{ googleSearch: {} }] } : {}),
    },
  });
  let text = "";
  let finish: string | undefined;
  for await (const chunk of stream) {
    if (chunk.promptFeedback?.blockReason) throw new AiError(DECLINED);
    if (chunk.text) { text += chunk.text; onText?.(text); }
    finish = chunk.candidates?.[0]?.finishReason ?? finish;
  }
  if (finish === "STOP" && text) return text;
  if (finish === "MAX_TOKENS") throw new AiError(CUT_OFF);
  if (finish === "RECITATION") throw new AiError("Gemini stopped because its text was too close to something already published. Try again, or use another model.");
  throw new AiError(finish && finish !== "STOP" ? DECLINED : INCOMPLETE);
};
