# Drawn to Scale

**English** | [Português](README.pt-BR.md)

A system design game that runs entirely in the browser. Each level (a _sheet_) brings a client's request, a set of parts and a load test. You build the architecture by connecting the parts, run the test, watch the requests travel through the drawing and get a report on where it broke.

![A test in progress: the single server filled up and started refusing requests](docs/ensaio.jpg)

When a design fails, the reviewer marks in red pencil the part where requests were lost. The notes stay on the drawing while you fix it.

![The report: a rejected stamp and the part that refused requests circled in red](docs/laudo.jpg)

## Running it

```bash
npm install
npm run dev      # opens at http://localhost:5173
npm test         # engine and sheet tests
npm run build    # builds the static site into dist/
```

There's no server and no database: it's a static site. Progress and drawings are kept in the browser's `localStorage` (key `prancheta:v1`).

## Solutions and account (optional)

On the project sheets and the interviews there's no ranking and no competition. Every approved sheet earns a medal against the game itself (see "How to play"), and players who sign in with GitHub get two things:

- **Other people's solutions.** After solving a sheet, you can see what everyone's solutions cost (a histogram, with yours marked) and how they were drawn. Identical drawings show up once, with how many people arrived at them. Since copying takes nothing from anyone, cheating doesn't pay.
- **Progress in the account.** What you played on one device carries over to another. On sign-in, the device's progress and the account's are merged: no approval is lost, and each sheet keeps the cheapest one.

Advanced mode is different: there the medal comes from your position among the scores of everyone who played (see "Advanced mode").

Without signing in, the game is the same. And in a build without sign-in configured, this part simply doesn't exist.

**How it's built.** Sign-in is with GitHub, done by the site itself, with no service in between (`server/auth.ts`). The site only asks for the person's public data (id, name and picture), doesn't keep the GitHub token, and holds the session in a signed cookie that the page's JavaScript can't read. The database is Postgres ([Neon](https://neon.com), in production) and the rest is the site's own API: Vercel Functions in `api/`, with the code in `server/api.ts`. The browser never talks to the database.

**How the cost is checked.** The browser never sends a cost or a result: it only sends the drawing. The `/api/submit` route runs the test again, with the same engine as the game, and stores what it calculated itself. Since the test is deterministic, you can't send a made-up result, and a drawing that isn't valid for the sheet (an extra part, a forbidden connection) is rejected. Who is who comes from the session, checked on the server, and requests that change something only count when they come from the site itself. Each person can send up to 10 solutions a minute. Someone else's drawing only leaves the server for players who have solved the same sheet.

Each solution stores the sheet's version (`levelVersion` in `src/game/score.ts`). If a sheet changes (traffic, requirements, part prices), its gallery starts over, and old drawings don't mix with new ones.

**The API bundle.** The functions run `api/_lib/server.js`, which is `server/api.ts` bundled together with the game engine. It's committed, because the Vercel Functions compiler doesn't understand the project's `.ts` imports. After changing the server, the engine or the sheets, run `npm run build:api`; `npm test` flags it if it's out of date.

### Running it locally

Requires Docker. In development, `npm run dev` itself answers `/api/*` with the code in `server/api.ts`.

```bash
npm run db:start     # starts Postgres in Docker (port 64432)
npm run db:migrate   # creates the tables (runs the migrations in db/migrations)
DEV_AUTH=1 VITE_DEV_USER=ana npm run dev   # signs in as "ana", without GitHub
npm run db:stop
```

`.env.development.local` (not in the repository) needs `DATABASE_URL=postgres://postgres:postgres@127.0.0.1:64432/drawn`. With `DEV_AUTH=1`, the server accepts whoever the browser says it is (through the `x-dev-user` header): this only works outside Vercel and is meant for testing the gallery with several players without real accounts. To test real sign-in, create a second OAuth App on GitHub with the callback `http://localhost:5173/api/auth/callback` (change the port if you use another) and put its `GITHUB_CLIENT_ID` and `GITHUB_CLIENT_SECRET` in `.env.development.local`, without `DEV_AUTH`.

### Going live

