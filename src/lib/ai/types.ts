export type ProviderId = "chat" | "anthropic" | "openai" | "google" | "openrouter";

export type Part =
  | { type: "text"; text: string; /** The material sent again with later requests ends here. */ endOfMaterial?: boolean }
  | { type: "pdf"; name: string; data: string }
  | { type: "image"; name: string; mediaType: string; data: string };

/** One request, written once and sent by whichever AI the person uses. */
export interface AiRequest {
  /** Shown to the person when they carry the request to their own AI chat. */
  task: string;
  system: string;
  parts: Part[];
  /** Set when the answer must be JSON of this shape. */
  schema?: Record<string, unknown>;
  webSearch?: boolean;
  careful?: boolean;
}

/** Puts a request in front of the person, and resolves with the answer they paste back. */
export type Handoff = (request: AiRequest, check: (answer: string) => void, signal?: AbortSignal) => Promise<string>;

export interface Connection { provider: ProviderId; apiKey: string; model: string; handoff: Handoff }
export interface SendOptions { signal?: AbortSignal; onText?: (textSoFar: string) => void }
export type Send = (c: Connection, request: AiRequest, options: SendOptions) => Promise<string>;

/** An error whose message is already written for the person using the app. */
export class AiError extends Error {}

export const DECLINED = "The AI declined to work on this material. If the topic is sensitive, describe it differently in your notes, or use another AI.";
export const CUT_OFF = "The answer was cut off because it ran too long. Lower the target length, or choose another model in Settings.";
export const INCOMPLETE = "The AI's answer came back incomplete. Try again.";

export const jsonInstruction = (schema: Record<string, unknown>) =>
  `Answer with one JSON object in a \`\`\`json code block and nothing else. Use straight double quotes. It must match this JSON Schema:\n${JSON.stringify(schema)}`;
