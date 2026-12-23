export interface Material {
  id: string;
  name: string;
  kind: "pdf" | "image" | "text";
  /** Text of the file. For a PDF, what pdf.js could extract. Empty for an image. */
  text: string;
  /** Base64 payload for PDFs and images, without the data: prefix. */
  data?: string;
  mediaType?: "application/pdf" | "image/png" | "image/jpeg" | "image/webp" | "image/gif";
}

export interface Plan {
  title_options: string[];
  base_paper: { title: string; authors: string[]; year: string; venue: string; doi: string; summary: string; limitations: string[] };
  contribution: string;
  findings: { statement: string; evidence: string }[];
  missing: string[];
  search_queries: string[];
  sections: { heading: string; points: string[] }[];
}

export interface Reference {
  /** Stable key the writer cites, such as R3. */
  key: string;
  title: string;
  authors: string[];
  year: string;
  venue: string;
  volume?: string;
  issue?: string;
  pages?: string;
  doi?: string;
  abstract?: string;
  isBasePaper?: boolean;
  include: boolean;
}

export interface Details {
  authors: string;
  department: string;
  format: "conference" | "journal";
  words: number;
  notes: string;
}

export interface Conference {
  id: string;
  short: string;
  name: string;
  link: string;
  /** ISO dates, or null where the source gives none. */
  start: string | null;
  end: string | null;
  dateText: string;
  place: string;
  departments: string[];
  rank?: string;
  deadlines: { label: string; date: string }[];
  source: string;
  sourceUrl: string;
  note?: string;
}
