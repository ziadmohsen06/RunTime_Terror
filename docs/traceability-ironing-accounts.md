# Traceability: Ironing, Care and User Accounts (FR4, NFR4)

Maps each user story to the tests that cover it. All paths are relative to `backend/`.

**Source of the stories.** US-C1 and US-A1 come from `docs/Milestone1_Idea_and_Architecture.pdf`
(FR4: ironing queue, care instructions with the iron temperature, mark ironed; NFR4: hashed passwords,
token, own data only). The others are **derived** from how the backend and the two pages behave.
**Please check them against your team's story list.**

**Accounts**

- **AUTH** = `tests/unit/auth/AuthService.test.ts`
- **HASH** = `tests/unit/auth/PasswordHasher.test.ts`
- **TOKEN** = `tests/unit/auth/TokenService.test.ts`
- **MW** = `tests/unit/api/authenticate.test.ts`
- **USERS** = `tests/unit/contracts/userRepositoryContract.ts` (run on in-memory and SQLite by `userRepositories.contract.test.ts`)
- **AUTH-E2E** = `tests/e2e/auth.e2e.test.ts`
- **CLIENT** = `tests/unit/frontend/authClient.test.ts`
- **LOGIN** = `tests/unit/frontend/loginPage.test.ts`
- **ACCOUNT** = `tests/unit/auth/AuthService.account.test.ts`
- **ME-E2E** = `tests/e2e/authMe.e2e.test.ts` (runs in memory and on SQLite)
- **POPUP** = `tests/unit/frontend/profilePopup.test.ts`
- **PROFILE** = `tests/unit/frontend/profileMenu.test.ts`

**Ironing and care**

- **CARE** = `tests/unit/ironing/FabricCare.test.ts` (the Decorator chain)
- **RULES** = `tests/unit/ironing/FabricCareRules.test.ts`
- **IRON** = `tests/unit/ironing/IroningService.test.ts`
- **IRON-E2E** = `tests/e2e/ironing.e2e.test.ts`
- **LAUNDRY** = `tests/unit/laundry/LaundryService.test.ts`
- **PAGE** = `tests/unit/frontend/ironingPage.test.ts`

**Both**

- **PAGES** = `tests/unit/frontend/pages.test.ts` (checks every page)

## Accounts

