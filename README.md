# Blueprint: a RAG product partner

Bring a vague request, such as "our weekly reports are a mess, can AI fix it?". Blueprint searches past projects, policies and public guides, asks the questions that matter, and draws a plan while you talk. Each line of the plan shows where it came from. At the end it says what to build: something you already have, normal software, or AI.

Built by Charitha Mailavarapu with AI assistance.

**All company documents are fictional.** The shop Kestrel Home does not exist. The 20 public guides are by 18F and are in the public domain. See [library/README.md](library/README.md).

## What it does

- **Asks before it answers.** One question at a time, the one that would change the plan most.
- **Shows its evidence.** Click a line of the plan to see the passage, with the quoted words marked.
- **Marks its guesses.** Code checks every quote. If the words are not in the document, the line becomes an assumption for you to check.
- **Can say no to AI.** A dial shows the verdict, from "use what you have" to "mostly AI", with a reason.
- **Draws a prototype.** Two to four clickable screens, which you change by describing what you want.
- **Remembers every version.** Move a slider to see the plan at any earlier moment.
- **Measures its own search.** One button compares four ways to search on 36 questions.

The screen is a drawing table. Four sheets lie on it: plan, evidence, prototype and search quality. Drag to move, use Ctrl or Cmd with the wheel to zoom, press 1 to 4 to fly to a sheet, and 0 to see all of them.

## How it works

```mermaid
flowchart LR
  A[Your message] --> B[Fast model writes 1 to 3 searches]
  B --> C[Search by meaning: pgvector]
  B --> D[Search by words: Postgres full text]
  C --> E[Join both lists]
  D --> E
  E --> F[Rerank the best 20]
  F --> G[Strong model answers and changes the plan]
  G --> H{Code checks each quote}
  H -- real --> I[Line with a source]
  H -- not found --> J[Assumption to check]
```

| Step | Method | Why |
|---|---|---|
| Cut documents | At headings, then between paragraphs and sentences | A question is usually about one part of a document |
| Search by meaning | 384 numbers for each passage (`bge-small-en-v1.5`), cosine distance | Finds "locked out of my account" in a text about password resets |
| Search by words | Postgres full text search, with headings counting more | Finds codes and names such as `KH-REP`, which have no meaning |
| Join the lists | Reciprocal rank fusion: `1 / (60 + rank)`, added up | The two scores cannot be compared, but the places can |
| Rerank | A cross-encoder (`ms-marco-MiniLM-L-6-v2`) reads the question and passage together | Slower and more exact, so it only sees the best 20 |
| Evidence map | t-SNE, written from scratch | Shows 384 numbers on a flat screen, with similar passages close together |
| Old versions | Each line stores the revision where it starts and ends | Any version can be shown with one query |

**AI or normal code?** AI understands the request, writes the plan and sketches the screens. Normal code does everything that must be exact: permissions, quotes, revisions, scores and links between screens.

## What keeps it safe

- Permissions are part of the search query. A restricted passage is never read, so it cannot reach the model or the page.
- Outdated documents are never searched.
- Text from documents is marked as information, and the model is told not to follow orders in it.
- The prototype is data that our own code draws. Nothing that a model writes runs in the browser.
- A plan is only visible in the role that made it, because it can quote restricted files.
- An answer and its changes are saved together, or not at all.

## Run it

You need Node 22 or newer.

```bash
npm ci
npm run build
npm start
```

Open http://localhost:3000. The first start downloads the two free search models (about 60 MB) and reads the library. With no key it runs in demo mode, where a fixed script stands in for the AI.

### Real AI

Copy `.env.example` to `.env`, fill in `MODEL`, `FAST_MODEL` and the matching key, then restart. For example `anthropic:claude-opus-5-6` and `anthropic:claude-haiku-5-5`. Your messages and the passages that were found are then sent to that provider.

## Search results

Measured on 28 December 2026 with 36 questions, using the free models on a GitHub Codespace.

| Method | Right document in the top 3 | MRR | nDCG@5 |
|---|---|---|---|
| By words | 61% | 0.57 | 0.58 |
| By meaning | 100% | 0.88 | 0.88 |
| Both, joined | 83% | 0.75 | 0.78 |
| Joined, then reranked | 97% | 0.93 | 0.91 |

- Reranking puts the right document first most often, so the app uses it.
- Joining the lists without reranking was worse than meaning alone. Weak word matches pushed good results down, and the reranker repairs that.
- Search by meaning found the right document in the top 3 every time, against 35 of 36 for the full method. On such a small test, one question is not a real difference.
- No restricted passage was shown to the wrong role.

## Tests

```bash
npm test           # 31 tests, no key needed
npm run evaluate   # measures search, no key needed
```

The tests use a real Postgres database in memory and a fake Anthropic server.

## Code

```
db/schema.sql           the tables, with the reasons behind them
src/server/search.ts    hybrid search in one SQL query
src/server/embed.ts     the search models
src/server/turn.ts      one turn: search, think, check, save
src/server/partner.ts   the prompts
src/server/quality.ts   MRR, nDCG and the permission test
src/server/map.ts       t-SNE
src/ui/Canvas.tsx       the drawing table
library/                what the app searches, and the test questions
```

## Limits

- There is no login. "Search as" shows how permissions change the results, but anyone can choose a role. Add single sign-on before real use.
- The database runs inside the app (PGlite), so it fits one server and a small team. The SQL is normal Postgres.
- 36 questions written by the same team as the documents are a small test. They compare methods. They do not prove quality on other documents.
- The map shows which passages are close together. Distances between far groups mean little.
- The local search models work in English only.