1. On Vercel, under **Storage**, create a **Neon** database. It adds `DATABASE_URL` to the project.
2. Create the tables: `DATABASE_URL=<Neon's> npm run db:migrate`. The same command is used later, on every change to the database: it runs only the migrations the database does not have yet.
3. On GitHub, under **Settings → Developer settings → OAuth Apps → New OAuth App**, create an app with the **Homepage URL** `https://www.drawntoscale.dev` and the **Authorization callback URL** `https://www.drawntoscale.dev/api/auth/callback`. Then generate a **client secret**. Sign-in only works on the callback's address.
4. On Vercel, under **Environment Variables**: `GITHUB_CLIENT_ID` and `GITHUB_CLIENT_SECRET` (the latter as a Secret). If the site has addresses other than `drawntoscale.dev`, list them all in `APP_ORIGINS`, separated by commas.
5. Deploy again: the build sees both variables and turns the online part on.

### Counting visits

On Vercel, the site counts visits with **Web Analytics**: visitors, page views, country, referrer and device, without cookies. Turn it on under **Analytics** in the project and deploy again. Builds made anywhere else leave the counter out.

### Changing the database

Every change to the database is a new SQL file in `db/migrations`, with the next number: `002_what_changes.sql`, `003_...`. The database records which ones have run in the `migrations` table, and `npm run db:migrate` runs only the missing ones, each in its own transaction (it either goes in whole or is rolled back).

A migration that has run is never edited: the command compares the file with what the database stored and refuses if it changed. To fix something, add another one.

## Support the project

The sheet index and the end of the game show a quiet invitation to donate. It only appears if the build has these variables:

- `VITE_DONATE_PIX`: the "Pix copia e cola" code generated in a Brazilian bank app (random key, no fixed amount). The game draws the QR code from it; on phones, it shows a button to copy the code. A bare key works too.
- `VITE_DONATE_URL`: a donation page for people outside Brazil (Ko-fi, Buy Me a Coffee…).

Set both in the service that hosts the site.

### Card payment inside the game

With a Stripe account, the card button opens the payment form in a dialog instead of sending the player to another page. The player picks an amount (in reais or US dollars) and Stripe's embedded Checkout collects the card: the game never sees card details. It needs two more variables:

- `VITE_STRIPE_PUBLISHABLE_KEY`: the publishable key (`pk_…`), used by the browser.
- `STRIPE_SECRET_KEY`: the secret key (`sk_…`), used only by the server (`server/donate.ts`) to create the payment session. Never commit it.

Without them the button falls back to `VITE_DONATE_URL`. The amounts on offer and their limits live in `src/online/donation.ts`. The route limits how many sessions one address can open, using the same database as the gallery, so it needs `DATABASE_URL` too.

## Languages

The game comes in Portuguese and English, and opens in the right language on its own:

1. `?lang=en` or `?lang=pt` in the address overrides everything. Useful for sharing a link in a given language.
2. Next comes what the player picked on the **PT / EN** switch in the title block, which is saved in the browser (key `prancheta:lang`).
3. Without either, it's automatic: **Portuguese for people in Brazil, English for the rest of the world.**

"Being in Brazil" comes from the device's time zone (`America/Sao_Paulo`, `America/Manaus` and the other Brazilian zones). Since the game is just static files, there's no server to look at the IP, and the time zone answers the same question without sending any data out. Two practical consequences:

- To see the English version from Brazil, use `?lang=en` or the PT / EN switch. A VPN doesn't change the device's time zone, so it doesn't change the language.
- A browser that hides the time zone (always reports UTC) falls back to the browser's own language: `pt-BR` opens in Portuguese, everything else in English.

If the site is ever served by a platform that reports the visitor's country (Vercel, Cloudflare), you can swap the time zone for that in `src/i18n/locale.ts` without touching anything else.

Texts live in `src/i18n/`, one file per language (`pt.ts`, `en.ts`), both in the `Messages` shape (`types.ts`). The engine has no text at all: it returns codes and numbers, and each language builds the sentence its own way, with the right gender, plural and article. To add a language, create its file and register it in `src/i18n/index.ts` and in `LOCALES` (`detect.ts`). The compiler flags any missing text, and `npm test` checks the rest (lists of different length, text left untranslated, sentences broken by the data of a real test run).

## How to play

