# Drawn to Scale

**English** | [Português](README.pt-BR.md)

[**Play in the browser**](https://www.drawntoscale.dev/?lang=en) · [Watch the demo](public/demo-en.gif) · [Run locally](#running-it)

A system design game. Each level (a _sheet_) brings a client request, a set of parts and a load test. Build an architecture, run the test and watch requests travel through the drawing.

[11 project sheets](#the-sheets) · [5 interviews](#interviews) · [10 advanced challenges](#advanced-mode)

![On the Front-page news sheet, the only server filled up and started refusing requests](docs/ensaio-en.jpg)

The report explains what went wrong. If the design fails, the reviewer circles in red pencil the point where requests were lost or kept waiting. The marks stay on the sheet until you change the design.

![The report marks the 147 requests refused by Server A](docs/laudo-en.jpg)

You can play without an account. After your first visit, the published game also works offline. On supported devices, choose **Install** in the title block. You can share the game from there or share your result from the report after passing a sheet.

## How to play

The interactive tutorial covers the first two sheets. You can skip it and practice later with **Sheets → Replay tutorial**. The replay uses a separate copy so your design stays intact.

1. **Build the system.** Read the client’s request and the requirements. Tap a part in the tray to add it or drag it onto the sheet.
2. **Connect the parts.** Tap the dot on one part and then the other part, or drag a wire between them. The game works out the direction and explains invalid connections. Drop a new part onto a highlighted wire to insert it into the path.
3. **Edit the drawing.** Select a wire and use × to disconnect it. Drag a part to the bin to remove it. You can move and reconnect the original parts, but they stay on the sheet.
4. **Size the machines.** From sheet 2 on, select a server, database or replica to choose S, M or L. Each step doubles the slots and more than doubles the price.
5. **Run the test.** Pause, change the speed or drag the timeline. Read the report to see where requests were lost. Passing unlocks the next sheet.

| Keyboard | Action |
| --- | --- |
| Arrow keys with a part focused | Move the part |
| `L` on a part, arrow keys, then `Enter` | Choose a compatible target and connect. `Esc` cancels |
| `Delete` or `Backspace` | Remove the selected part or wire |
| `+` and `−` | Change the selected machine’s size |
| `Ctrl/⌘ + Z` and `Ctrl/⌘ + Shift + Z` | Undo and redo |
| Space, `←` / `→` and `Esc` during a test | Pause or resume, jump between events and return to the drawing |

### Project and interview medals

**Gold** requires staying at or below the reference cost and meeting the sheet’s gold service target, if it has one. That target is usually 99% of requests served and can be higher than the passing requirement. Of the other passing designs, those within 20% above the reference cost earn **silver** and the rest earn **bronze**. See [medals.ts](src/game/medals.ts) for individual targets.

## The sheets

The BreadNow project has eleven sheets in four tiers. You unlock them in the order below.

| Tier | # | Sheet | What it teaches |
| --- | --- | --- | --- |
| Tutorial | 1 | Going live | The three tiers: whoever asks, server, database |
| | 2 | A bigger machine | Vertical scaling: swapping for a bigger machine, and what it costs |
| Junior | 3 | Front-page news | Horizontal scaling with a load balancer and a larger database |
| | 4 | Six a.m. outage | Redundancy to survive the loss of one server (N+1) |
| Mid-level | 5 | The menu by heart | A cache in front of the database (cheaper than a bigger database) |
| | 6 | Invoices | A queue and workers for slow work |
| | 7 | Bread photos in 4K | A CDN for static files |
| Senior | 8 | The database stumbled | Replicas and failover when the database goes down at peak load |
| | 9 | Bot at the door | Rate limiting the bot while serving customers at peak load |
| | 10 | The partner stalled | A circuit breaker to protect reads when payments stall |
| | 11 | Mother's Day | Handling peak traffic, finishing invoices and losing a server on a tight budget |

Monthly costs for S, M and L are $100 / 220 / 500 per server, $200 / 440 / 1,000 per database and $160 / 350 / 800 per replica (`SIZE_COSTS` in `src/engine/pieces.ts`). The load balancer splits requests in proportion to each server’s size.

<details>
<summary>See a solution to the last sheet during the test</summary>

![Mother’s Day with a CDN, load balancer, servers, cache, database, queue and workers](docs/completo-en.jpg)

</details>

## Interviews

All six interviews are available from the sheet index. Build a design with the available parts and budget. Passing a step opens the next one with the same drawing and a new problem. Each simulated request stands for 50 real requests (`INTERVIEW_SCALE`).

In the first step, **Do the math** opens an optional, ungraded exercise. Use the figures in the brief to estimate traffic and storage. **How do I work this out?** gives a hint. Enter one or more answers and choose **Check**. Anything from half to twice the reference value counts. Expand the feedback to see the calculation or choose **Review the math** to return later.

![The Notifications exercise with one estimate checked and a hint open for the next one](docs/contas-en.jpg)

| Case | Steps |
| --- | --- |
| URL shortener | The basics (load balancer and stateless servers) · A link went viral (cache and hot key) · The database went down (replica and failover) |
| Notifications | The basics (slow work goes to the queue) · The campaign (the queue absorbs the peak) · A worker went down (the task goes back to the queue) |
| Video upload | The basics (CDN to watch, queue to upload) · A video went viral (CDN and cache) · A server went down (room to lose one) |
| Store on sale day | The basics (three requests, three paths) · The sale (cache for what repeats, queue for what takes long) · All at once (replica, rate limiter and circuit breaker: the last step needs all twelve kinds of part) |
| Social feed | The basics (reads that do not repeat: replica, not cache) · Someone famous posts (queue for the deliveries, cache for the post everyone opens) · The database goes down mid-delivery (a second replica, and the workers connected to it) |
| Public API | The basics (every charge holds a slot while it waits for the card network) · A customer stuck in a loop (the limiter as a quota per customer, a cache for the lookups that repeat) · The card network stalls (a breaker, and the app retrying with pauses that double) |

## Advanced mode

Pass all eleven project sheets to unlock the first of ten challenges. Each has a different client and unlocks the next one when you pass.

- **Machine catalogue.** Instead of the S, M and L sizes, servers, databases, replicas, caches and workers run on a machine picked from a catalogue: three families (general, compute and memory), from 1 to 8 cores. Each core handles one packet at a time, and every packet inside the machine takes up memory.
- **Packets with weight.** Each sheet gives the size (MB) and the memory of each kind of request. The spec sheet, inside the game, lists the catalogue and how much one core of each part can handle.
- **Bursts.** On some sheets the requests arrive in batches, and whoever has a free core answers right away.
- **Load balancer algorithm.** The player chooses how the load balancer splits the requests: round robin, weighted round robin (by cores) or least connections.
- **Repeated requests.** On two sheets the player also chooses who repeats a request: what the app does when it gets no answer (retry right away, don't retry or wait longer each time) and who fetches the new copy when the one in the cache expires.
- **Score.** An approved design gets a score from 0 to 100. Response time (p95) and cost become points (0 at the sheet's limit, 50 at half of it), and each sheet says how much each one weighs (`src/game/points.ts`).

| # | Sheet | Time · cost | What it teaches |
| --- | --- | --- | --- |
| 1 | Photo lab | 30 · 70 | Sizing by the numbers: cores and memory, with photos arriving in albums |
| 2 | Boarding gate | 70 · 30 | Headroom is response time: lookups in bursts and a server that goes down |
| 3 | Enrollment day | 40 · 60 | Machines of different sizes: plain round robin against weighted |
| 4 | Deadline day | 50 · 50 | Light and heavy requests mixed: round robin against least connections |
| 5 | Friday deploy | 50 · 50 | A server that fails fast: the weak spot of least connections |
| 6 | Results are out | 30 · 70 | Retrying is load too: a retry storm on a slow database |
| 7 | Final score | 45 · 55 | The cached copy expires for everyone at once: who fetches the new one, and what the others get |
| 8 | Where's my parcel | 30 · 70 | A replica or a bigger database: reads are split by cores, writes all stay on the main one |
| 9 | Month-end close | 30 · 70 | The bottleneck is memory, not cores: whoever holds requests while they wait needs memory, and the right family costs less |
| 10 | Trucks leave at six | 20 · 80 | The queue as a buffer: the server sized for the peak, the workers for the deadline |

**A medal by position.** Here the medal comes from comparing with what other people sent: gold for the top 10% of scores (first place always gets it), silver up to 35% and bronze for everyone else who passed (`src/game/rank.ts`). It can change when someone sends something better. The gallery of these sheets shows the standings with the scores and does not show the drawings. A reference solution from the game appears as a mark on the list, without taking a place. In the profile, opened from the Drawn by field of the title block, signed-in players see their score, position and current medal on each challenge.

## Running it

Local play only needs Node.js and npm. The game was tested with Node.js 24.

```bash
npm install
npm run dev      # defaults to http://localhost:5173
```

Drawings, progress, revisions and estimates live in the browser’s `localStorage` under `prancheta:v1`. The API and Postgres are optional. Accounts, the gallery, online standings and card donations need a connection.

```bash
npm test          # game and server tests
npm run lint
npm run typecheck
npm run build     # builds the static site and service worker in dist/
npm run preview   # serves the built site
```

## Solutions and account (optional)

Sign in with GitHub to continue on another device. When merging local and account progress, the game keeps every pass. For project sheets and interviews, it keeps the best medal and breaks ties by lowest cost. In advanced mode, it keeps the highest score.

- **Project sheets and interviews.** A histogram shows what players’ best submissions cost. Once you sign in and submit a passing design, you can view other players’ drawings for the same sheet version. The gallery groups identical designs and counts how many people came up with each one.
- **Advanced mode.** The standings compare scores and keep drawings private. Open your profile from **Drawn by** in the title block to check your positions and medals.

The site handles GitHub sign-in in `server/auth.ts`. It uses public profile information, discards the GitHub token and keeps the session in a signed cookie that the page’s JavaScript cannot read. The API runs in Vercel Functions under `api/` and accesses Postgres ([Neon](https://neon.com) in production). Builds without sign-in credentials hide the account controls.

**Submissions.** The `/api/submit` route takes the sheet ID and drawing, validates parts and connections, and reruns the same deterministic test on the server. The server calculates the result and cost and accepts up to 10 submissions per person per minute. Each solution records its sheet version (`levelVersion` in `src/game/score.ts`). A version change keeps new results separate from old ones.

**API bundle.** The functions use `api/_lib/server.js`, built from `server/api.ts` and the game engine. After changing the server, engine, sheets or reference solutions, run `npm run build:api` and commit the updated bundle. The `npm test` command flags an outdated bundle.

### Testing the API locally

The local database scripts use Docker. In development, Vite serves `/api/*` directly from `server/api.ts`. Add this line to `.env.development.local` (ignored by Git) before the first migration.

```dotenv
DATABASE_URL=postgres://postgres:postgres@127.0.0.1:64432/drawn
```

```bash
npm run db:start     # starts Postgres in Docker (port 64432)
npm run db:migrate   # creates the tables (runs the migrations in db/migrations)
DEV_AUTH=1 VITE_DEV_USER=ana npm run dev   # signs in as "ana", without GitHub
npm run db:stop
```

With `DEV_AUTH=1`, the server accepts whoever the browser says it is (through the `x-dev-user` header): this only works outside Vercel and is meant for testing the gallery with several players without real accounts. To test real sign-in, create a second OAuth App on GitHub with the callback `http://localhost:5173/api/auth/callback` (change the port if you use another) and put its `GITHUB_CLIENT_ID` and `GITHUB_CLIENT_SECRET` in `.env.development.local`, without `DEV_AUTH`.

### Going live

1. On Vercel, under **Storage**, create a **Neon** database. It adds `DATABASE_URL` to the project.
2. Set the Neon `DATABASE_URL` in your environment and run `npm run db:migrate` to apply pending migrations.
3. On GitHub, under **Settings → Developer settings → OAuth Apps → New OAuth App**, create an app with the **Homepage URL** `https://www.drawntoscale.dev` and the **Authorization callback URL** `https://www.drawntoscale.dev/api/auth/callback`. Then generate a **client secret**. Sign-in only works on the callback's address.
4. Set `GITHUB_CLIENT_ID` and `GITHUB_CLIENT_SECRET` in the Vercel environment. Keep the secret on the server. For a custom domain, set `APP_ORIGINS` to a comma-separated list of all accepted origins, including the protocol.
5. Redeploy to enable sign-in in the new build.

### Counting visits

On Vercel, the site counts visits with **Web Analytics**: visitors, page views, country, referrer and device, without cookies. Turn it on under **Analytics** in the project and deploy again. Only production builds on Vercel include the counter.

### Changing the database

Every change to the database is a new SQL file in `db/migrations`, with the next number: `003_what_changes.sql`, `004_...`. The database records which ones have run in the `migrations` table, and `npm run db:migrate` runs only the missing ones, each in its own transaction (it either goes in whole or is rolled back).

A migration that has run is never edited: the command compares the file with what the database stored and refuses if it changed. To fix something, add another one.

## Support the project

The donation prompt appears in the sheet index and at the end of the game. Configure at least one option on your hosting service.

- **Pix** with `VITE_DONATE_PIX`. A Brazilian Pix copy-and-paste code with no fixed amount gives you a QR code on desktop and a copy button on phones. A bare Pix key also works.
- **External link** with `VITE_DONATE_URL`. Set it to the URL of a donation page.
- **In-game card payments** with `VITE_STRIPE_PUBLISHABLE_KEY` at build time. This takes precedence over the external link.

### Card payment inside the game

Stripe’s embedded Checkout collects the card details. Players choose an amount in Brazilian reais or US dollars. Set `STRIPE_SECRET_KEY` on the server only and configure `DATABASE_URL` for per-address session limits. See `server/donate.ts` for the routes and `src/online/donation.ts` for amounts and limits.

## Languages

The browser picks the language in this order.

1. `?lang=pt` or `?lang=en` in the URL.
2. The player’s choice on the **PT / EN** switch in the title block, saved in `prancheta:lang`.
3. The device’s time zone. Brazilian time zones select Portuguese and other regional zones select English. If the zone is generic, such as UTC, or unavailable, the first browser language decides. Both `pt` and `pt-BR` select Portuguese and all others select English.

Detection runs locally in `src/i18n/detect.ts` without an IP lookup. The texts in `pt.ts` and `en.ts` follow the `Messages` type in `types.ts`. The engine returns codes and numbers, and each language builds its own sentences. To add a language, register it in `src/i18n/index.ts` and update `LOCALES` and `parseLocale` in `detect.ts`. The compiler checks required fields and `npm test` also checks text against real test runs.

## How it's organized

```
src/
  engine/     the engine, no React or browser (runs in Node, it's what the tests use)
    pieces.ts     each part's numbers and who can call whom
    simulate.ts   discrete-event simulation of a whole test
    evaluate.ts   measures the requirements and groups the causes of failures
    design.ts     drawing edit rules (connect, move, tag, validate)
  game/       the content, no text
    levels.ts     the sheets, as data
    medals.ts     project and interview medal targets and tie-breaking
    points.ts     the score of the advanced mode sheets
    rank.ts       the medal by position among the scores
    solutions.ts  reference solutions for tests and the advanced standings
    catalog.ts    where each part lands on the sheet and in what order it appears in the list
  online/     sign-in, gallery, standings, profile, progress sync and donations
  i18n/       everything the game says, in each language
    detect.ts     the rule for which language to open
    locale.ts     the current language and the PT / EN switch
    types.ts      the shape every language has to deliver
    pt.ts, en.ts  the texts: interface, sheets, test narration, report
  state/      game state and the playback clock, outside React
    tutorial.ts   interactive tutorial steps
  ui/         the components and the canvas drawing of the requests
    Estimates.tsx optional interview math exercise
    art.tsx       the parts' miniatures, drawn in SVG
  styles/     the CSS
server/       API for sign-in, progress, submissions, standings and donations
api/          the Vercel Functions; _lib/server.js is server/ bundled (npm run build:api)
db/           the database migrations, numbered (001_inicial.sql, 002_...)
```

The `simulate()` function computes the whole test at once and returns a record (every leg of every request's trip, the parts' state every 100 ms, the narrated events). The interface only plays that record back. That's why you can rewind and speed up without recalculating anything, and why the tests can prove every sheet has a solution without opening a browser.

## Creating a sheet

1. Add the `id` to `PROJECT_IDS` and an item to `LEVELS` (`src/game/levels.ts`): the tier (`tier`), the starting drawing, the traffic, what breaks midway, the requirements, the available parts and whether machine sizes can change (`resize`).
2. Write its texts in `src/i18n/pt.ts` and `src/i18n/en.ts`, under `levels`: title, briefing, a label for each phase of the script, three hints and the lesson. The compiler complains while any language is missing them.
3. Write the reference solution in `src/game/solutions.ts`.
4. Set the gold target in `src/game/medals.ts` and check the search in `src/game/par.test.ts`.
5. Run `npm run build:api` and `npm test`. The tests in `levels.test.ts` check, for every sheet, that the starting drawing fails, that the solution passes within the stock and the budget, and that it doesn't depend on luck in the traffic.

Sheet texts quote the parts' numbers straight from `SPECS`, so they never drift from what the engine simulates.

### Interviews and advanced mode

- For an interview, add the case to `CASE_IDS`, the steps to `STAGE_IDS` and `CASES`, and the estimates to `ESTIMATES` in `src/game/levels.ts`. Include the `levels` and `cases` texts in both languages, reference solutions and gold targets for each step.
- For an advanced challenge, add its ID to `ADVANCED_IDS` and its sheet to `ADVANCED`, including `packets` and `weights`. Write the `levels` and `advanced` texts in both languages, the reference solution and tests. See `src/game/points.test.ts` and `src/game/balance.test.ts`.
- Choices that are not about the machine live in `CHOICES` (`src/engine/pieces.ts`). The load balancer's is open on every advanced challenge. The others only show up on the sheet that has their rule: `retry` for the app's attempts (also in the Public API interview) and `expires` for how long a cached copy is good for.

## Creating a part

1. Add the kind to `PieceKind` (`src/engine/types.ts`). Define its numbers in `SPECS` and allowed connections in `CAN_CALL` (`src/engine/pieces.ts`).
2. Its behavior when it receives a call, in `simulate.ts`.
3. Its name, description and failure sentences in `src/i18n/pt.ts` and `en.ts`; its spot on the sheet in `src/game/catalog.ts`; its miniature in `src/ui/art.tsx`.
4. Put the part after the others in `SPECS`, outside `CLASSIC_KINDS`: that way it only enters the version of the sheets that use it, and the gallery of the others does not start over (`levelVersion` in `src/game/score.ts`; a test in `src/engine/senior.test.ts` checks the sheets that are already live).

## License

The code is free software under the [GNU AGPL v3](LICENSE): you can use, study, change and share it, as long as a changed version stays open under the same license, including when it only runs on a server.

The name "Drawn to Scale", the illustrations and the texts of the sheets are not covered by that license: all rights reserved. See [NOTICE.md](NOTICE.md).
