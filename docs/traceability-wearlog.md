# Traceability: Wear Log and Insights (FR3, NFR3)

Maps each user story to the tests that cover it. All paths are relative to `backend/`.

**Source of the stories.** US-W1 is the core story from `docs/Milestone1_Idea_and_Architecture.pdf`
(FR3: log worn outfits; most and least worn; not worn in 90 days; weekly summary). The others are
**derived** from the wear log rules and the Wear Log page. **Please check them against your team's story list.**

- **SVC** = `tests/unit/wearlog/WearLogService.test.ts`
- **DATES** = `tests/unit/wearlog/dates.test.ts`
- **REPO** = `tests/unit/contracts/wearLogRepositories.contract.test.ts` (the same contract runs on in-memory and SQLite)
- **E2E** = `tests/e2e/wearlog.e2e.test.ts`
- **ERR** = `tests/e2e/wearlog.errors.e2e.test.ts`
- **BAD** = `tests/e2e/badRequests.e2e.test.ts`
- **PAGE** = `tests/unit/frontend/wearLogPage.test.ts`
- **PAGES** = `tests/unit/frontend/pages.test.ts` (checks every page, including `wear-log.html`)

| ID | User story | Tests |
| --- | --- | --- |
| US-W1 | As a user, I want to log what I wear and see my wear stats, so that I know which clothes I wear the most and which ones I never wear. | SVC `saves a log of the user's own items on the given date`; E2E `logs what I wore and shows it in my stats (happy path)`; REPO `stores a wear log and keeps the order of its items`; PAGE `has the log form: mode chips, date, item picker, outfit picker and a log button`, `sends the picked item ids when logging items`, `can be sent only when something is picked`, `names the button after what will be logged` |
| US-W2 | As a user, I want to log a saved outfit in one step, so that I do not have to tick each item. | SVC `logs every item of the saved outfit on the given date`, `counts the outfit's items in the stats`, `rejects an outfit together with a list of items`, `rejects an outfit id that is not a positive number`; E2E `logs the outfit's items and counts them in the stats`, `rejects an outfit id that is not a number and an outfit combined with items`; PAGE `sends only the outfit id when logging a saved outfit`, `wear-log.css keeps the hidden item picker hidden` |
| US-W3 | As a user, I want the date to be optional (today by default) and a wrong or future date to be refused with a clear message, so that my log stays correct. | SVC `uses today from the clock when no date is given`, `rejects %s` (bad date, impossible date, future date, no items, repeated item, bad id); DATES `accepts the real date %s`, `rejects %s without throwing`; ERR `answers 400 for the invalid date %s and saves nothing`, `answers 400 for a date in the future and saves nothing`; E2E `returns 400 for a date in the future`; BAD `answers 400 for an impossible wear date`; PAGE `adds the date only when one was chosen`, `400 keeps the server sentence (invalid or future date)` |
| US-W4 | As a user, I want to see my most worn and least worn clothes, so that I know what I really wear. | SVC `finds the most worn and least worn items`, `breaks ties by item id so the order never changes`, `shows at most 5 items in each top list`, `returns empty lists when the user has no items`; E2E `logs what I wore and shows it in my stats (happy path)`; PAGE `says "time" for one wear and "times" otherwise`, `has a section for each stat and for the history`, `shows exactly three stat cards and no "Not worn in 90 days" card`, `gives the three stat cards equal columns that fill the row, and one column on phones` |
| US-W5 | As a user, I want to see the clothes I have not worn in the last 90 days, so that I can decide what to donate. | SVC `includes an item that was never worn`, `leaves out an item worn 89 days ago`, `leaves out an item worn exactly 90 days ago`, `includes an item worn 91 days ago`, `uses the most recent wear, not the first one` (the API still returns `notWornIn90Days`; the page no longer has a card for it) |
| US-W6 | As a user, I want a summary of this week (Monday to Sunday), so that I can see my week at a glance. | SVC `counts only this week's logs, Monday to Sunday`, `is all zeros for a week with no logs`; E2E `logs what I wore and shows it in my stats (happy path)` |
| US-W7 | As a user, I want to see my wear history, newest first, and filter it to this week or earlier, so that I can look back at what I wore. | REPO `returns the newest date first`; E2E `logs what I wore and shows it in my stats (happy path)` (GET /wearlog order); PAGE `offers All, This week and Earlier filters`, `the %s filter keeps logs %j`, `does not change the list it is given`, `makes one block per day, newest first`, `still shows an item that was deleted after it was worn` |
| US-W8 | As a user, I want logging a wear to leave my clothes' laundry status alone, so that the laundry stays correct. | SVC `does not change the status of the worn items`; E2E `does not change item status when a wear is logged` |
| US-W9 | As a user, I want clear messages for errors, and to be sent to the login page when my session has expired, so that I know what went wrong. | ERR `%s %s without a token is rejected` (POST /wearlog, GET /wearlog, GET /wearlog/stats), `a tampered token is rejected`, `answers 404 for an item that does not exist and saves nothing`, `answers 404 for an outfit that does not exist`; SVC `rejects an item that does not exist`, `rejects an outfit that does not exist`; E2E `returns 404 for an item that does not exist`, `returns a consistent error for a malformed body`; PAGE `400 without a server sentence asks to check the date and the selection`, `401 says the session expired`, `404 says the item or outfit no longer exists and the page was refreshed`, `a server error mentions the status code`, `no status at all means the server could not be reached`; PAGES `wear-log.html calls the API through authFetch, never plain fetch` |
| US-W10 | As a user, I want to see and log only my own clothes, so that my stats are mine. | SVC `rejects an item that belongs to another user`, `counts only the user's own logs`, `does not find another user's outfit`; REPO `returns only the given user's logs`; E2E `cannot log another user's outfit`; ERR `they see none of my wear logs`, `my items and wears are not in their stats`, `they cannot log my item (403) and nothing is saved for them`; PAGE `403 says only your own clothes can be logged` |
| US-W11 | As a user, I want a Wear Log page that looks and works like the other pages (sidebar, light and dark theme), so that the app feels consistent. | PAGE `loads the shared theme, auth client and shell, in that order, in the head`, `has the main area the shell wraps with the sidebar`, `loads the page logic before the page script`, `%s has no hardcoded hex color`, `wear-log.css only animates transform, opacity and colors`, `wear-log.css shows counts with tabular numbers`, `wear-log.js never uses innerHTML`; PAGES `wear-log.html loads the auth client in its head`, `wear-log.html links to the ironing page`; E2E `serves the wear log page` |
| US-W12 | As a user, I want my wear logs to still be there after the server restarts, so that my history is not lost. | REPO `keeps wear logs when a new repository opens the same database`; E2E `keeps wear logs in the database` |
| US-W13 | As a user, I want my history as one block per day with a picture of each item, so that I can recognise what I wore at a glance. | PAGE `lists the thumbnails of a day: name, category and photo link`, `merges two logs of the same day and lists a repeated item once`, `gives no blocks for no logs, and does not change the list it is given`, `writes %s as "%s"`, `under %s, seen on %s with %i worn, writes "%s"`, `wires the pure helpers, with the ISO date as the tooltip of the date`, `loads photos lazily, swaps a broken one for the icon tile and shows the full name on hover`, `separates days with a thin line only: no boxes around a day`, `shows square cropped thumbnails of at most 140px: up to 4 in a row, 3 on tablets, 2 on phones`; PHOTO (`tests/unit/frontend/itemPhoto.test.ts`) all cases |
| US-W14 | As a user, I want to pick what I wore from photos, choose the day with one tap and see the outfit before I log it, so that logging is quick and I do not log the wrong thing. | PAGE `puts the picker pane before the summary pane, with the log button in the summary`, `reveals the date input only for "Pick date": it starts hidden and has a name`, `offers Today, Yesterday and Pick date`, `sends no date for Today, like the empty date box did`, `seen on %s, Yesterday is %s`, `sends the picked date, and has no value until one is picked`, `cannot be sent while "Pick date" has no date`, `writes the heading for %s %s as "%s"`, `puts the category %j under "%s"`, `groups every free-text category the Outfits page knows`, `offers All, then only the categories the user has, in the Closet order, then the others`, `filters by the group, and All keeps everything`, `ticks and unticks an item, keeping the order of picking and not changing the old list`, `removes an item, and ignores one that is not picked`, `forgets picked items that no longer exist`, `lists the picked items in picking order, each with its remove label`, `with %i picked, says "%s"`, `wires the pure helpers`, `makes every tile a button with the checkbox role and aria-checked`, `shares one photo rule between the picker and the history, with the Closet icon tile`, `gives each remove button its label and the success path clears the picks`, `announces the summary, and no longer says the date box is optional on the Pick items tab`, `has two panes of about 62% and 38%, one column below 900px`, `keeps every photo at the top of its tile`, `shows tiles of 140px like the history, left-aligned, with square cropped photos`, `keeps the summary box as tall as its content, not stretched to the picker`, `leaves a little room between the tiles`, `draws no card around a tile: the picked photo gets the accent outline instead`, `lets the picker scroll inside a limited height beside the summary, and only there` |
| NFR3 | Reports are generated in under 3 seconds for 1,000 wear logs. | SVC `builds the report for 1,000 wear logs in under 3 seconds` |

