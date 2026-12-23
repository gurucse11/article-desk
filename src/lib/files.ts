import type { Material } from "./types";

const IMAGE_TYPES = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp", gif: "image/gif" } as const;
/** The Claude API accepts requests up to 32 MB, and base64 adds a third. */
export const MAX_TOTAL_BYTES = 22 * 1024 * 1024;

export const PAPER_TYPES = ".pdf,.docx,.txt,.md";
export const RESULT_TYPES = ".csv,.tsv,.xlsx,.pdf,.docx,.txt,.md,.json,.png,.jpg,.jpeg,.webp,.gif";

export async function readFile(file: File): Promise<Material> {
  const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
  const base = { id: crypto.randomUUID(), name: file.name };
  if (ext in IMAGE_TYPES) {
    return { ...base, kind: "image", text: "", data: await toBase64(file), mediaType: IMAGE_TYPES[ext as keyof typeof IMAGE_TYPES] };
  }
  if (ext === "pdf") {
    return { ...base, kind: "pdf", text: await pdfText(file), data: await toBase64(file), mediaType: "application/pdf" };
  }
  let text: string;
  if (ext === "docx") {
    const mammoth = await import("mammoth");
    text = (await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() })).value;
  } else if (ext === "xlsx") {
    text = await sheetText(file);
  } else if (["csv", "tsv", "txt", "md", "json"].includes(ext)) {
    text = await file.text();
  } else {
    throw new Error(`${file.name} is a .${ext} file, which can't be read here. Save it as PDF, Word (.docx), Excel (.xlsx) or CSV and add it again.`);
  }
  if (!text.trim()) throw new Error(`${file.name} has no readable text in it.`);
  return { ...base, kind: "text", text };
}

async function sheetText(file: File): Promise<string> {
  const { default: readSheets } = await import("read-excel-file/browser");
  const sheets = await readSheets(file);
  return sheets
    .map(({ sheet, data }) => {
      const rows = data.map((row) => row.map((cell) => (cell instanceof Date ? cell.toISOString().slice(0, 10) : String(cell ?? ""))).join("\t"));
      return `Sheet: ${sheet}\n${rows.join("\n")}`;
    })
    .join("\n\n");
}

async function pdfText(file: File): Promise<string> {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
  const doc = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise;
  const pages: string[] = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const content = await (await doc.getPage(i)).getTextContent();
    pages.push(content.items.map((item) => ("str" in item ? item.str + (item.hasEOL ? "\n" : " ") : "")).join(""));
  }
  return pages.join("\n\n");
}

async function toBase64(file: File): Promise<string> {
  const url = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(new Error(`${file.name} couldn't be read. Try adding it again.`));
    reader.readAsDataURL(file);
  });
  return url.slice(url.indexOf(",") + 1);
}
