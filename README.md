# Closet, Laundry and Outfit Management System

Software Construction and Testing, Winter 2026. **Layered architecture** (monolithic deployment).

## Structure

```
backend/
  src/
    api/            controllers, routes, middleware, validators (no business logic)
        services/       one folder per module: items, outfits, laundry, ironing, recurring, wearlog
    repositories/   interfaces/ (what services depend on) and implementations/
    domain/         entities, enums, errors shared by all layers
    config/         env and database config
    app.ts          composition root: wires repository -> service -> controller per module
  tests/            unit/ and e2e/
frontend/           the web app (plain HTML, CSS and JS) served by the backend, one page per module
docs/               M1 document, diagrams, user stories
```

## Layer rules

1. Controllers only parse the request and call a service.
2. Services hold all business rules and depend on repository **interfaces**, never concrete classes.
3. Only repository implementations touch the database.
4. All errors extend `AppError` and go through the error handler (`{ "error": { "message": "..." } }`).

## Run (backend)

```bash
cd backend
npm install
cp .env.example .env   # then set JWT_SECRET in it (see "Auth module")
npm run dev            # http://localhost:3000/health
npm test               # all tests
npm run test:unit
npm run test:e2e
npm run test:coverage
```

## Frontend (Milestone 3)

The frontend is plain HTML, CSS and JavaScript in `frontend/`. Express serves it from the same
server as the API, so one command runs everything and open http://localhost:3000.

Each page starts with its title and goes straight to the content: there is no intro sentence under the title.

| Page | Module | What it does |
| --- | --- | --- |
| `login.html` | Accounts | Log in, create an account, log out. Sends you back to the page you asked for. |
| `items.html` | Closet items | Add items, filter by category, color, fabric (a text box), season and status. |
| `outfits.html` | Outfits | Three tabs: ranked Suggestions for an occasion and season, Build your own, and Saved outfits. `outfit-builder.html` and `outfit-suggestions.html` only forward old links here. |
| `laundry.html` | Laundry | Mark items dirty, build loads, follow a load until it is done. |
| `ironing.html` | Ironing | The ironing queue with temperature and care notes. When it is empty, a panel explains why, links to Laundry and shows the heat guide. |
| `wear-log.html` | Wear log | Pick what you wore from photos (or a saved outfit), see most/least worn and a weekly summary. History shows one block per day with a photo (or category icon) of every item worn. |
| `recurring.html` | Recurring tasks | Add a weekly task from one bar; a Monday-to-Sunday timeline of this week; collapsible Reminders (with the unread count, open when something is unread) and My weekly tasks. |

`index.html` only redirects to `items.html`, so old links keep working.

**Account dialog.** The round button at the top right of every logged-in page shows your picture,
or the first letter of your name. It opens a centred dialog with your details, Log out, and a form
to change your name, email, picture link or password (`profile-logic.js`, `profile.js`; load both
after `shell.js` on a new page). The picture is loaded by your browser straight from the link you
give. On an https site, browsers may upgrade or block an http picture.

**Design system.** Every page uses `theme.css` (calm teal, light and dark, all colors as CSS
variables) and `shell.js` (sidebar, theme toggle, `Shell.toast` and `Shell.statusChip`). Pages
call the API through `authFetch` in `auth.js`, which adds the token and sends an expired session
to the login page. Each page follows the same split: the HTML, a `*-logic.js` file with the rules
that need no browser (unit tested), and a `*.js` file that only connects the page to the API.

**Error handling.** The API answers `{ "error": { "message" } }`. Pages never show that JSON: each
status (400, 401, 403, 404, 409, 5xx and no connection) becomes a plain sentence.

### Run the whole app

```
cd backend
npm install
cp .env.example .env     # then set JWT_SECRET to a long random value
npm run build
npm start                # http://localhost:3000
```

Deploying it online is described in `docs/deployment.md`.

### Testing

`cd backend && npm test` runs 72 suites and 1,412 tests (unit, contract, page logic and API end to
end with supertest). `npm run test:coverage` reports about 97% of statements and 92% of
branches. Each module has a table that maps every user story to its tests:
`docs/traceability-items.md`, `-outfits.md`, `-laundry.md`, `-ironing-accounts.md`,
`-wearlog.md` and `-recurring.md`. Pages were also driven in a real browser in light and dark
mode and at phone width.