| ID | User story | Tests |
| --- | --- | --- |
| US-A1 | As a user, I want to create an account with my email and a password of at least 8 characters, so that my closet is mine. | AUTH `returns the new user without the password hash`, `trims and lowercases the email`, `stores the display name when one is given`, `rejects an invalid email`, `rejects a password shorter than 8 characters`; AUTH-E2E `creates an account and returns the user without the password hash`; USERS `stores a user and gives it an id`, `gives different users different ids`; LOGIN `LoginLogic.validate` (`asks for both fields when they are empty`, `asks for a real email address`, `asks for at least 8 characters when creating an account`, `accepts a good new account`), `LoginLogic.buildRequest` (`builds the register request and leaves the name out when it is empty`, `sends a typed name, trimmed`) |
| US-A2 | As a user, I want to log in with my email and password and stay signed in, so that I can use the app. | AUTH `returns a token for that user when the password is right`, `accepts the email in any letter case`; TOKEN `signs a token that verifies back to the same user id`; AUTH-E2E `returns a token and the user when the password is right`; CLIENT `stores the token and the user, and reads them back`, `sends the saved token with the request`; LOGIN `LoginLogic.buildRequest` (`builds the login request from the email and password`, `never changes the password`), `LoginLogic.validate` (`does not apply the 8 character rule when logging in`), `LoginLogic.nextPage` (`goes to the page named in ?next=`, `goes to the closet when there is no ?next=`) |
| US-A3 | As a user, I want a clear message when my password is wrong, without it revealing whether the email has an account, so that my account stays private. | AUTH `rejects a wrong password`, `rejects an unknown email with the same message as a wrong password`; AUTH-E2E `rejects a wrong password with 401`, `rejects an unknown email with the same 401 message`; LOGIN `401 says the email or password is wrong, whatever the server wrote` |
| US-A4 | As a user, I want clear messages when the email is already taken or the form is wrong, so that I know how to fix it. | AUTH `rejects an email that is already registered, in any letter case`; AUTH-E2E `rejects an email that is already registered with 409`; LOGIN `409 says the email already has an account and suggests logging in`, `400 keeps the server sentence`, `400 without a server sentence asks to check the email and password`, `404 says the sign-in service could not be found`, `a server error mentions the status code`, `no status at all means the server could not be reached`, `LoginLogic.validate` (all cases) |
| US-A5 | As a user, I want to log out, so that nobody else can use my session on a shared computer. | CLIENT `logout clears the session and goes to the login page`; LOGIN `has a signed-in box with a continue link and a log out button` |
| US-A6 | As a user, I want to be sent to the login page when I have no session or it has expired, and come back to the page I wanted, so that I never see a broken page. | MW `rejects a request with no Authorization header`, `rejects an Authorization header that is not a Bearer token`, `rejects a tampered token`, `rejects an expired token`, `rejects a token signed with another secret`, `fails closed with 401 when no user was recorded`; TOKEN `rejects a tampered token (payload changed, signature kept)`, `rejects an expired token`, `rejects a token signed with a different secret`, `rejects garbage`; AUTH-E2E `GET %s without a token returns 401`, `rejects a token that is not valid with 401`, `rejects a tampered token with 401`, `rejects an expired token with 401`, `accepts a valid token`, `keeps /health, the /auth routes and the static pages public`; CLIENT `clears the session and goes to the login page on a 401`, `sends a visitor without a token to the login page, remembering the page`, `lets a visitor with a token stay on the page`, `never redirects the login page itself`; PAGES `%s loads the auth client in its head` (every page except login) |
| US-A7 | As a user, I want my password stored hashed, so that nobody can read it, even from the database (NFR4). | HASH `does not store the plain password`, `verifies the correct password against its hash`, `rejects a wrong password`, `salts, so the same password hashes differently each time`; AUTH `stores the password hashed, and the hash still verifies`; AUTH-E2E `creates an account and returns the user without the password hash` |
| US-A8 | As a user, I want to see and change only my own data, so that other people cannot touch my closet (NFR4). | AUTH-E2E `gives each user their own data`; USERS `finds a user by email`, `finds a user by id`, `returns null for an unknown email or id`; IRON-E2E `keeps another user's queue private and refuses to change it with 403 (NFR4)` |
| US-A9 | As a user, I want a login page that looks like the rest of the app, with the same light and dark theme, so that the app feels consistent. | LOGIN `loads the shared theme, auth client and shell, in that order, in the head`, `has its own centered area, not the main area the shell wraps with the sidebar`, `shows a hanger logo as an SVG and uses no emoji`, `puts the theme toggle in the top bar next to the logo, before the card`, `has the tabs, the form fields and the submit button`, `has a place for field messages and for the form message`, `loads the page logic before the page script`, `%s has no hardcoded hex color`, `login.css only animates transform, opacity and colors`, `login.css keeps hidden elements hidden`, `login.js never uses innerHTML`, `LoginLogic.modeText` (both cases); AUTH-E2E `serves the login page and the shared script without a token` |
| US-A10 | As a user, I want to see which account I am signed in to from any page, so that I know whose closet this is. | ACCOUNT `returns the id, email, name and picture link, never the password hash`, `treats a token for a user that no longer exists as not signed in`; ME-E2E `needs a valid token for both routes`, `GET returns exactly id, email, name and picture link`; PROFILE `is a real button, so the keyboard can open the account pop-up`; POPUP `shows the email, and the name only when there is one`, `is loaded after shell.js, logic first, on every page that mounts the shell`, `is a labelled modal dialog with a close button, Edit, Log out and a form with Save and Cancel`, `closes with Escape, the backdrop and the X, keeps focus inside and gives it back to the button`, `stops the page behind from scrolling, in the middle of a dimmed screen` |
| US-A11 | As a user, I want to change my email and password by confirming my current password, so that I can keep my account up to date. | ACCOUNT `changes the email, trimmed and lowercased, and returns the account`, `changes the password, stored hashed`, `keeps the name when it is not being changed`, `refuses %s with the registration rules`, `refuses an email another user has, in any letter case`; ME-E2E `PATCH changes the email; the same token still works and the new email logs in`, `PATCH changes the password`, `answers 400 for %s`, `answers 409 for another user's email`; USERS `changes only the fields it is given, for that user only`, `refuses an email another user already has, and changes nothing`, `allows a user to keep their own email`, `returns null when updating an unknown id`; POPUP `ProfileLogic.validate`, `ProfileLogic.buildPatch`, `ProfileLogic.describeError`, `ProfileLogic.successText` (all cases), `disables Save while the request is running, then shows a toast and stores the new email` |
| US-A12 | As a user, I want nobody else to be able to change my account or guess my password through it, so that it stays mine (NFR4). | ACCOUNT `refuses a wrong current password with 403 and changes nothing`, `changes only the caller`, `stops password guessing: after 5 wrong tries even the right password waits`, `counts guesses sent all at once`, `forgets earlier wrong tries after a right password`; ME-E2E `answers 403 with a plain message for a wrong current password`, `never lets one user change another, whatever the body says`, `answers 429 after 5 wrong current passwords` |
| US-A13 | As a user, I want my typed password never to be kept or shown anywhere after I save, so that it cannot leak. | POPUP `talks to /auth/me through authFetch, with the password only in the request body`, `empties both password fields as soon as they are read, and again on close` |
| US-A14 | As a user, I want to set my name and a profile picture from a link, and see my first letter when there is no working picture, so that the account feels like mine. | ACCOUNT `changes the name (trimmed) and the picture link, and can clear both`, `refuses the picture link "%s"`, `allows a picture link of 2048 characters and refuses 2049`, `needs the current password for a name or picture change too`; ME-E2E `PATCH sets and clears the name and the picture link`, `answers 400 for %s`, `never lets one user change another, whatever the body says`; USERS `sets, keeps and clears the profile picture link`, `changes the name, also to an empty one, and an update with nothing in it changes nothing`; `tests/unit/contracts/userSchema.migration.test.ts` `gains the columns, keeps the accounts, and can be opened again`; POPUP `ProfileLogic.safeAvatarUrl` (all cases), `shows the same picture or first letter on both avatars, and keeps the letter if the picture fails`, `does not let an older answer from the server overwrite a newer save`; `tests/unit/frontend/shellSidebar.test.ts` `gives the first letter of %j: "%s"` |

