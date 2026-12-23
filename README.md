# Article Desk

A web app for researchers. It does two things:

- **Write an article.** Upload a base paper and your own results. The app plans an article, you check the plan, and it writes a full draft you can edit and download for Word, LaTeX or Markdown.
- **Find conferences.** Pick a department to see upcoming conferences, where they are held, and when papers are due.

It runs entirely on GitHub: the code lives here, GitHub Actions builds it, and GitHub Pages hosts it. There is no server.

## Put it online

1. In this repository, open **Settings > Pages** and set **Source** to **GitHub Actions**. On a free GitHub plan, Pages needs the repository to be public.
2. Open **Actions > Publish** and choose **Run workflow**. The address appears in the finished run.

Every push to `main` publishes again. A daily run also refreshes the conference list.

## Use it

Each person uses their own AI, chosen under **Choose your AI** in the app:

| Choice | How it works | Cost |
|---|---|---|
| **My own AI chat** | Copy the instructions into ChatGPT, Gemini, Claude, Copilot or any other chat, attach the files it names, and paste the answer back | Whatever the person's chat already costs |
| **Claude, OpenAI, Gemini or OpenRouter key** | Automatic | Billed by that company to the key's owner. A chat subscription usually doesn't include it |

A key is kept in that person's browser and sent only to the company it belongs to. Added files are kept in the browser too, until the person chooses **Start over**. Never commit a key to this repository.

Google may use what is sent on its free allowance to improve its products, and some AI chats learn from conversations unless that is turned off. Check this before sharing unpublished results.

## What the checks do

The draft is written under rules that forbid invented data. The app then compares it with your files and marks:

- facts you still need to supply
- numbers that appear in none of your files (this includes values calculated from them, or read from images)
- citations that aren't in your reference list
- runs of eight or more words shared with the base paper

References come from Crossref, so each one is a real publication. The checks can't tell whether a claim is right, whether a cited paper supports it, or whether text matches papers other than the base paper. Read the draft and run your institution's plagiarism check before submitting. Most publishers require you to disclose AI assistance, so the draft ends with a declaration. Check your target publisher's wording.

## Conference sources

| Source | Covers |
|---|---|
| [ccf-deadlines](https://github.com/ccfddl/ccf-deadlines) (MIT) | Computing, AI, networks, security, some electronics |
| [Power System Deadlines](https://github.com/langestefan/powersystem-deadlines) (MIT) | Electrical and power engineering |
| [`data/extra-conferences.yml`](data/extra-conferences.yml) | Added by hand. Edit this file to add your own |
| **Search the web for more** in the app | Any department, using your own AI |

## Work on the code

Needs Node.js 22 or later.

```sh
npm install
npm run dev            # start the app locally
npm test               # unit tests
npm run conferences    # refresh the conference list

npx playwright install chromium
npm run build && npm run test:browser   # full walk-through with canned AI answers
```

Prompts are in `src/lib/prompts.ts` and are written once for every AI. `src/lib/ai` has one small file per company, and `providers.ts` there lists the models offered by default. Checks are in `src/lib/checks.ts` and file exports in `src/lib/export.ts`.