Two more kinds of test live outside Jest, described in `docs/testing-ui-and-load.md`:
**Playwright** (`e2e/`, 21 browser tests that drive every page in a real Chrome) and **k6**
(`k6/closet-load.js`, a load test with pass/fail thresholds: 20 users, 0% failures, 95th percentile 9 ms
locally).

### Design patterns

| Pattern | Where | Why |
| --- | --- | --- |
| State | Laundry (`status/*`) | Each item state decides its own next step and what happens on entry. |
| Strategy | Outfit matching (`matching/*`) | Each rule scores an outfit on its own, so adding a rule changes no existing code. |
| Decorator | Ironing care (`FabricCare`, `SteamDecorator`, `LowHeatDecorator`) | Care extras stack on a base instruction without editing it. |
| Repository | All data access | Services depend on an interface; the in-memory and SQLite versions of the loads, outfits, users, wear log and recurring task repositories pass the same contract tests. |

## Auth module

Register and log in with an email and a password. Passwords are stored only as bcrypt hashes
(`bcryptjs`). A login returns a signed token (JWT, valid for 1 hour) that the frontend sends as
`Authorization: Bearer <token>` on every call.

User story: As a user, I want my own account, so that only I can see and change my closet.

### Setup

Open `backend/.env` and set `JWT_SECRET=` to a long random value. Generate one with:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

The server refuses to start without it, and there is no default. `.env` is git-ignored: never
commit it. Tests set their own secret in `tests/helpers/testEnv.ts`.

### Pages

With `npm run dev` running, open `/`. A visitor without a valid token is sent to `/login.html`,
where they can log in or choose **Create account**. Every page loads `auth.js`, which keeps the
token in the browser, shows who is logged in with a **Log out** button, and sends the visitor
back to the login page when the token is missing or expired.

### API

| Method and path | Request | Response |
| --- | --- | --- |
| `POST /auth/register` | `{ "email": "a@b.com", "password": "at least 8 characters", "name": "optional" }` | 201 and `{ id, name, email }`; 400 for a bad email or a short password; 409 if the email is taken |
| `POST /auth/login` | `{ email, password }` | 200 and `{ token, user }`; 401 for a wrong password or an unknown email (same message for both) |
| `GET /auth/me` (token) | — | 200 and `{ id, email, name, avatarUrl }` (`avatarUrl` is null when not set) |
| `PATCH /auth/me` (token) | `{ "currentPassword": "...", "name", "email", "newPassword", "avatarUrl" }` (all but the first optional) | 200 and `{ id, email, name, avatarUrl }`; 400 for a bad email, a short new password, a bad picture link or nothing to change; 403 for a wrong current password; 409 if another user has the email; 429 after 5 wrong passwords in 15 minutes |

Every other route needs the token: a missing, invalid, tampered or expired token gets 401.
`/auth/register`, `/auth/login`, `/health` and the static pages are public.

`PATCH /auth/me` only ever changes the user named in the token. The token holds the user id, not
the email, so you stay logged in after changing your email. A wrong current password is 403, not
401, because the pages treat 401 as an expired session.

### How other modules use it

- **Controllers:** `userId(req)` returns `currentUserId(req)` (from `api/middleware/authenticate.ts`).
  It throws 401 if no user was recorded, so a route can never run as the wrong user.
- **E2E tests:** `authedAgent(app)` from `tests/helpers/auth.ts` registers a fresh user through the
  real endpoints and returns a supertest agent that sends the token on every call. The first user in
  a new app has id 1. A test that needs two users calls it twice.
- **Pages:** load `<script src="auth.js"></script>` in the head and call `authFetch(...)` instead of
  `fetch(...)`. `tests/unit/frontend/pages.test.ts` fails for any page that does not.

### Rules

- Emails are trimmed and lowercased. A password needs at least 8 characters.
- A wrong password and an unknown email give the same error, so nobody can find out which emails
  have accounts.
- The token algorithm is pinned (HS256). A changed payload, a different secret or an expired token
  is rejected.
- The `users` table has `id`, `name`, `email` (unique), `password_hash` and `avatar_url`. `initUserSchema`
  creates it.
- Every account change needs the current password, including name and picture.
- A picture link must be a full http or https address of at most 2048 characters; `""` or `null`
  removes it. The `users.avatar_url` column is added to an existing database at start-up.
- A changed email or password follows the same rules as registration. The wrong-password count is
  kept in memory, so it is forgotten when the server restarts.

### Design