## Ironing and care

| ID | User story | Tests |
| --- | --- | --- |
| US-C1 | As a user, I want to see which of my washed clothes need ironing and at what temperature, so that I can iron them without damaging them (FR4). | IRON `lists only my items that are waiting to be ironed`, `shows each task with the care instructions for its fabric`, `is empty when nothing needs ironing`; IRON-E2E `lists a washed item that needs ironing with its temperature and notes`; PAGE `has the queue, the count, the empty and loading state, the message area and a refresh button`, `reads the queue from /ironing and marks an item through /ironing/items/:id/ironed`, `IroningLogic.describeTask` (`turns a queue task into what the card shows`), `IroningLogic labels` (`writes a temperature with the unit`, `counts the waiting items`, `explains the empty queue`) |
| US-C2 | As a user, I want care notes for each fabric (steam for linen, low heat for silk), so that I know how to treat it. The notes are built with the Decorator pattern. | CARE `ignores letter case and spaces around the fabric name`, `gives an unknown fabric a medium temperature of 150 degrees`, `is not fooled by names that exist on every JavaScript object`, `has no extra notes on its own`, `SteamDecorator keeps the temperature and adds a steam note`, `LowHeatDecorator caps the temperature at 110 degrees and adds a note`, `LowHeatDecorator never raises a temperature that is already lower`, `decorators stack and keep every note, in the order they were added`, `are interchangeable with the care they wrap (Liskov)`; RULES `gives %s %i degrees and the notes %j`; IRON-E2E `advises low heat for a delicate fabric`; PAGE `IroningLogic.describeTask` (`keeps the care notes in their order`, `says so when a fabric has no special care notes`, `does not change the task it is given`) |
| US-C3 | As a user, I want to mark an item as ironed so that it goes back to my closet as clean. | IRON `moves the item from the queue to clean`; IRON-E2E `moves an item from the queue to clean when it is marked as ironed`; PAGE `IroningLogic labels` (`confirms that an item is ironed and back in the closet`), `reads the queue from /ironing and marks an item through /ironing/items/:id/ironed` |
| US-C4 | As a user, I want the laundry to send only the clothes that need ironing to the queue and everything else back to clean, so that I only iron what needs it. | RULES `says %p needs ironing`, `says %p does not need ironing`; LAUNDRY `DRYING -> DONE sends items that need ironing to IRONING and the queue`, `restores the statuses and the stage if joining the ironing queue fails`, `does not queue any item for ironing if a status update fails`; IRON `accepts an item that Laundry has just sent to ironing`, `refuses an item that is not in the ironing status with 409`, `never puts the same item in the queue twice`; IRON-E2E `lists a washed item that needs ironing with its temperature and notes` (the cotton shirt goes straight back to the closet) |
| US-C5 | As a user, I want clear messages when something goes wrong on the ironing page, so that I know what happened. | IRON `rejects an item that does not exist with 404`, `rejects an item that is not waiting to be ironed with 409`; IRON-E2E `rejects an item that does not exist with 404`, `rejects an id that is not a number with 400`, `rejects an item that is not waiting to be ironed with 409`, `needs a token`; PAGE `IroningLogic.describeError` (`400 keeps the server sentence`, `400 without a server sentence asks to refresh and try again`, `401 says the session expired`, `403 says only your own clothes can be ironed`, `404 says the item no longer exists and the list was refreshed`, `409 says the item is not waiting to be ironed any more and the list was refreshed`, `a server error mentions the status code`, `no status at all means the server could not be reached`, `reloads the list after 404 and 409 only`); PAGES `ironing.html loads the auth client in its head`; PAGE `calls the API through authFetch, never plain fetch` |
| US-C6 | As a user, I want to see and iron only my own clothes, so that nobody else changes my queue (NFR4). | IRON `lists only my items that are waiting to be ironed`, `refuses another user's item with 403 and leaves it in the queue (NFR4)`, `refuses another user's item with 403`; IRON-E2E `keeps another user's queue private and refuses to change it with 403 (NFR4)`; PAGE `IroningLogic.describeError` (`403 says only your own clothes can be ironed`) |
| US-C7 | As a user, I want an Ironing page that looks and works like the other pages (sidebar, light and dark theme), so that the app feels consistent. | PAGE `loads the shared theme, auth client and shell, in that order, in the head`, `has the main area the shell wraps with the sidebar`, `loads the page logic before the page script`, `%s has no hardcoded hex color`, `ironing.css only animates transform, opacity and colors`, `ironing.css shows temperatures with tabular numbers`, `ironing.css keeps hidden elements hidden`, `ironing.js never uses innerHTML`, `shows the item status with the shared status chip`; PAGES `%s links to the ironing page`; IRON-E2E `serves the ironing page without a token, so it can send you to log in` |
| US-C8 | As a user, I want an empty ironing queue to tell me what happened, where to go next and what the iron settings mean, so that an empty page is not a dead end. | PAGE `splits the empty message into a title and a body without changing the message`, `has a heat guide with the three settings, using the same limits as heatLevel`, `sends the person to the Laundry page and draws the panel with its own styles`, `builds the panel and the illustration with the DOM, and keeps the spinner for loading`, `styles the panel, the soft circle, the guide, the dots and a one-column guide on phones`, `keeps the queue a grid of cards, with no heat groups, rows, photos or iron tip` |
| US-C9 | As a user, I want the page title to be followed straight by the content, the same distance on every page, so that the pages feel consistent. | TITLES (`tests/unit/frontend/pageTitles.test.ts`) `still has the title "%s" as its only h1`, `has no intro sentence under the title`, `keeps the main area, and the noscript nav on the pages that have one`, `is one rule in theme.css, for the plain title and for the outfits header`, `is not changed again by a page stylesheet`, `leaves the login page with its own welcome line` (all six app pages) |
| NFR4 | Hashed passwords, token, own data only. | See US-A7, US-A6 and US-A8 (accounts) and US-C6 (ironing). |