1. Read the request and the requirements in the left column.
2. Click a part in the list to add it to the sheet, or drag it where you want.
3. Connect two parts by pulling from the dot next to one onto the other. The wire's direction is worked out for you, and if the parts can't be connected the game explains why.
4. From sheet 2 on, servers, databases and replicas have a machine size (S, M, L). Select the part and choose the size in the left column: each step doubles the slots, but the price rises faster than that.
5. Run the test. You can pause, change the speed, jump from event to event and drag the timeline.
6. At the end comes the report. Pass, and the next sheet opens. Finish the last one of a tier, and you move up to the next.
7. Every approved sheet earns a medal: gold if it cost the lowest known for that sheet, silver within 20% of that, bronze if it just passed. The minimums live in `src/game/medals.ts`, and `par.test.ts` reruns the search that found each one.

Shortcuts: `Ctrl/⌘+Z` undoes, `Ctrl/⌘+Shift+Z` redoes, `Delete` removes the selected part or wire, arrow keys move the focused part, `+` and `−` change the selected machine's size. During the test: space pauses, arrow keys jump between events, `Esc` goes back to the drawing.

## The sheets

Eleven of them, in four tiers. Each tier brings new parts, and only opens after the previous one.

| Tier | # | Sheet | What it teaches |
| --- | --- | --- | --- |
| Tutorial | 1 | Going live | The three tiers: whoever asks, server, database |
| | 2 | A bigger machine | Vertical scaling: swapping for a bigger machine, and what it costs |
| Junior | 3 | Front-page news | Horizontal scaling with a load balancer; the database grows vertically |
| | 4 | Six a.m. outage | Room to lose a server (N+1); a big machine isn't redundancy |
| Mid-level | 5 | The menu by heart | A cache in front of the database (cheaper than a bigger database) |
| | 6 | Invoices | A queue and workers for slow work |
| | 7 | Bread photos in 4K | A CDN for static files |
| Senior | 8 | The database stumbled | Replicas and failover, in a system built from scratch to hold the peak |
| | 9 | Bot at the door | Rate limiter: refusing a bot's excess at the entrance |
| | 10 | The partner stalled | Circuit breaker: a slow outside service must not stall the whole site |
| | 11 | Mother's Day | Everything together, on a tight budget |

Machine sizes cost: server $100 / 220 / 500, database $200 / 440 / 1,000, replica $160 / 350 / 800 (`SIZE_COSTS` in `src/engine/pieces.ts`). The load balancer sends to each server in proportion to its size.

![The last sheet solved, in the middle of the test](docs/completo.jpg)

## Interviews

Classic system design interview cases, in steps. They have their own section in the sheet index and are always open (best played after the mid-level tier).

Each case follows the script of an interview: the prompt with its numbers, **the math** (estimating requests per second and storage before drawing; the game checks you got the order of magnitude right), the drawing and the **follow-up questions**. The steps share the same drawing: the answer to one is the start of the next. Every part is available, like on a whiteboard, and the budget is what squeezes. In the test, each request stands for 50 real ones (`INTERVIEW_SCALE`).

| Case | Steps |
| --- | --- |
| URL shortener | The basics (load balancer and stateless servers) · A link went viral (cache and hot key) · The database went down (replica and failover) |
| Notifications | The basics (slow work goes to the queue) · The campaign (the queue absorbs the peak) · A worker went down (the task goes back to the queue) |
| Video upload | The basics (CDN to watch, queue to upload) · A video went viral (CDN and cache) · A server went down (room to lose one) |

To create a case: the steps in `CASES` and the math in `ESTIMATES` (`src/game/levels.ts`), the texts in `levels` and `cases` for both languages, and the reference solution for each step in `src/game/solutions.ts`. Each system gives its requests its own name (in the shortener, "redirect" and "new link"), and the narration and the report use that name.

## Advanced mode

It opens for players who approved all eleven sheets. These are standalone challenges, each from a different client, where you can do the math before testing:

- **Machine catalogue.** Instead of the S, M and L sizes, servers, databases, caches and workers run on a machine picked from a catalogue: three families (general, compute and memory), from 1 to 8 cores. Each core handles one packet at a time, and every packet inside the machine takes up memory.
- **Packets with weight.** Each sheet gives the size (MB) and the memory of each kind of request. The spec sheet, inside the game, lists the catalogue and how much one core of each part can handle.
- **Bursts.** On some sheets the requests arrive in batches, and whoever has a free core answers right away.
- **Load balancer algorithm.** The player chooses how the load balancer splits the requests: round robin, weighted round robin (by cores) or least connections.
- **Score.** An approved design gets a score from 0 to 100. Response time and cost become points (0 at the sheet's limit, 50 at half of it), and each sheet says how much each one weighs (`src/game/points.ts`).

| # | Sheet | Time · cost | What it teaches |
| --- | --- | --- | --- |
| 1 | Photo lab | 30 · 70 | Sizing by the numbers: cores and memory, with photos arriving in albums |
| 2 | Boarding gate | 70 · 30 | Headroom is response time: lookups in bursts and a server that goes down |
| 3 | Enrollment day | 40 · 60 | Machines of different sizes: plain round robin against weighted |
| 4 | Deadline day | 50 · 50 | Light and heavy requests mixed: round robin against least connections |
| 5 | Friday deploy | 50 · 50 | A server that fails fast: the weak spot of least connections |

**A medal by position.** Here the medal comes from comparing with what other people sent: gold for the top 10% of scores (first place always gets it), silver up to 35% and bronze for everyone else who passed (`src/game/rank.ts`). It can change when someone sends something better. The gallery of these sheets shows the standings with the scores and does not show the drawings. A reference solution from the game appears as a mark on the list, without taking a place. In the profile, opened from the Drawn by field of the title block, signed-in players see their score, position and current medal on each challenge.

To create an advanced sheet: an item in `ADVANCED` (`src/game/levels.ts`) with the packets (`packets`) and the weights (`weights`), the texts in both languages, the reference solution and tests that lock in what it promises (see `src/game/points.test.ts` and `src/game/balance.test.ts`).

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
    points.ts     the score of the advanced mode sheets
    rank.ts       the medal by position among the scores
    solutions.ts  reference solutions (only the tests use them)
    catalog.ts    where each part lands on the sheet and in what order it appears in the list
  online/     sign-in (GitHub), solutions gallery, standings, profile and progress in the account; off without sign-in
  i18n/       everything the game says, in each language
    detect.ts     the rule for which language to open
    locale.ts     the current language and the PT / EN switch
    types.ts      the shape every language has to deliver
    pt.ts, en.ts  the texts: interface, sheets, test narration, report
  state/      game state and the playback clock, outside React
  ui/         the components and the canvas drawing of the requests
    art.tsx       the parts' miniatures, drawn in SVG
  styles/     the CSS
server/       the site's API (gallery, progress, solution submissions), in TypeScript
api/          the Vercel Functions; _lib/server.js is server/ bundled (npm run build:api)
db/           the database migrations, numbered (001_inicial.sql, 002_...)
```

The core idea: `simulate()` computes the whole test at once and returns a record (every leg of every request's trip, the parts' state every 100 ms, the narrated events). The interface only plays that record back. That's why you can rewind and speed up without recalculating anything, and why the tests can prove every sheet has a solution without opening a browser.

## Creating a sheet

1. Add the `id` to `LEVEL_IDS` and an item to `LEVELS` (`src/game/levels.ts`): the tier (`tier`), the starting drawing, the traffic, what breaks midway, the requirements, the available parts and whether machine sizes can change (`resize`).
2. Write its texts in `src/i18n/pt.ts` and `src/i18n/en.ts`, under `levels`: title, briefing, a label for each phase of the script, three hints and the lesson. The compiler complains while any language is missing them.
3. Write the reference solution in `src/game/solutions.ts`.
4. Run `npm test`. The tests in `levels.test.ts` check, for every sheet, that the starting drawing fails, that the solution passes within the stock and the budget, and that it doesn't depend on luck in the traffic.

Sheet texts quote the parts' numbers straight from `SPECS`, so they never drift from what the engine simulates.

## Creating a part

1. Numbers in `SPECS` and allowed connections in `CAN_CALL` (`src/engine/pieces.ts`).
2. Its behavior when it receives a call, in `simulate.ts`.
3. Its name, description and failure sentences in `src/i18n/pt.ts` and `en.ts`; its spot on the sheet in `src/game/catalog.ts`; its miniature in `src/ui/art.tsx`.
4. Put the part after the others in `SPECS`, outside `CLASSIC_KINDS`: that way it only enters the version of the sheets that use it, and the gallery of the others does not start over (`levelVersion` in `src/game/score.ts`; a test in `src/engine/senior.test.ts` checks the sheets that are already live).

## License

The code is free software under the [GNU AGPL v3](LICENSE): you can use, study, change and share it, as long as a changed version stays open under the same license, including when it only runs on a server.

The name "Drawn to Scale", the illustrations and the texts of the sheets are not covered by that license: all rights reserved. See [NOTICE.md](NOTICE.md).
