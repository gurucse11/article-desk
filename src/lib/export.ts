import type { Token, Tokens } from "marked";
import type { Details, Material, Reference } from "./types";
import { figureData, markdown } from "./markdown";
import { formatReference, numberCitations } from "./references";

export interface ExportInput { article: string; references: Reference[]; results: Material[]; details: Details }

const unescape = (s: string) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&");
const authorLines = (d: Details) => d.authors.split("\n").map((l) => l.trim()).filter(Boolean);

function prepare({ article, references }: ExportInput) {
  const { text, cited } = numberCitations(article, references);
  const tokens = markdown.lexer(text);
  const i = tokens.findIndex((t) => t.type === "heading" && t.depth === 1);
  const title = i >= 0 ? unescape((tokens[i] as Tokens.Heading).text) : "Untitled article";
  return { title, body: tokens.filter((_, n) => n !== i), cited };
}

export function toMarkdown(input: ExportInput): string {
  const { text, cited } = numberCitations(input.article, input.references);
  const authors = authorLines(input.details);
  const withAuthors = authors.length ? text.replace(/^(# .+)$/m, (h) => `${h}\n\n${authors.join("  \n")}`) : text;
  return `${withAuthors.trim()}\n\n## References\n\n${cited.map((r, i) => `[${i + 1}] ${formatReference(r)}`).join("\n\n")}\n`;
}

/* LaTeX */

const TEX: Record<string, string> = { "\\": "\\textbackslash{}", "{": "\\{", "}": "\\}", $: "\\$", "&": "\\&", "#": "\\#", _: "\\_", "%": "\\%", "~": "\\textasciitilde{}", "^": "\\textasciicircum{}", "±": "$\\pm$", "×": "$\\times$", "≤": "$\\leq$", "≥": "$\\geq$", "−": "$-$", "≈": "$\\approx$", "–": "--", "—": "---", "“": "``", "”": "''", "’": "'", "‘": "`", "°": "$^\\circ$" };
const tex = (s: string) => unescape(s).replace(/[\\{}$&#_%~^±×≤≥−≈–—“”’‘°]/g, (c) => TEX[c]);

function texInline(tokens: Token[] | undefined): string {
  return (tokens ?? []).map((t): string => {
    switch (t.type) {
      case "strong": return `\\textbf{${texInline(t.tokens)}}`;
      case "em": return `\\textit{${texInline(t.tokens)}}`;
      case "codespan": return `\\texttt{${tex(t.text)}}`;
      case "inlineKatex": return `$${t.text}$`;
      case "blockKatex": return `\\[${t.text}\\]`;
      case "br": return "\\\\ ";
      case "link": return texInline(t.tokens);
      default: return "tokens" in t && t.tokens ? texInline(t.tokens) : texCite(tex("text" in t ? t.text : t.raw));
    }
  }).join("");
}
const texCite = (s: string) => s.replace(/\[(\d+(?:, \d+)*)\]/g, (_, n: string) => `\\cite{${n.split(", ").map((x) => `ref${x}`).join(",")}}`);

export function toLatex(input: ExportInput): { source: string; images: { name: string; material: Material }[] } {
  const { title, body, cited } = prepare(input);
  const images: { name: string; material: Material }[] = [];
  const conference = input.details.format === "conference";
  let inAbstract = false;
  let caption = "";
  const out: string[] = [];
  const closeAbstract = () => { if (inAbstract) { out.push("\\end{abstract}"); inAbstract = false; } };
  const block = (t: Token): void => {
    switch (t.type) {
      case "heading": {
        closeAbstract();
        if (/^abstract$/i.test(t.text)) { out.push("\\begin{abstract}"); inAbstract = true; return; }
        const command = t.depth <= 2 ? "section" : t.depth === 3 ? "subsection" : "subsubsection";
        out.push(`\\${command}${/^(declaration|acknowledg)/i.test(t.text) ? "*" : ""}{${texInline(t.tokens)}}`);
        return;
      }
      case "paragraph": {
        const keywords = /^\*\*Keywords:?\*\*:?\s*/i.exec(t.text);
        if (keywords) {
          closeAbstract();
          const list = tex(t.text.slice(keywords[0].length));
          out.push(conference ? `\\begin{IEEEkeywords}\n${list}\n\\end{IEEEkeywords}` : `\\noindent\\textbf{Keywords:} ${list}`);
          return;
        }
        const table = /^\*\*Table \d+\.?\*\*\.?\s*/.exec(t.text);
        if (table) { caption = tex(t.text.slice(table[0].length)); return; }
        const image = t.tokens?.length === 1 && t.tokens[0].type === "image" ? (t.tokens[0] as Tokens.Image) : null;
        if (image) {
          const material = figureData(image.href, input.results);
          if (!material) return;
          const name = `figure${images.length + 1}.${material.mediaType === "image/jpeg" ? "jpg" : material.mediaType!.split("/")[1]}`;
          images.push({ name, material });
          out.push(`\\begin{figure}[htbp]\n\\centering\n\\includegraphics[width=\\linewidth]{${name}}\n\\caption{${tex(image.text.replace(/^Fig(?:ure)?\.?\s*\d+\.?\s*/i, ""))}}\n\\end{figure}`);
          return;
        }
        out.push(texInline(t.tokens));
        return;
      }
      case "table": {
        const table = t as Tokens.Table;
        const row = (cells: Tokens.TableCell[]) => cells.map((c) => texInline(c.tokens)).join(" & ") + " \\\\";
        out.push(`\\begin{table}[htbp]\n\\centering\n\\caption{${caption}}\n\\resizebox{\\ifdim\\width>\\linewidth\\linewidth\\else\\width\\fi}{!}{%\n\\begin{tabular}{${"l".repeat(table.header.length)}}\n\\hline\n${row(table.header)}\n\\hline\n${table.rows.map(row).join("\n")}\n\\hline\n\\end{tabular}}\n\\end{table}`);
        caption = "";
        return;
      }
      case "list": {
        const env = t.ordered ? "enumerate" : "itemize";
        out.push(`\\begin{${env}}\n${(t as Tokens.List).items.map((i) => `\\item ${texInline(i.tokens)}`).join("\n")}\n\\end{${env}}`);
        return;
      }
      case "blockKatex": out.push(`\\[${t.text}\\]`); return;
      case "code": out.push(`\\begin{verbatim}\n${t.text}\n\\end{verbatim}`); return;
      case "blockquote": out.push("\\begin{quote}"); t.tokens?.forEach(block); out.push("\\end{quote}"); return;
      case "space": case "hr": return;
      default: out.push(texInline([t]));
    }
  };
  body.forEach(block);
  closeAbstract();
  const authors = authorLines(input.details).map(tex);
  const author = conference ? `\\IEEEauthorblockN{${authors[0] ?? "Author names"}}${authors.length > 1 ? `\n\\IEEEauthorblockA{${authors.slice(1).join("\\\\ ")}}` : ""}` : authors.join("\\\\ ") || "Author names";
  const source = `\\documentclass${conference ? "[conference]{IEEEtran}" : "[11pt]{article}"}
\\usepackage{iftex}
\\ifPDFTeX\\usepackage[T1]{fontenc}\\usepackage[utf8]{inputenc}\\else\\usepackage{fontspec}\\fi
\\usepackage{amsmath,amssymb,graphicx}
\\begin{document}
\\title{${tex(title)}}
\\author{${author}}
\\maketitle
${out.join("\n\n")}

\\begin{thebibliography}{${Math.max(cited.length, 9)}}
${cited.map((r, i) => `\\bibitem{ref${i + 1}} ${tex(formatReference(r))}`).join("\n")}
\\end{thebibliography}
\\end{document}
`;
  return { source, images };
}

/* Word */

export async function toDocx(input: ExportInput): Promise<Blob> {
  const { AlignmentType, BorderStyle, Document, HeadingLevel, ImageRun, LevelFormat, Packer, Paragraph, Table, TableCell, TableRow, TextRun, WidthType } = await import("docx");
  type Style = { bold?: boolean; italics?: boolean; font?: string };
  const inline = (tokens: Token[] | undefined, style: Style = {}): InstanceType<typeof TextRun>[] =>
    (tokens ?? []).flatMap((t) => {
      switch (t.type) {
        case "strong": return inline(t.tokens, { ...style, bold: true });
        case "em": return inline(t.tokens, { ...style, italics: true });
        case "codespan": return [new TextRun({ ...style, text: unescape(t.text), font: "Consolas" })];
        case "inlineKatex": case "blockKatex": return [new TextRun({ ...style, text: t.text, font: "Cambria Math" })];
        case "br": return [new TextRun({ break: 1 })];
        default: return "tokens" in t && t.tokens ? inline(t.tokens, style) : [new TextRun({ ...style, text: unescape("text" in t ? t.text : t.raw) })];
      }
    });

  const { title, body, cited } = prepare(input);
  const children: (InstanceType<typeof Paragraph> | InstanceType<typeof Table>)[] = [
    new Paragraph({ heading: HeadingLevel.TITLE, alignment: AlignmentType.CENTER, children: [new TextRun(title)] }),
    ...authorLines(input.details).map((l) => new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun(l)] })),
  ];
  let list = 0;
  const line = { style: BorderStyle.SINGLE, size: 6, color: "000000" };
  const none = { style: BorderStyle.NONE, size: 0, color: "FFFFFF" };

  const block = async (t: Token): Promise<void> => {
    switch (t.type) {
      case "heading":
        children.push(new Paragraph({ heading: t.depth <= 2 ? HeadingLevel.HEADING_1 : t.depth === 3 ? HeadingLevel.HEADING_2 : HeadingLevel.HEADING_3, children: inline(t.tokens) }));
        return;
      case "paragraph": {
        const image = t.tokens?.length === 1 && t.tokens[0].type === "image" ? (t.tokens[0] as Tokens.Image) : null;
        if (image) {
          const material = figureData(image.href, input.results);
          if (material) {
            const { blob, width, height, type } = await imageForWord(material);
            children.push(new Paragraph({ alignment: AlignmentType.CENTER, keepNext: true, children: [new ImageRun({ type, data: await blob.arrayBuffer(), transformation: { width, height } })] }));
          }
          children.push(new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 200 }, children: [new TextRun({ text: unescape(image.text), size: 18 })] }));
          return;
        }
        const isCaption = /^\*\*Table \d+/.test(t.text);
        children.push(new Paragraph({ children: inline(t.tokens), keepNext: isCaption, alignment: isCaption ? AlignmentType.CENTER : AlignmentType.JUSTIFIED, spacing: { after: isCaption ? 80 : 140 } }));
        return;
      }
      case "table": {
        const table = t as Tokens.Table;
        const row = (cells: Tokens.TableCell[], header: boolean, last: boolean) => new TableRow({
          tableHeader: header,
          cantSplit: true,
          children: cells.map((c) => new TableCell({
            margins: { top: 50, bottom: 50, left: 90, right: 90 },
            borders: { top: header ? line : none, bottom: header || last ? line : none, left: none, right: none },
            children: [new Paragraph({ children: inline(c.tokens, header ? { bold: true } : {}) })],
          })),
        });
        children.push(new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, rows: [row(table.header, true, false), ...table.rows.map((r, i) => row(r, false, i === table.rows.length - 1))] }));
        children.push(new Paragraph({ children: [] }));
        return;
      }
      case "list": {
        const items = (t as Tokens.List).items;
        if (t.ordered) list++;
        for (const item of items) children.push(new Paragraph({ children: inline(item.tokens), ...(t.ordered ? { numbering: { reference: "ordered", level: 0, instance: list } } : { bullet: { level: 0 } }) }));
        return;
      }
      case "blockKatex": children.push(new Paragraph({ alignment: AlignmentType.CENTER, children: inline([t]) })); return;
      case "blockquote": for (const inner of t.tokens ?? []) await block(inner); return;
      case "space": case "hr": return;
      default: children.push(new Paragraph({ children: inline([t]) }));
    }
  };
  for (const t of body) await block(t);
  children.push(new Paragraph({ heading: HeadingLevel.HEADING_1, children: [new TextRun("References")] }));
  cited.forEach((r, i) => children.push(new Paragraph({ indent: { left: 400, hanging: 400 }, spacing: { after: 60 }, children: [new TextRun({ text: `[${i + 1}] ${formatReference(r)}`, size: 18 })] })));

  const heading = (size: number) => ({ run: { font: "Times New Roman", bold: true, size, color: "000000" }, paragraph: { spacing: { before: 240, after: 100 }, keepNext: true } });
  return Packer.toBlob(new Document({
    title,
    styles: { default: { document: { run: { font: "Times New Roman", size: 22 } }, title: { run: { font: "Times New Roman", bold: true, size: 36, color: "000000" }, paragraph: { spacing: { after: 160 } } }, heading1: heading(26), heading2: heading(23), heading3: heading(22) } },
    numbering: { config: [{ reference: "ordered", levels: [{ level: 0, format: LevelFormat.DECIMAL, text: "%1.", alignment: AlignmentType.START, style: { paragraph: { indent: { left: 720, hanging: 360 } } } }] }] },
    sections: [{ properties: {}, children }],
  }));
}

/** Word can't show WebP, so every image but JPEG is redrawn as PNG. */
async function imageForWord(m: Material) {
  const source = await (await fetch(`data:${m.mediaType};base64,${m.data}`)).blob();
  const bitmap = await createImageBitmap(source);
  const scale = Math.min(1, 560 / bitmap.width, 640 / bitmap.height);
  const size = { width: Math.round(bitmap.width * scale), height: Math.round(bitmap.height * scale) };
  if (m.mediaType === "image/jpeg") return { blob: source, type: "jpg" as const, ...size };
  const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0);
  return { blob: await canvas.convertToBlob({ type: "image/png" }), type: "png" as const, ...size };
}

export function download(name: string, content: Blob | string) {
  const url = URL.createObjectURL(typeof content === "string" ? new Blob([content], { type: "text/plain;charset=utf-8" }) : content);
  const a = Object.assign(document.createElement("a"), { href: url, download: name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