## TDD evidence

The M3 commits on `feature/m3-ironing-frontend` go red, then green, once for each page:

1. `test: login page, logic and error messages (red)`: `loginPage.test.ts` fails (41 failing tests)
   because the new page files do not exist yet.
2. `feat: login page on the shared theme with clear error messages (green)`: `login.html`,
   `login-logic.js`, `login.js`, `login.css`. All login tests pass.
3. `test: ironing page, logic and error messages (red)`: `ironingPage.test.ts` fails (36 failing,
   1 passing) because the page logic, script and styles do not exist yet.
4. `feat: ironing page on the shared theme with clear error messages (green)`: `ironing.html`,
   `ironing-logic.js`, `ironing.js`, `ironing.css`. All tests pass. The e2e check that the page is
   served without a token now looks for the new heading, because the old button text is no longer in
   the static HTML.
5. `docs: ironing and accounts traceability`.

The backend for both modules was built in M2 test first, and its e2e tests (`auth.e2e.test.ts`,
`ironing.e2e.test.ts`) already covered every error status the pages now show (400, 401, 403, 404, 409),
so they were kept as they are and now lock that behaviour in.

## Design pattern: Decorator

The ironing instructions for a fabric are a base instruction plus any number of extras. Without the
pattern, every combination would need its own class (a "steam" linen, a "low heat" silk, and so on).

