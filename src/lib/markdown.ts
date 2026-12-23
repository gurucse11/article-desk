import { Marked } from "marked";
import markedKatex from "marked-katex-extension";
import DOMPurify from "dompurify";
import type { Material } from "./types";

export const markdown = new Marked(markedKatex({ throwOnError: false }));

export const figureData = (href: string, results: Material[]): Material | undefined => {
  const n = /^figure:(\d+)$/.exec(href)?.[1];
  return n ? results.filter((r) => r.kind === "image")[Number(n) - 1] : undefined;
};

export function toHtml(article: string, results: Material[]): string {
  const withImages = article.replace(/!\[([^\]]*)\]\((figure:\d+)\)/g, (_, caption: string, href: string) => {
    const image = figureData(href, results);
    const text = caption.replace(/[<>&"]/g, (c) => `&#${c.charCodeAt(0)};`);
    return image ? `\n\n<figure><img src="data:${image.mediaType};base64,${image.data}" alt="${text}"><figcaption>${text}</figcaption></figure>\n\n` : `[AUTHOR: image missing for "${text}"]`;
  });
  return DOMPurify.sanitize(markdown.parse(withImages, { async: false }));
}
