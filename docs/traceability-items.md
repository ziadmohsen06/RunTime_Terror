# Traceability: Closet Items (FR1 in the item tests)

Maps each user story to the tests that cover it. All paths are relative to `backend/`.

**Source of the stories.** `docs/Milestone1_Idea_and_Architecture.pdf` has no separate closet-items story, so these are **derived** from the existing `ItemService` tests and the Closet Items page (`frontend/items.html`). **Please check them against your team's story list.**

- **SVC** = `tests/unit/ItemService.test.ts`
- **E2E** = `tests/e2e/items.e2e.test.ts`
- **SQLITE** = `tests/unit/contracts/sqliteItemRepository.contract.test.ts`
- **PAGES** = `tests/unit/frontend/pages.test.ts`
- **EDIT-SVC** = `tests/unit/ItemEditDelete.test.ts`
- **EDIT-REPO** = `tests/unit/contracts/itemEditDelete.contract.test.ts` (in-memory and SQLite)
- **EDIT-E2E** = `tests/e2e/itemsEditDelete.e2e.test.ts` (in memory and SQLite)
- **CLOSET-PAGE** = `tests/unit/frontend/itemsPage.test.ts`

| ID | User story | Tests |
| --- | --- | --- |
| US-I1 | As a user, I want to add a clothing item (name, category, color, season, fabric) so that my closet is recorded. | SVC `adds an item with status clean`; E2E `creates and lists items`; SQLITE `creates an item with CLEAN status` |
| US-I2 | As a user, I want a clear error when I leave a required field empty so that I can fix it. | SVC `rejects an item without a name / category / color / season / fabric`; E2E `returns a consistent error for invalid input` |
| US-I3 | As a user, I want to filter my items by category, color and season so that I can quickly find what to wear. | SVC `filters items by category / color / season / multiple criteria`; SQLITE `filters items by category / color` |
| US-I4 | As a user, I want filters to ignore capital letters so that "Shirt" and "shirt" find the same items. | SVC `... ignoring letter case`; SQLITE `... ignoring letter case`; E2E `filters items ignoring letter case` |
| US-I5 | As a user, I want to filter my items by status (clean, dirty, in laundry, ironing) so that I can see what is ready to wear. | SVC `filters items by status`; E2E `filters items by status through the API` |
| US-I6 | As a user, I want to see only my own items so that my closet stays private. | SVC `returns only items belonging to the specified user`; SQLITE `returns only items belonging to the requested user` |
| US-I7 | As a user, I want to open one item and get a 404 if it does not exist so that I know it is gone. | SVC `gets an item by its ID`; E2E `gets one item by id`, `returns 404 for a missing item and 400 for a bad id` |
| US-I8 | As a user, I want to be sent to the login page when my session has expired so that I can log in again. | E2E `rejects a request without a token`; PAGES `items.html loads the auth client in its head` |
| US-I9 | As a user, I want to edit an item (pen button on its card), so that I can fix a mistake. Color and fabric are locked while the item is in the laundry, and status is never editable. *(derived)* | EDIT-SVC `changes the given fields and trims text`, `rejects a blank %s and changes nothing`, `never changes the status`, `locks color and fabric while the item is %s, but still allows the name`; EDIT-REPO `updates only the given fields and keeps id, owner and status`; EDIT-E2E `edits fields and returns the item`, `returns 409 for color or fabric while the item is in the laundry, but allows the name`, `returns 404 for a missing item and for another user's item`; CLOSET-PAGE `sends only the fields that changed, trimmed`, `locks color and fabric unless the item is clean or dirty` |
| US-I10 | As a user, I want to select several items with the Edit button and delete them, and have them removed from my outfits, wear logs and laundry loads, so that nothing points at a missing item. *(derived)* | EDIT-SVC `removes the item and runs every cleaner with the user and item id`, `keeps the item when a cleaner fails, so it can be retried`; EDIT-REPO `removeItem` (outfits, wear logs, loads); EDIT-E2E `takes the item out of outfits, and deletes an outfit that becomes empty`, `takes the item out of wear logs`, `takes the item out of its laundry load, even while washing, and deletes an empty load`, `removes an item from the ironing queue and from suggested loads`, `returns 404 for a missing item and for another user's item, which stays`; CLOSET-PAGE `deletes one after another, never at the same time, and keeps going after a failure`, `summarizes the result and names each item that could not be deleted`, `asks before deleting and says what else is touched` |
| US-I11 | As a user, I want fixed category and season dropdowns (Tops, Bottoms, Jackets, Shoes) in the add form and the filters, so that items are categorized consistently. *(derived)* | CLOSET-PAGE `has a fixed category dropdown in the add form`, `uses the same categories in the filter, plus "All categories"`, `has a season dropdown in the filter with the same seasons as the add form`, `keeps an item's old category in the list while editing, so it is not lost` |
| US-I12 | As a user, I want the "Go to ironing queue" link to be a button, so that it is easy to see and press. *(derived)* | CLOSET-PAGE `shows "Go to ironing queue" as a button that goes to the ironing page`, `%s shows it as a button`; PAGES `%s links to the ironing page` |
| US-I13 | As a user, I want a clear "Authentication required" message when I am sent to the login page, to be brought back to the page I asked for after logging in, and to skip the login page when I am already logged in. *(derived)* | CLOSET-PAGE `says authentication is required and names the page that was asked for`, `shows no message when there is no (valid) page to go back to`, `skips the login page when someone is already logged in` |
| US-I14 | As a user, I want my item photo to show, or a clear note when the link is not an image, so that I know what to fix. *(derived)* | CLOSET-PAGE `only shows photos with an http or https address` |