- **SRP:** `PasswordHasher` hashes, `TokenService` signs and checks tokens, `AuthService` holds the
  register and login rules, `AuthController` only parses requests.
- **DIP:** `AuthService` depends on `IUserRepository`; `authModule.ts` does the wiring.
- **LSP:** the in-memory and SQLite user repositories pass the same contract tests.

### Tests

- Unit: `tests/unit/auth/` (hashing and verifying, token signing, tampered, expired and wrong-secret
  tokens, the register and login rules including "stored hashed and still verifies"),
  `tests/unit/api/authenticate.test.ts` (the middleware) and `tests/unit/frontend/` (the browser
  client and the page checks).
- Contract: `tests/unit/contracts/userRepositories.contract.test.ts`.
- E2E: `tests/e2e/auth.e2e.test.ts` (register, login, 401 on every protected area, bad, tampered and
  expired tokens, users only see their own data) and `tests/e2e/authMe.e2e.test.ts` (see and change
  your own account, in memory and on SQLite).

## Items module

Stores closet items. Every item has one status: `clean`, `dirty`, `in_laundry`,
`washing`, `drying` or `ironing`. New items start `clean`.

| Method and path | Request | Response |
| --- | --- | --- |
| `POST /items` | `{ name, category, color, season, fabric }` | 201 and the item |
| `GET /items?category=&color=&fabric=&season=&status=` | optional filters; `color` and `fabric` match any part of the text, ignoring letter case | 200 and the caller's items |
| `GET /items/:id` | — | 200 and the item; 404 if missing or not the caller's |
| `PATCH /items/:id` | any of `{ name, category, color, season, fabric, photoUrl }` (empty `photoUrl` removes the photo) | 200 and the item; 400 for a blank field, an empty body or a `status`; 404 if missing or not the caller's; **409 if `color` or `fabric` change while the item is in the laundry or ironing** |
| `DELETE /items/:id` | — | 200 and `{ id }`; 404 if missing or not the caller's. The item is first removed from its laundry load, outfits and wear logs (a load, outfit or log left with no items is deleted) |

Item status is never set directly through the items API: it only changes through the
laundry and ironing endpoints, which go through the state machine (NFR1).

## Laundry module

Groups dirty items into loads by color group and fabric group and moves each load
through `pending`, `washing`, `drying` and `done`. Item status follows the load
(State pattern in `services/laundry/status`). Loads are stored in SQLite when the
server runs. When a load reaches `done`, items whose fabric needs ironing get status
`ironing` and are handed to the Ironing module's queue; all other items return as `clean`.

| Method and path | Request | Response |
| --- | --- | --- |
| `POST /laundry/items/:itemId/dirty` | — | 200 and the item, now dirty |
| `GET /laundry/dirty-items` | — | 200 and the caller's dirty items |
| `GET /laundry/loads` | — | 200 and the caller's loads |
| `POST /laundry/loads` | `{ "itemIds": [1, 2] }` | 201 and the new load |
| `POST /laundry/loads/:loadId/advance` | — | 200 and the load at its next stage |
| `DELETE /laundry/loads/:loadId/items/:itemId` | — | 200 and the load without that item |

### Smart wash scheduling (bonus)

The Laundry page shows **Suggested loads**: it sorts the user's dirty items into loads that are safe to wash together, with a **Create this load** button on each and a **Create all loads** button. Each suggestion also lists the items that will need ironing afterwards, so the user knows what is coming to the ironing queue.

| Method and path | Response |
| --- | --- |
| `GET /laundry/suggested-loads` | 200 and `[{ label, colorGroup, fabricGroup, itemIds, items, needsIroning }]`; an empty list when nothing is dirty |

How the grouping works: items go in the same suggestion when they have the same color group and the same fabric group, which is exactly the rule `LaundryService.createLoad` checks, so a suggestion is never refused for mixing groups. Only the caller's items with status `dirty` are used (items in a load are `in_laundry` and are left out). Suggestions are ordered largest group first, then by color group and fabric group name, and items by id. `needsIroning` is answered by the existing `CareRules.needsIroning`. There is no maximum load size, because the server has none. The endpoint only reads; "Create all" calls the normal `POST /laundry/loads` once per suggestion, one after another, and shows which loads were created and which failed and why.

- Declarative core: `backend/src/services/laundry/groupDirtyItems.ts` (pure, no I/O).
- Imperative service: `backend/src/services/laundry/LoadSuggestionService.ts`.
- Page rules: `frontend/suggested-loads-logic.js`.

