// Sample material and canned answers shared by the browser tests.
import { writeFileSync } from "node:fs";

export const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*" };
const sentence = "We propose a deep convolutional network that classifies tomato leaf disease from field images with high accuracy. ";

export async function makeFiles(browser, shots) {
  const paper = await browser.newPage();
  await paper.setContent(`<h1>Tomato leaf disease classification with deep networks</h1><p>${sentence}</p><p>${"The network was trained on leaf images collected in open fields and compared with earlier classifiers under identical settings. ".repeat(8)}</p>`);
  writeFileSync(`${shots}/base.pdf`, await paper.pdf());
  await paper.setContent('<body style="margin:0;font:20px sans-serif"><svg width="500" height="280"><rect width="500" height="280" fill="#fff"/><rect x="90" y="60" width="110" height="180" fill="#789"/><rect x="280" y="40" width="110" height="200" fill="#26c"/><text x="105" y="265">Base</text><text x="285" y="265">Proposed</text></svg>');
  await paper.screenshot({ path: `${shots}/graph.png`, clip: { x: 0, y: 0, width: 500, height: 280 } });
  await paper.close();
}

export const plan = {
  title_options: ["A compact network for tomato leaf disease classification", "Smaller networks for leaf disease"],
  base_paper: { title: "Tomato leaf disease classification with deep networks", authors: ["A. Author"], year: "2023", venue: "Test Journal", doi: "", summary: "A CNN.", limitations: ["Large model"] },
  contribution: "A model with 4.86 million parameters that scores higher than the base CNN.",
  findings: [{ statement: "The proposed model reaches 94.27% accuracy.", evidence: "results.xlsx, Metrics, 94.27" }],
  missing: ["Which dataset split did you use?", "How many times was each model trained?"],
  search_queries: ["plant disease classification", "lightweight convolutional networks"],
  sections: [{ heading: "Introduction", points: ["Motivation"] }, { heading: "Results", points: ["Comparison"] }],
};
export const article = `# ${plan.title_options[0]}

## Abstract

Leaf disease lowers tomato yield. A compact network reached 94.27% accuracy with 4.86 million parameters.

**Keywords:** tomato, leaf disease, compact networks, classification

## Introduction

Earlier work used a large model [R1]. Others studied smaller designs [R3]. ${sentence}

## Method

The loss is $L = -\\sum_i y_i \\log p_i$. Images were split into [AUTHOR: train, validation and test proportions].

$$
F_1 = \\frac{2PR}{P + R}
$$

## Results

**Table 1.** Accuracy and size of both models

| Model | Accuracy (%) | F1 | Parameters (M) |
|---|---|---|---|
| Base CNN | 91.42 | 0.9087 | 23.5 |
| **Proposed** | 94.27 | 0.9391 | 4.86 |

![Fig. 1. Accuracy of both models](figure:1)

The gain is 2.85 points. Inference took 17.3 ms per image.

1. Smaller
2. More accurate

## Declaration of AI assistance

Claude (Anthropic) was used to draft the text. The authors reviewed it and take responsibility for the content.
`;
export const found = { conferences: [{ short: "TCE 2027", name: "Test Civil Engineering Conference", link: "https://example.org/tce", start: "2027-08-02", end: "2027-08-04", place: "Chennai, India", paper_deadline: "2027-02-10", organiser: "Test Society", note: "" }] };

export async function mockCrossref(page) {
  await page.route("https://api.crossref.org/**", (route) => {
    const q = new URL(route.request().url()).searchParams.get("query.bibliographic");
    const item = (title, n) => ({ DOI: `10.1000/${n}`, title: [title], author: [{ given: "Test", family: `Author${n}` }], issued: { "date-parts": [[2022]] }, "container-title": ["Test Proceedings"], page: "1-6" });
    return route.fulfill({ headers: cors, json: { message: { items: q === plan.base_paper.title ? [item(plan.base_paper.title, 1)] : [item(`Study of ${q}`, q.length)] } } });
  });
}
