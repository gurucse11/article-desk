import { jsonInstruction, type AiRequest } from "./types";

/** The whole request as one message for any AI chat. PDFs and images are named, for the person to attach. */
export function toChatMessage(request: AiRequest): { message: string; attachments: string[] } {
  const attachments = request.parts.flatMap((p) => (p.type === "text" ? [] : [p.name]));
  const body = request.parts.map((p) => (p.type === "text" ? p.text : `(See the attached file: ${p.name})`)).join("\n\n");
  const answer = request.schema
    ? jsonInstruction(request.schema)
    : "Put the entire article, as plain Markdown source, inside one ```markdown code block so that the formatting survives copying. Don't use a canvas or a separate document. If you run out of room, stop at the end of a paragraph, and when I say \"continue\", carry on in a new code block from exactly where you stopped.";
  return { message: `${request.system}\n\n---\n\n${body}\n\n---\n\n${answer}`, attachments };
}

/** The contents of the code blocks in an answer, joined. Text without code blocks is returned as it is. */
export function unwrap(answer: string): string {
  const text = answer.replace(/\r\n/g, "\n").trim();
  const blocks = [...text.matchAll(/^[ \t]*```[a-z]*[ \t]*\n([\s\S]*?)(?:\n[ \t]*```[ \t]*$|$(?![\s\S]))/gim)].map((m) => m[1].trim());
  return blocks.length ? blocks.join("\n\n") : text;
}

export function parseJson(answer: string): unknown {
  const text = unwrap(answer);
  const body = text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1);
  return JSON.parse(body);
}