## Ironing module

When a laundry load is done, items whose fabric needs ironing go to the ironing queue instead of
straight back to the closet. Each queued item shows how to iron it. Marking an item as ironed moves
it from the queue to `clean`.

User story: As a user, I want to see which of my washed clothes need ironing and at what
temperature, so that I can iron them without damaging them.

### Page

`/ironing.html` lists the queue with each item's iron temperature, the care notes (for example
"Use steam") and a **Mark as ironed** button. Every page links to it. With nothing waiting, it
shows a panel with a **Go to Laundry** link and a guide to the three heat settings.

### API

| Method and path | Response |
| --- | --- |
| `GET /ironing` | 200 and the caller's queue: `[{ item, temperature, notes }]` |
| `POST /ironing/items/:itemId/ironed` | 200 and the item, now `clean`; 400 for a bad id; 404 if the item does not exist; **403 if it is another user's item**; 409 if it is not waiting to be ironed |

### How it works with Laundry

- The queue is simply the user's items whose status is `ironing`; nothing else is stored. Laundry sets
  that status, and only this module moves an item on to `clean` (through `ItemService.updateStatus`).
- Laundry depends on two small interfaces from `services/laundry/ports.ts`, and this module provides
  them: `CareRules.needsIroning(fabric)` (`FabricCareRules`) and `IroningQueue.enqueue(userId, itemId)`
  (`IroningService`). `enqueue` checks the handover: the item is the caller's and is in `ironing`.
- Only linen and silk need ironing today. Change the `NEEDS_IRONING` list in
  `services/ironing/FabricCareRules.ts` (the Laundry tests rely on cotton going straight to `clean`).

### Care instructions (Decorator pattern)

`CareInstruction` has `getTemperature()` and `getNotes()`. `FabricCare` gives a fabric's hottest safe
temperature; `SteamDecorator` and `LowHeatDecorator` (both extend `CareDecorator`) wrap it and change
one thing each. `FabricCareRules.instructionsFor(fabric)` builds the chain:

| Fabric | Temperature | Notes |
| --- | --- | --- |
| linen | 230 °C | Use steam |
| cotton, denim | 200 °C | Use steam |
| wool, cashmere | 150 °C | Use steam |
| silk, satin, chiffon, lace, polyester, nylon, acrylic | 110 °C | Use the low heat setting |
| any other fabric | 150 °C | none |

To add a fabric, add it to the lists at the top of `FabricCare.ts` and `FabricCareRules.ts`.

### Security (NFR)

Each user only sees and changes their own queue: another user's item gets **403**. The rule lives in
`IroningService` and is tested in `IroningService.test.ts` and `ironing.e2e.test.ts`.

### Programming styles and design

- Declarative: the lookup tables for temperatures and for which fabrics get which extras.
- Imperative: `instructionsFor` wraps the care step by step.
- **Decorator:** `SteamDecorator` and `LowHeatDecorator` extend `CareDecorator`.
- **DIP / ISP:** `IroningService` depends on the small `IroningItemReader`, `ItemStatusUpdater` and
  `CareInstructionProvider` interfaces, not on concrete classes.

### Tests

Unit: `tests/unit/ironing/` (`FabricCare`, `FabricCareRules`, `IroningService`). E2E:
`tests/e2e/ironing.e2e.test.ts` (runs items through the real laundry flow; 403 for another user).
Frontend: `tests/unit/frontend/pages.test.ts` checks the page and the links to it.

## Recurring Tasks module

The module is organized into domain entities/enums, small repository interfaces
and in-memory/SQLite implementations, `RecurringTaskService`,
`ReminderService`, the `WeeklyScheduler`, and separate API controllers/routes.

### API

All responses are JSON except successful task deletion (204). Errors use
`{ "error": { "message": "..." } }`.

| Method and path | Request | Response |
| --- | --- | --- |
| `POST /recurring-tasks` | `{ "title": "Laundry day", "dayOfWeek": "SATURDAY" }` | 201 and the created recurring task |
| `GET /recurring-tasks` | — | 200 and the caller’s active tasks |
| `DELETE /recurring-tasks/:id` | — | 204; deactivates the task |
| `GET /occurrences?period=2026-W45` | Optional ISO week key | 200 and caller-owned occurrence views (`id`, task id/title/day, period, due date, status) |
| `POST /occurrences/:id/complete` | — | 200 and the completed occurrence |
| `GET /reminders` | — | 200 and caller-owned reminders (unread first, newest first) |
| `POST /reminders/:id/read` | — | 200 and the updated reminder |
| `POST /recurring-tasks/run-check` | Optional `{ "asOf": "YYYY-MM-DD" }` | 200 and `{ "periodKey", "created", "skipped" }` |