## TDD evidence

`feature/m3-wearlog-profile-polish` goes red, then green, twice for this page: first removing the
"Not worn in 90 days" card (three equal stat columns), then History as day rows, later redesigned (red, then green) as day blocks with item photos.
The two-pane "Log what I wore" form and the 140px history thumbnails went red, then green, the same way.

The M3 commits on `feature/m3-wearlog-frontend` go red, then green:

1. `test: wear log page, logic and error E2E (red)`: `wearLogPage.test.ts` fails because the page
   files do not exist yet. `wearlog.errors.e2e.test.ts` passes straight away: the M2 backend already
   handled these errors, and the tests now lock that behaviour in.
2. `feat: wear log page on the shared theme (green)`: `wear-log.html`, `wear-log-logic.js`,
   `wear-log.js`, `wear-log.css`. All tests pass.
3. `docs: wear log traceability`.

The M2 backend followed the same order (`test: add failing ...` before each `feat:` commit).

## Design pattern: Repository

`IWearLogRepository` (`repositories/interfaces`) is the only way the service reaches stored wear
logs. `InMemoryWearLogRepository` and `SqliteWearLogRepository` implement it, and
`wearLogModule.ts` picks one (SQLite when the server has a database, in memory otherwise) and
passes it to `WearLogService` through its constructor. The service never sees SQL, and both
implementations pass the same contract tests.
