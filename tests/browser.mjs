// Walks through the built app in a real browser. Claude and Crossref are replaced by canned answers,
// so this needs no API key. Run `npm run build` first. Screenshots go to tests/shots.
import assert from "node:assert/strict";
import { mkdirSync, readFileSync } from "node:fs";
import { chromium } from "playwright";
import { preview } from "vite";
import { article, cors, found, makeFiles, mockCrossref, plan } from "./support.mjs";

const shots = "tests/shots";
mkdirSync(shots, { recursive: true });
const server = await preview({ preview: { port: 4188, strictPort: true } });
const url = "http://localhost:4188/";
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH });
const page = await browser.newPage({ viewport: { width: 1440, height: 950 } });
page.setDefaultTimeout(8000);
const problems = [];
page.on("pageerror", (e) => problems.push(String(e)));
page.on("console", (m) => m.type() === "error" && problems.push(m.text()));

await makeFiles(browser, shots);
const requests = [];
let failNext = false;
await page.route("https://api.anthropic.com/**", async (route) => {
  if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
  const body = route.request().postDataJSON();
  requests.push({ body, headers: route.request().headers() });
  if (failNext) {
    failNext = false;
    return route.fulfill({ status: 401, headers: cors, json: { type: "error", error: { type: "authentication_error", message: "invalid x-api-key" } } });
  }
  const schema = body.output_config?.format?.schema;
  const answer = schema?.properties.title_options ? JSON.stringify(plan) : schema?.properties.conferences ? JSON.stringify(found) : article;
  const events = [
    { type: "message_start", message: { id: "msg_1", type: "message", role: "assistant", model: body.model, content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } } },
    { type: "content_block_start", index: 0, content_block: { type: "text", text: "" } },
    ...answer.match(/[\s\S]{1,200}/g).map((text) => ({ type: "content_block_delta", index: 0, delta: { type: "text_delta", text } })),
    { type: "content_block_stop", index: 0 },
    { type: "message_delta", delta: { stop_reason: "end_turn", stop_sequence: null }, usage: { output_tokens: 9 } },
    { type: "message_stop" },
  ];
  await route.fulfill({ headers: { ...cors, "content-type": "text/event-stream" }, body: events.map((e) => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`).join("") });
});
await mockCrossref(page);
const step = async (name, fn) => { await fn(); console.log(`ok  ${name}`); };
const shot = (name, fullPage = false) => page.screenshot({ path: `${shots}/${name}.png`, fullPage });
try {
  await page.goto(url);
  await step("first visit", async () => { await page.getByText("Your article will be written here").waitFor(); await shot("1-start"); });
  await step("upload PDF, Excel and image", async () => {
    await page.locator('input[type="file"]').first().setInputFiles(`${shots}/base.pdf`);
    await page.getByText("base.pdf", { exact: true }).waitFor();
    await page.locator('input[type="file"]').setInputFiles(["tests/fixtures/results.xlsx", `${shots}/graph.png`]);
    await page.getByText("graph.png", { exact: true }).waitFor();
  });
  await step("asks for a key before the first request", async () => {
    await page.getByRole("button", { name: "Make a plan" }).click();
    await page.getByRole("radio", { name: /Claude key/ }).check();
    await page.getByLabel("API key", { exact: true }).fill("sk-ant-test");
    await shot("2-settings");
    await page.getByRole("button", { name: "Save settings" }).click();
    assert.equal(requests.length, 0);
  });
  await step("explains a rejected key", async () => {
    failNext = true;
    await page.getByRole("button", { name: "Make a plan" }).click();
    await page.getByText("Anthropic didn't accept this API key").waitFor();
  });
  await step("plan", async () => {
    await page.getByRole("button", { name: "Make a plan" }).click();
    await page.getByText("Which dataset split did you use?").waitFor();
    const { body } = requests.at(-1);
    const blocks = body.messages[0].content;
    assert.ok(blocks.some((b) => b.type === "document") && blocks.some((b) => b.type === "image"));
    assert.ok(blocks.some((b) => b.text?.includes("Proposed\t94.27")), "Excel cells reach Claude as text");
    await page.getByText("3 references available").click();
    await shot("3-plan", true);
  });
  await step("article with checks", async () => {
    await page.getByRole("button", { name: "Write the article" }).click();
    await page.getByRole("heading", { name: "References" }).waitFor();
    await page.locator("mark.gap").waitFor();
    assert.deepEqual(await page.locator("mark.number").allTextContents(), ["2.85", "17.3"]);
    assert.equal(await page.locator("mark.overlap").count(), 1);
    assert.equal(await page.locator(".bibliography li").count(), 2);
    assert.ok(await page.locator(".sheet .katex").count() >= 2);
    assert.ok(await page.locator(".sheet figure img").evaluate((i) => i.naturalWidth > 0));
    await page.getByRole("button", { name: /17\.3 isn't/ }).click();
    await page.evaluate(() => scrollTo(0, 0));
    await shot("4-article", true);
  });
  await step("downloads", async () => {
    for (const [name, ext] of [["Word", "docx"], ["LaTeX", "tex"], ["Markdown", "md"]]) {
      const [file] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name, exact: true }).click()]);
      await file.saveAs(`${shots}/article.${ext}`);
    }
    assert.equal(readFileSync(`${shots}/article.docx`).subarray(0, 2).toString(), "PK");
    assert.match(readFileSync(`${shots}/article.tex`, "utf8"), /\\cite\{ref1\}/);
  });
  await step("editing clears a flag", async () => {
    await page.getByRole("button", { name: "Edit the text" }).click();
    const editor = page.getByLabel("Article text");
    await editor.fill((await editor.inputValue()).replace("Inference took 17.3 ms per image.", ""));
    await page.getByRole("button", { name: "Show the page" }).click();
    await page.locator("mark.number").first().waitFor();
    assert.deepEqual(await page.locator("mark.number").allTextContents(), ["2.85"]);
  });
  await step("the draft survives a reload and the key is not kept on disk", async () => {
    await page.reload();
    await page.getByRole("heading", { name: "References" }).waitFor();
    await page.getByText("graph.png", { exact: true }).waitFor(); // the added files come back too
    assert.equal(await page.evaluate(() => localStorage.getItem("article-desk.key.anthropic")), null);
  });
  await step("conferences", async () => {
    await page.getByRole("link", { name: "Find conferences" }).click();
    await page.locator(".listing li").first().waitFor();
    await shot("5-conferences");
    await page.getByLabel("Country or city").fill("India");
    assert.ok((await page.locator(".where b").allTextContents()).every((t) => /india/i.test(t)));
    await page.getByLabel("Country or city").fill("");
    await page.getByLabel("Department", { exact: true }).selectOption("civil");
    await page.getByText("EMI 2027").waitFor();
    await page.getByRole("button", { name: "Search the web for more" }).click();
    await page.getByText("TCE 2027").waitFor();
    assert.equal(requests.at(-1).body.tools[0].name, "web_search");
    await shot("6-civil");
    await page.getByLabel("Department", { exact: true }).selectOption("physics");
    await page.getByText("Nothing in the list matches").waitFor();
  });
  await step("phone width has no sideways scroll", async () => {
    await page.setViewportSize({ width: 390, height: 844 });
    for (const hash of ["#conferences", "#write"]) {
      await page.goto(url + hash);
      if (hash === "#conferences") await page.getByLabel("Department", { exact: true }).selectOption("cse");
      await page.waitForTimeout(300);
      await shot(`7-phone-${hash.slice(1)}`);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), hash);
    }
  });
  // The rejected-key step makes the browser log one 401.
  assert.deepEqual(problems.filter((p) => !/401/.test(p)), []);
} catch (e) {
  await shot("failure", true);
  console.error(problems);
  throw e;
} finally {
  await browser.close();
  await server.close();
}