The demo run-check endpoint is available only when
`ENABLE_DEMO_ROUTES=true`. The supplied `.env.example` enables it for local
demos.

### Generation and reliability

Period keys use ISO-8601 weeks computed in UTC. Due dates are UTC calendar
dates; a task whose weekday has already passed still generates an occurrence
for that week, where it can be treated as overdue by a future frontend.
Creating a weekly task also creates its current-week occurrence and an in-app
reminder immediately.

The repository enforces uniqueness for `(recurring_task_id, period_key)` and
for each reminder’s `occurrence_id`. A weekly check uses conflict-safe inserts
and always attempts reminder creation for an occurrence, allowing a later run
to repair a missing reminder. The scheduler runs once immediately after the
server starts listening and then at
`RECURRING_CHECK_INTERVAL_MINUTES` (default 60); it skips overlapping runs,
logs failures, and stops on SIGINT/SIGTERM.

The server (`server.ts`) opens one shared SQLite database (`DATABASE_PATH`,
default `./closet.sqlite`) and passes it to every module, so recurring tasks
survive a restart. `createApp()` without a database falls back to in-memory
repositories, which is what most tests use. The in-memory and SQLite
repositories pass the same contract tests.

Reminders are in-app only. No email, push notification, or Observer-based
notification mechanism is implemented in this milestone.

### Programming styles and design

- **Declarative:** pure UTC period and due-date functions; `map`/`filter` for
  occurrence views; `reduce` for run summaries; unread/newest reminder ordering;
  SQL `WHERE` and `ORDER BY` clauses in SQLite repositories.
- **Imperative:** the generation loop in `runWeeklyCheck`, scheduler timer and
  in-flight state, and request/service validation with early exits.
- **SRP:** recurring-task rules, reminder rules, and scheduling live in
  separate classes.
- **OCP/LSP:** services use repository interfaces; in-memory and SQLite
  implementations share the same contract tests.
- **ISP/DIP:** repositories expose small focused interfaces, and services
  receive those interfaces plus the `Clock` abstraction through constructors.

The backend uses Express, Jest, Supertest, and `better-sqlite3` (plus its type
definitions).

## Outfits module

Builds outfits (`OutfitService`) and suggests ranked ones (`SuggestionService`). Items are read only through `ItemService`,
behind the small `IItemReader` interface, so this module can never change an item.
Only items with status `clean` can be used: every other status (`dirty`, `in_laundry`,
`washing`, `drying`, `ironing`) is left out of suggestions and refused when building.

### Pages

With the server running, open `/outfits.html`. **Suggestions** ranks outfits for an occasion and season,
**Build your own** saves an outfit you pick, and **Saved** lists them. The older
`/outfit-builder.html` and `/outfit-suggestions.html` forward to it.

### API

| Method and path | Request | Response |
| --- | --- | --- |
| `POST /outfits` | `{ "name": "Friday", "itemIds": [1, 2], "occasion": "work", "season": "winter" }` (`occasion`, `season` optional) | 201 and the outfit with its items; 400 for an unknown occasion or season |
| `GET /outfits` | — | 200 and the caller's outfits, newest first, with each item's current status |
| `GET /outfits/suggestions?occasion=work&season=winter&limit=5` | `limit` is optional, 1 to 20, default 5 | 200 and ranked `{ items, totalScore, breakdown }`; each `breakdown` entry is `{ rule, score, weakItemIds, weakPairs? }` |

Building fails with 400 if an item is not clean, 403 if it belongs to someone else, and
404 if it does not exist.

### Matching decisions

These tables are the team's agreed rules. The code version is
`services/outfits/matching/matchingTables.ts`: change both together.

Item text is compared in a standard form, so `Tops`, `T-Shirt`, `Light Blue` and
`All Season` all work. Occasions are `casual`, `work`, `formal` and `sport`.

**Which categories fit which occasion**

