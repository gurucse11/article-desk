// Writes an article through each AI other than Claude's API: a chat by copy and paste, OpenAI, Google and OpenRouter.
// The companies are replaced by canned answers in their own formats. Run `npm run build` first.
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { preview } from "vite";
import { article, cors, found, makeFiles, mockCrossref, plan } from "./support.mjs";

const shots = "tests/shots/providers";
mkdirSync(shots, { recursive: true });
const server = await preview({ preview: { port: 4189, strictPort: true } });
const url = "http://localhost:4189/";
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH });
await makeFiles(browser, shots);

const pieces = (s) => s.match(/[\s\S]{1,300}/g);
const sse = (events) => events.map((e) => `data: ${typeof e === "string" ? e : JSON.stringify(e)}\n\n`).join("");
const answerFor = (raw) => (raw.includes("title_options") ? JSON.stringify(plan) : raw.includes("paper_deadline") ? JSON.stringify(found) : article);
const fenced = (s, lang) => `Here you go:\n\n\`\`\`${lang}\n${s}\n\`\`\`\n\nHope this helps!`;

async function open(problems) {
  const context = await browser.newContext({ viewport: { width: 1300, height: 900 }, permissions: ["clipboard-read", "clipboard-write"] });
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  page.on("pageerror", (e) => problems.push(String(e)));
  await mockCrossref(page);
  await page.goto(url);
  await page.locator('input[type="file"]').first().setInputFiles(`${shots}/base.pdf`);
  await page.getByText("base.pdf", { exact: true }).waitFor();
  await page.locator('input[type="file"]').setInputFiles(["tests/fixtures/results.xlsx", `${shots}/graph.png`]);
  await page.getByText("graph.png", { exact: true }).waitFor();
  return page;
}

async function throughKey({ name, key, host, models, stream, badKey, inspect, expectModel }) {
  const problems = [];
  const page = await open(problems);
  const bodies = [];
  let reject = true;
  await page.route(host, async (route) => {
    const request = route.request();
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers: { ...cors, "access-control-allow-headers": request.headers()["access-control-request-headers"] ?? "*" } });
    if (request.method() === "GET") return route.fulfill({ headers: cors, json: models });
    if (reject) { reject = false; return route.fulfill({ headers: cors, ...badKey }); }
    const raw = request.postData();
    bodies.push({ url: request.url(), raw, json: JSON.parse(raw) });
    return route.fulfill({ headers: { ...cors, "content-type": "text/event-stream" }, body: stream(answerFor(raw), raw) });
  });
  await page.getByRole("button", { name: "Choose your AI" }).click();
  await page.getByRole("radio", { name: new RegExp(name) }).check();
  await page.getByLabel("API key", { exact: true }).fill(key);
  await page.locator("dialog option", { hasText: expectModel }).waitFor({ state: "attached" });
  await page.screenshot({ path: `${shots}/settings-${name.split(" ")[0]}.png` });
  await page.getByRole("button", { name: "Save settings" }).click();
  await page.getByRole("button", { name: "Make a plan" }).click();
  await page.getByText(/didn't accept this API key/).waitFor();
  await page.getByRole("button", { name: "Make a plan" }).click();
  await page.getByText("Which dataset split did you use?").waitFor().catch(async (e) => { throw new Error(`${name}: ${(await page.getByRole("alert").allTextContents()).join(" ") || "no error was shown"}`, { cause: e }); });
  await page.getByRole("button", { name: "Write the article" }).click();
  await page.getByRole("heading", { name: "References" }).waitFor();
  await page.getByRole("link", { name: "Find conferences" }).click();
  await page.getByLabel("Department", { exact: true }).selectOption("civil");
  await page.getByRole("button", { name: "Search the web for more" }).click();
  await page.getByText("TCE 2027").waitFor();
  assert.equal(bodies.length, 3);
  assert.ok(bodies[0].raw.includes("Proposed\\t94.27"), "Excel cells are sent as text");
  assert.ok(!bodies[1].raw.includes("saying that Claude"), "the declaration names the AI that was used");
  inspect(bodies);
  assert.deepEqual(problems, []);
  console.log(`ok  ${name}`);
}

