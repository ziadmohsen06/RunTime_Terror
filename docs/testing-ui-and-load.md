# Browser tests (Playwright) and load test (k6)

These sit next to the Jest suite (`backend/tests`, 72 suites). Jest checks the code and the API; the two
tools below check the real product from the outside.

| Tool | What it checks | Where | Count |
| --- | --- | --- | --- |
| Playwright | A real Chrome drives every page: accounts, Closet, Laundry to Ironing, Outfits, Wear log, Recurring tasks, layout on a phone, dark mode | `e2e/tests/*.spec.ts` | 21 tests |
| k6 | The API under load: 20 users at once, each with its own account | `k6/closet-load.js` | 1 script, 14 checks, 5 thresholds |

## Playwright

`e2e/` is its own small package, so the backend build and the Jest suite are not affected. The tests start
the built backend on port 3200 with a throw-away SQLite file in the temp folder, so your own `closet.sqlite`
is never touched. Every test registers a new user.

```bash
cd backend && npm run build            # the tests run the built server
cd ../e2e
npm install
npm test                               # uses the Chrome installed on this computer
npm run report                         # opens the HTML report (screenshots and traces of any failure)
```

No Chrome installed, or you want Playwright's own browser: `npx playwright install chromium`, then run with
`PW_BUNDLED=1` (PowerShell: `$env:PW_BUNDLED=1; npm test`). To point at a specific browser: `CHROME_PATH=...`.

| File | User flows covered |
| --- | --- |
| `auth.spec.ts` | Anonymous visit goes to login; register, log out, log in; wrong password; short password |
| `closet.spec.ts` | Add through the form; search and Clear filters; edit in the pop-up; confirmed delete |
| `laundry-ironing.spec.ts` | Dirty a linen shirt, suggested load, full wash cycle, Ironing queue at 230 C, mark ironed; empty Ironing page; one-machine rule (409) |
| `outfits.spec.ts` | Ranked suggestions; "Change items" highlights what weakened a score and Dismiss clears it; build and save an outfit |
| `wear-log.spec.ts` | Pick items, the bottom bar appears, log them, stats and history update |
| `recurring.spec.ts` | Empty week message; the 7-day timeline; add, complete, reminders and Mark read; duplicate task refused |
| `layout.spec.ts` | No sideways scroll at 390 px on six pages in light and dark; sidebar on every page; dark mode survives a reload |

## k6

Install k6 (Windows: `winget install k6`, or `choco install k6`; macOS: `brew install k6`; other systems:
<https://grafana.com/docs/k6/latest/set-up/install-k6/>). Start the server, then:

```bash
k6 run k6/closet-load.js                                   # 20 users for about 55 seconds
k6 run -e PROFILE=smoke k6/closet-load.js                  # one user for 10 seconds
k6 run -e BASE_URL=https://your-app.example k6/closet-load.js
```

Each virtual user registers once, then repeats a session: add four items, list them, ask for outfit
suggestions, log what was worn, read the stats, read recurring tasks, reminders and suggested loads, and
check that a request without a token gets 401. The run **fails** if any threshold is broken:

| Threshold | Limit |
| --- | --- |
| Failed requests | under 1% |
| Checks passed | over 99% |
| API calls (`kind:api`), 95th percentile | under 500 ms |
| Register and login (`kind:auth`), 95th percentile | under 2 s (bcrypt is slow on purpose) |
| Iterations | more than 0 (an empty run must not pass) |

Result on a development machine against a local server (SQLite file), 20 users: 7,563 requests, 0% failed,
9,217 of 9,217 checks passed, API 95th percentile 9 ms, register and login 81 ms. A cloud host will be slower;
run it against the deployed URL if you deploy.

Only run it against your own server: it creates accounts and data.