| Slot | Category | Casual | Work | Formal | Sport |
| --- | --- | --- | --- | --- | --- |
| Top | top | yes | yes | | |
| Top | t-shirt | yes | | | yes |
| Top | shirt, blouse | yes | yes | yes | |
| Top | sweater | yes | yes | | |
| Top | hoodie | yes | | | yes |
| Bottom | bottom, chinos | yes | yes | | |
| Bottom | jeans | yes | | | |
| Bottom | trousers, skirt | yes | yes | yes | |
| Bottom | shorts, sweatpants, leggings | yes | | | yes |
| Full | dress | yes | yes | yes | |
| Full | suit | | yes | yes | |
| Outerwear | blazer, coat | yes | yes | yes | |
| Outerwear | jacket | yes | | | yes |
| Shoes | shoes, boots | yes | yes | | |
| Shoes | sneakers | yes | | | yes |
| Shoes | dress shoes, heels | | yes | yes | |
| Shoes | loafers | yes | yes | yes | |
| Shoes | sandals | yes | | | |
| Accessory | accessory | yes | yes | yes | yes |

Also accepted: pants (trousers), tee (t-shirt), jumper (sweater), joggers (sweatpants),
trainers (sneakers), accessories (accessory), and plurals. A category outside this table, such as `scarf`, can go
in an outfit you build yourself but is never suggested.

**Which colors match**

- A color always matches itself.
- Neutrals match everything: black, white, grey, navy, beige, brown.
- These pairs also match: blue with orange, yellow, pink, green or red; red with pink;
  green with yellow; orange with yellow; purple with yellow or pink.
- Anything else clashes, for example red with green or pink with orange.
- Shades reduce to a base color: denim counts as navy; cream, tan and khaki as beige;
  burgundy and maroon as red; olive as green; teal and turquoise as blue; lilac as purple.

### How suggestions are scored

1. Keep the user's clean items and sort them into slots.
2. Keep the best 6 items per slot, so a large closet stays fast.
3. Build candidates: a top with a bottom, or one dress or suit, each with and without
   shoes, outerwear and one accessory.
4. Each rule scores a candidate from 0 to 100, and the engine adds the scores:
   - **Occasion:** the share of items that fit the occasion.
   - **Season:** the share of items made for that season or for all seasons.
   - **Color:** the share of item pairs that match.
5. Rank by total, then by the more complete outfit, then by item id so the order never changes.
6. Drop any outfit that is only part of a better one, then return the top `limit`.