async function throughChat() {
  const problems = [];
  const page = await open(problems);
  await page.getByRole("button", { name: "Make a plan" }).click(); // opens settings, with the chat already chosen
  await page.screenshot({ path: `${shots}/settings-chat.png` });
  await page.getByRole("button", { name: "Save settings" }).click();
  await page.getByRole("button", { name: "Make a plan" }).click();
  await page.getByRole("heading", { name: "Plan the article with ChatGPT" }).waitFor();
  await page.getByRole("button", { name: "Copy instructions" }).click();
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  assert.ok(copied.includes("Proposed\t94.27") && copied.includes("title_options") && copied.includes("attached file: base.pdf"));
  assert.deepEqual(await page.locator(".handoff li li").allTextContents(), ["base.pdf", "graph.png"]);
  const box = page.getByLabel(/paste it here/);
  await box.fill('{ "title_options": ["A');
  await page.getByRole("button", { name: "Use this answer" }).click();
  await page.getByText(/isn't the complete answer/).waitFor();
  await page.screenshot({ path: `${shots}/chat.png` });

  // A phone may close the page while the person is in the other app. The files must still be there.
  await page.reload();
  await page.getByText("graph.png", { exact: true }).waitFor();
  await page.getByRole("button", { name: "Make a plan" }).click();
  await box.fill(fenced(JSON.stringify(plan, null, 2), "json"));
  await page.getByRole("button", { name: "Use this answer" }).click();
  await page.getByText("Which dataset split did you use?").waitFor();

  await page.getByRole("button", { name: "Write the article" }).click();
  await box.fill(article.replace(/^#+ /gm, ""));
  await page.getByRole("button", { name: "Use this answer" }).click();
  await page.getByText(/lost its headings/).waitFor();
  const cut = article.indexOf("## Results");
  await box.fill(`${fenced(article.slice(0, cut), "markdown")}\n${fenced(article.slice(cut), "markdown")}`);
  await page.getByRole("button", { name: "Use this answer" }).click();
  await page.getByRole("heading", { name: "References" }).waitFor();
  assert.equal(await page.locator(".sheet table").count(), 1);
  assert.equal(await page.getByText("Hope this helps").count(), 0);

  await page.getByLabel("Ask for a change").fill("Shorten it");
  await page.getByRole("button", { name: "Revise the article" }).click();
  await page.getByRole("button", { name: "Cancel" }).last().click();
  await page.getByRole("heading", { name: "References" }).waitFor();
  assert.equal(await page.getByRole("alert").count(), 0, "cancelling is not an error");

  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("button", { name: "Write the article again" }).click();
}

const jobs = [
  throughChat().then(() => console.log("ok  chat by copy and paste")),
  throughKey({
    name: "OpenAI key", key: "sk-test-aaaaaaaaaaaaaaaaaaaaaa", host: "https://api.openai.com/**", expectModel: "gpt-9-test",
    models: { data: [{ id: "gpt-9-test", created: 2 }, { id: "gpt-image-9", created: 3 }] },
    badKey: { status: 401, json: { error: { message: "Incorrect API key provided", code: "invalid_api_key" } } },
    stream: (answer, raw) => sse([...pieces(raw.includes("web_search") ? fenced(answer, "json") : answer).map((delta) => ({ type: "response.output_text.delta", delta })), { type: "response.completed", response: { status: "completed" } }]),
    inspect: ([p, w, s]) => {
      assert.equal(p.json.text.format.type, "json_schema");
      assert.equal(p.json.store, false);
      assert.deepEqual(p.json.input[0].content.map((x) => x.type).filter((t) => t !== "input_text"), ["input_file", "input_image"]);
      assert.ok(w.raw.includes("gpt-6.2-sol (OpenAI) was used"));
      assert.equal(s.json.tools[0].type, "web_search");
    },
  }),
  throughKey({
    name: "Gemini key", key: "AIza-test-aaaaaaaaaaaaaaaaaaaa", host: "https://generativelanguage.googleapis.com/**", expectModel: "Gemini Test",
    models: { models: [{ name: "models/gemini-9-test", displayName: "Gemini Test", supportedGenerationMethods: ["generateContent"] }] },
    badKey: { status: 400, json: { error: { code: 400, message: "API key not valid. Please pass a valid API key.", status: "INVALID_ARGUMENT" } } },
    stream: (answer) => sse([...pieces(answer).map((text) => ({ candidates: [{ content: { role: "model", parts: [{ text }] } }] })), { candidates: [{ content: { role: "model", parts: [{ text: "" }] }, finishReason: "STOP" }] }]),
    inspect: ([p, , s]) => {
      assert.equal(p.json.generationConfig.responseMimeType, "application/json");
      assert.equal(p.json.contents[0].parts.filter((x) => x.inlineData).length, 2);
      assert.ok(p.json.systemInstruction);
      assert.ok(s.json.tools[0].googleSearch);
    },
  }),
  throughKey({
    name: "OpenRouter key", key: "sk-or-test-aaaaaaaaaaaaaaaaaa", host: "https://openrouter.ai/**", expectModel: "Test Model",
    models: { data: [{ id: "test/model", name: "Test Model", architecture: { output_modalities: ["text"] } }] },
    badKey: { status: 401, json: { error: { code: 401, message: "User not found." } } },
    stream: (answer) => `: OPENROUTER PROCESSING\n\n${sse([...pieces(answer).map((content) => ({ choices: [{ delta: { content } }] })), { choices: [{ delta: {}, finish_reason: "stop" }] }, "[DONE]"])}`,
    inspect: ([p, , s]) => {
      assert.deepEqual(p.json.messages[1].content.map((x) => x.type).filter((t) => t !== "text"), ["file", "image_url"]);
      assert.equal(s.json.tools[0].type, "openrouter:web_search");
    },
  }),
];
const failed = (await Promise.allSettled(jobs)).filter((r) => r.status === "rejected");
await browser.close();
await server.close();
for (const f of failed) console.error(f.reason);
process.exit(failed.length ? 1 : 0);