- `CareInstruction` is the interface: it answers `getTemperature()` and `getNotes()`.
- `FabricCare` is the base. It looks up the hottest safe temperature for the fabric (230 for linen,
  150 for silk, and so on, 150 for a fabric it does not know) and has no notes.
- `CareDecorator` wraps another `CareInstruction` and passes both questions straight through.
- `SteamDecorator` extends it: same temperature, adds the note "Use steam".
- `LowHeatDecorator` extends it: caps the temperature at 110 °C and adds "Use the low heat setting".
  It never raises a temperature that is already lower.

`FabricCareRules.instructionsFor(fabric)` starts from `FabricCare` and wraps it once for each extra
that applies: linen gets `SteamDecorator` (230 °C, "Use steam"); silk gets `LowHeatDecorator`
(150 capped to 110 °C, "Use the low heat setting"). `IroningService` then asks the finished chain
for the temperature and the notes. Because every decorator is also a `CareInstruction`, the service
cannot tell a plain instruction from a wrapped one (the Liskov test in `FabricCare.test.ts`), and
decorators stack and keep their notes in the order they were added. A new care rule is one new small
class and one line in the lists in `FabricCareRules.ts`; nothing that exists is edited.

Other patterns in the project (not part of this module's code): State (`ItemStatusMachine` and its
state classes in Laundry), Strategy (matching rules in Outfits) and Repository (user, item and wear log
storage, with in-memory and SQLite versions that pass the same contract tests).