**Which items weakened a score.** Every rule also answers `weakItems(items, context)` with the same test it
scores with, so the two cannot disagree, and the engine copies the answer into that rule's `breakdown` entry
without looking at the rule's name. `weakItemIds` lists the items that pulled the score down (empty at 100):
items that do not fit the season, items whose category does not fit the occasion, and for color every item in a
failing pair. `weakPairs` (`[[id, id], ...]`) is present only for rules that judge pairs, which today is color.
The fields are additive; scores and ranking are unchanged. On the Outfits page, "Change items" on a card with a
"Weakest" badge marks those items in "Build your own" (amber outline, icon and a short reason such as "Season:
Winter piece" or "Color: clashes with Jeans"), with a one-line note and a Dismiss button. It clears on Dismiss,
unticking the item, "Change items" on another card, saving, or changing occasion or season. Page rules:
`frontend/outfits-logic.js`.

### Adding a rule (NFR2)

Write a class that implements `MatchingRule`, then add it to `createDefaultRules()` in
`matching/defaultRules.ts`. `MatchingEngine` does not change: it only knows the interface.
`MatchingEngine.test.ts` proves this with a dummy rule that exists only in the test.

### Programming styles and design

- **Strategy pattern:** each rule is a replaceable `MatchingRule`, chosen in one place.
- **Declarative:** the matching tables, `map`/`filter`/`reduce` in the rules and engine,
  and SQL in the repository.
- **Imperative:** the nested loops in `buildCandidates` and the early-exit loop in
  `pickDistinct`.
- **SRP:** rules score, the engine ranks, `candidates.ts` combines, and `OutfitService`
  applies the business rules.
- **OCP:** new rules need no engine change.
- **LSP:** in-memory and SQLite repositories pass the same contract tests.
- **ISP/DIP:** `OutfitService` depends on `IItemReader` and `IOutfitRepository`, not on
  concrete classes.

## Wear Log module

Lets a user log what they wore (a saved outfit, or items, and a date) and shows wear stats: most worn,
least worn, items not worn in the last 90 days, and a summary of the current week. The page shows
most worn, least worn and this week; the 90-day list is available from the API only.
Logs are stored in SQLite when the server runs.

User story: As a user, I want to log what I wear and see my wear stats, so that I know
which clothes I wear the most and which ones I never wear.

### Page

With `npm run dev` running, open `/wear-log.html`.

- **Pick items:** choose the day (Today, Yesterday or Pick date) and a category, then tick photo
  tiles. The tiles look like the History thumbnails (one shared size, radius and icon tile) and
  fill the whole width (3 per row on phones). As soon as you pick
  something, a bar slides up at the bottom of the screen with the day, what you picked (remove an
  item with its x, or untick its tile) and the **Log N items** button; it disappears when nothing is
  picked. Today sends no date, so the server's clock decides.
- **Category chips** show only the categories your items have, using the Closet's names. Free-text
  words are grouped as on the Outfits page ("jeans" is under Bottoms); unknown ones get their own chip.
- **Saved outfit:** choose an outfit and, if it was not today, a date.
- Logging the same item twice on one day is accepted; the history lists it once.

### API

| Method and path | Request | Response |
| --- | --- | --- |
| `POST /wearlog` | `{ "itemIds": [1, 2], "wornOn": "2026-11-06" }` or `{ "outfitId": 3, "wornOn": "2026-11-06" }` (`wornOn` optional, default today) | 201 and the log. An outfit is logged as its items |
| `GET /wearlog` | — | 200 and the caller's logs, newest first |
| `GET /wearlog/stats` | — | 200 and `{ mostWorn, leastWorn, notWornIn90Days, weeklySummary }` |

Logging fails with 400 for no items, a repeated item, a badly written date, a future date, or an
outfit sent together with items; 403 if an item belongs to someone else; and 404 if an item or an
outfit (another user's outfit counts as missing) does not exist.

### Rules

- **Not worn in 90 days:** never worn, or last worn more than 90 days before today
  (worn exactly 90 days ago still counts as recent).
- **Weekly summary:** the current Monday-to-Sunday week (UTC).
- **Most and least worn:** top 5 each; least worn includes items worn 0 times; ties are broken by item id.
- Logging a wear **never changes item status**. The module reads items through
  `IWearItemReader`, which has no way to change them. Saved outfits are read through
  `IWearOutfitReader`, which can only list them.
- "Today" always comes from the shared `Clock`, never from `new Date()`, so tests can set the date.

### Performance (NFR3)

All stats are computed in one pass over the logs with `reduce` (no nested loops), and
SQLite reads a user's logs with one indexed query. A unit test checks that the report
for 1,000 wear logs is built in under 3 seconds.

### Programming styles and design

- **Declarative:** `flatMap`/`reduce` for counting, `map`/`filter`/`sort` for the lists,
  pure date helpers in `dates.ts`, and SQL `JOIN`/`ORDER BY` in the SQLite repository.
- **Imperative:** the validation loop in `requireOwnItems` that stops at the first bad item.
- **SRP:** the controller parses requests, `WearLogService` holds the rules, repositories store logs.
- **LSP:** the in-memory and SQLite repositories pass the same contract tests.
- **ISP/DIP:** `WearLogService` depends on `IWearItemReader`, `IWearLogRepository` and `Clock`, not on concrete classes.

### Tests

- Unit: `tests/unit/wearlog/WearLogService.test.ts` (counts, 90-day boundary at 89/90/91 days,
  weekly summary, validation, status unchanged, NFR3 performance).
- Contract: `tests/unit/contracts/wearLogRepositories.contract.test.ts`.
- E2E: `tests/e2e/wearlog.e2e.test.ts` (happy path, errors, page served).
1. Add entities/enums to `domain/`.
2. Write the repository interface in `repositories/interfaces/` and an in-memory implementation.
3. **Write the unit test first**, then the service in `services/<your-module>/`.
4. Add a controller and routes, and register them in `app.ts`.
5. Add an E2E test in `tests/e2e/`. Reference your user story in a comment on each test.

## Team rules

- Work on feature branches (`feature/<module>-<what>`), merge through pull requests, never push to `main`.
- Commit the failing test before the code that makes it pass (this is our TDD evidence).
- Item `status` is written only through `ItemService.updateStatus`. Laundry and Ironing are the modules that change it; the other modules only read it.
- Shared tables (users, items): tell the team before changing them.

## Requirement traceability (Milestone 1 -> code -> tests)

| M1 requirement | Where it lives | Main tests |
| --- | --- | --- |
| FR1 Laundry lifecycle (dirty -> loads by color and fabric -> washing -> drying -> clean, ironing items handed on) | `services/laundry` (`LaundryService`, `LoadStageMachine`, `status/*` State pattern), `/laundry/*` | `tests/unit/laundry`, `tests/e2e/laundry.e2e.test.ts` |
| FR2 Outfit building and occasion/season suggestions ranked by color, clean items only | `services/outfits` (`OutfitService`, `SuggestionService`, `matching/*` Strategy), `/outfits/*` | `tests/unit/outfits`, `tests/e2e/outfits.e2e.test.ts` |
| FR3 Wear log: log worn outfits, most/least worn, not worn in 90 days, weekly summary | `services/wearlog` (`WearLogService`; the M1 name `WearStatsService` is this service's stats methods), `/wearlog/*` | `tests/unit/wearlog`, `tests/e2e/wearlog.e2e.test.ts` |
| FR4 Ironing queue, care instructions (iron temperature), mark ironed -> clean | `services/ironing` (`IroningService`, `FabricCareRules`, Decorator: `CareInstruction`, `CareDecorator`, `SteamDecorator`, `LowHeatDecorator`), `/ironing` | `tests/unit/ironing`, `tests/e2e/ironing.e2e.test.ts` |
| FR5 Weekly recurring tasks with reminders | `services/recurring` (`RecurringTaskService`, `WeeklyScheduler`, `ReminderService`) | `tests/unit/RecurringTaskService.test.ts`, `WeeklyScheduler.test.ts`, `SqliteRecurringPersistence.test.ts`, `tests/e2e/recurring.e2e.test.ts` |
| NFR1 Item in at most one active load; invalid transitions rejected, data unchanged | `ItemStatusMachine`, all-or-nothing `changeStatuses` in `LaundryService`; no status route on `/items` | laundry unit and e2e tests |
| NFR2 New matching rule without editing the engine | `MatchingEngine` takes a list of `MatchingRule`s (Open/Closed) | `tests/unit/outfits/OutfitService.test.ts` ("uses rules it is given") |
| NFR3 Reports under 3 s for 1,000 logs | `WearLogService` (see Performance section) | `tests/unit/wearlog/WearLogService.test.ts` (1,000-log test) |
| NFR4 Hashed passwords, token, own data only | `services/auth`, `authenticate` middleware, per-route owner checks | auth unit and e2e tests, 403/404 cases in every module |
| NFR5 No duplicate task per period; correct after restart | `createIfNotExists` in the occurrence and reminder repositories, SQLite storage | recurring unit, contract and e2e tests |

M1 architecture figure: React UI -> API and auth -> services -> repository interfaces ->
one database. In this beta the UI is a set of static pages in `frontend/` (the **React UI
is Milestone 3**); everything below the UI is the layered structure from M1. The M1 sequence
diagram events 1 to 4 are direct service calls inside the monolith (for example Laundry
calling `IroningQueue.enqueue`). The M1 document is in `docs/Milestone1_Idea_and_Architecture.pdf`.

Paradigms: imperative code is used for the flows that mutate state (services, controllers);
declarative code is used for lookups and data shaping (fabric and matching tables,
`map`/`filter`/`reduce` pipelines, the state transition tables).

## Known limitations

- Item photos are stored as a URL only; there is no file upload.
- Reminders are in-app only (no email or push).
- Passwords are hashed and requests use a signed token; there is no password reset or token refresh.
  Changing the password does not sign out other sessions: their tokens work until they expire (1 hour).
- Only `PATCH /auth/me` limits password guesses; `POST /auth/login` has no limit.

## Credits and licences

- **Fonts:** Space Grotesk and Inter, loaded from Google Fonts (SIL Open Font License).
- **Icons:** the sidebar and placeholder icons are simple line icons. Several (for example the T-shirt
  outline in `frontend/item-photo.js`) follow shapes from the open-source [Lucide](https://lucide.dev)
  icon set (ISC licence); the hoodie and belt icons were drawn for this project.
- **Libraries:** Express, better-sqlite3, bcryptjs, jsonwebtoken, dotenv; Jest, Supertest, ts-jest and
  TypeScript for development. Each keeps its own licence (see `backend/package-lock.json`).
- All other code, tests and documents were written by the team for this course project.
