# Frata — project instructions

Phone-first USD/LL budget tracker. Installable PWA, served as-is from `main` by Cloudflare at frata.cc
(and, until everyone has moved, by GitHub Pages at the old `unnamedh.github.io/qirsh/` address).
README.md has the full feature list, privacy model and file layout; read it first.

## Tech stack

- Plain HTML, CSS and native ES modules. **No framework, no bundler, no build step.**
- All data in `localStorage` (`qirsh.v1`). Nothing loaded from another site. The only network calls are the optional
  reminders' (`js/reminders.js` → `/api/reminders`, served by `worker/`): push address, hour (learned on the phone), time zone and the date of
  the last entry, never amounts or notes. Keep it that way, and keep README and Privacy & terms in step.
- **Animation is GSAP**, served by the app itself: `npm run vendor` copies its browser build to
  `js/vendor/gsap.min.js`, which `index.html` loads as a deferred classic script (as a module it throws).
  Import it from `js/vendor/gsap.js`. Every animation lives in `js/ui/motion.js`: transform aliases and
  `autoAlpha` only, timelines rather than delays, `clearProps` at the end so CSS takes over again, and none
  under reduced motion (tracked by `gsap.matchMedia()`). CSS keeps only state changes such as `:active`.
- Dev tooling only: ESLint 9 (flat config), Prettier 3, Playwright, http-server. Node 20+.

## Commands

- Serve: `npm start` → http://127.0.0.1:8765 (must be http, not file://)
- Test: `npm test` (Playwright; local runs use Windows' Edge via `channel: 'msedge'`, CI uses Chromium).
  Cloud sessions: `PW_CHROMIUM_PATH=/opt/pw-browsers/chromium npm test` to use the pre-installed Chromium.
- Lint / format: `npm run lint`, `npm run format`, `npm run format:check`
- After changing any app file: `npm run stamp` (rewrites `BUILD` in `sw.js`)
- Unit tests and types for the shared core: `npm run test:unit`, `npm run typecheck`

CI (`.github/workflows/ci.yml`) runs lint, format check and tests on every PR.

## Architecture

- `js/main.js` boots: `render()`, "What's new", service worker. It also exposes `window.__qirsh` for tests.
- `js/state.js` owns the single mutable `state`. Mutate it in place, then call `commit()` from
  `js/ui/render.js` (save + full re-render). `render()` alone re-draws without saving.
- `js/events.js` is the only place with DOM listeners: one delegated `click`/`input`/`change`/`keydown`
  handler each, switching on the element's `data-act` (plus `data-v`, `data-id`). New interactions = a
  `data-act` attribute in the HTML string + a `case` here.
- Views (`js/views/*.js`) and sheets (`js/sheets/*.js`) return/assign HTML strings built by concatenation.
  Bottom sheets are dispatched by `sheetKind` in `js/sheets/sheet.js`; the current form lives in `form`.
- Domain logic is UI-free: `money.js` (fmt/parse/convert), `ledger.js` (balances, totals, budgets),
  `advances.js` (paid-for-others + paybacks), `templates.js` (quick add), `report/` (xlsx + csv).
- A `storage` event listener syncs state between two open copies of the app.

## Frata Scouts

The scout group's app has its own repo (`UnnamedH/frata-scouts`). Nothing for it lives here; `js/core/` stays because
Frata's wrappers (`money.js`, `ledger.js`, `accounts.js`, `advances.js`) use it. Put new pure logic there, with a unit test.

## Frata Plus

- Paid features (History → By category and Trends, budgets with several categories) check `hasPlus()` in
  `js/plus.js`. Trends' sums are `js/core/trends.js` (pure, with `unit/trends.test.js`): the month still going on is
  "partial" and left out of the average, and is compared with the same days of last month. History (the list, By category
  and Trends) can show a week instead of a month, with one M/W choice by the date (`hist.period`, `hist.week`,
  `byWeek()` in `views/history.js`; `periodTrend` / `comparePeriod` in the core). The list is free; `syncHistAnchor()`
  keeps the month and the week pointing at the same time. Each category has a `color` (a slot 0-11 of the `--cat-N`
  palette in the CSS), kept with it and repaired in `normalize()` by `withColours()` in `js/core/colors.js`: a colour
  already there is never changed, a new category starts at its emoji's slot and takes the next free one
  (`pickColour`, also used by `addCat`). By category gives every category its own slice; tapping one sets `hist.pie`
  and lists its entries (`spendEntries` in the core, which matches what `sumIn` adds up). Settings → Categories lets
  the person choose each colour (`catColour` / `setCatColour`); two may share one. In Trends, tapping a bar sets
  `hist.trendSel` and lists that period's entries under the chart (`spendEntries` with no category is all spending);
  `trendList` goes on to the full list.
  The unlock code is in `state.unlock.code`, checked offline against `UNLOCK_KEY` in `js/config.js` by
  `js/core/plus.js` (ECDSA P-256). `UNLOCK_KEY` must be the real public key: `unit/config.test.js` fails the build if it's
  missing, null or has a private part (null would make every paid feature free). A code may carry an `e` end day (the
  last day it works; `checkCode(code, key, subtle, today)` judges it by local date, a broken `e` is refused, and
  codes without `e` work for good); `unlock-codes.mjs code … --days N` makes one. `EXTRA_UNLOCK_KEYS` lists more trusted
  public keys (checked by `checkCodeAny`), e.g. the phone's own, for `tools/code-maker.html` (not published; no key
  inside; keep its CSP). Removing a key revokes its codes.
- Recurring entries (`state.recurring`, `js/core/recurring.js`, `js/recurring.js`) are due, never added by
  themselves: Home's Due card adds or skips each one, and the schedule's `next` moves on in the same `commit()`
  as the entry. Setting up a new one needs Plus; existing ones always work (so a restored backup does). Dates are
  local `yyyy-mm-dd` (`ymd()`, never `toISOString()`). Deleting a category or removing an account must move
  recurring entries off it, as it does for entries and budgets.
- Never commit a private key (`*.private.jwk` is ignored). Codes are made with `scripts/unlock-codes.mjs`.
- Tests use the key in `tests/fixtures/plus-test-key.json`: `tests/server.mjs` swaps its public half into
  `js/config.js`, and `plusCode()` / `unlockPlus()` in `tests/helpers.js` sign and type a code.
- Starting over and clearing the examples keep `unlock`. No pop-ups asking for money: Plus is offered only
  where a locked feature is, and in Settings.

## Data model rules

- Currencies are `'USD'` and `'LBP'` internally; the UI says "LL". Conversion uses `state.rate`.
- Accounts live in `state.accounts` (`js/accounts.js`): the main one has the id `wallet` (renamable, never
  removed); others can be added, renamed, marked `savings` or removed. A removed account that has entries
  is only `hidden`, so History keeps its name. Pick accounts with `accounts()` / `pickable()`, never a
  fixed list, and escape account names: people type them.
- LL is **typed in thousands** ("385" = 385,000 LL). Every amount field goes through `parseInput()` /
  `toInput()` in `money.js` and is drawn with `amountField()` / `thousandsInput()` from `js/ui/amount.js`,
  which add the fixed ",000". Only the exchange-rate fields are typed literally.
- An expense's value is `entryValueIn()` / `txCostUSD()` in `money.js`, never raw `amount`: price-first
  expenses store what was paid (`amount`, `amount2`, `back`), the price currency (`priceCur`) and the
  shop's `rate`, so the price is exact and doesn't drift when the app's rate changes.
- **Every entry keeps the `rate` of the day it was saved** (all types except `transfer`, which stores both
  amounts). Totals add `entryValueIn(t, cur)` per entry with `sumIn()` in `ledger.js`, in the currency
  shown, so past months and budgets don't move when the app's rate changes. Converting a total at
  `state.rate` (`fmtDisp`) is only for what you hold now: balances and what is still owed.
- Transaction `type`: `expense`, `income`, `transfer` (exchange = transfer with `from === to`),
  `advance` (paid for someone, not spending), `repay` (payback, linked by `advanceId`, not income) and
  `adjust` (balance-only correction: signed `amount`, `target`). Counted corrections are ordinary
  expense/income entries with `correction: true`.
- Any new persisted field **must** be handled in `normalize()` in `state.js`: data comes from old
  versions and imported backups, so validate and default everything. Never throw on bad data.

## Code style

- Prettier: 2 spaces, single quotes, 110-char lines, LF. kebab-case file names, camelCase identifiers.
- Escape every user-provided string with `esc()` from `util.js` before putting it in HTML.
- Module-level `let` exports are changed through `setX()` helpers (importers can't reassign bindings).
- Wrap `localStorage` access in try/catch (private mode / full storage); empty catches are allowed.
- Each file starts with a one-line `/* ... */` comment saying what it is for. Comments explain _why_.
- User-facing text is plain, friendly English with British spelling ("colour", "Uncategorised").

## Hard constraints

- **CSP** in `index.html`: no inline scripts, nothing from other origins (fonts are in `fonts/`).
  `tests/privacy.spec.js` enforces this. Inline `style=` is allowed.
- **New app file?** Add it to the `APP` list in `sw.js`, then `npm run stamp`.
  `tests/precache.spec.js` fails if a file is missing from `APP` or `BUILD` is stale.
- **No `theme_color` in Frata's manifests, on purpose.** Chrome colours an installed Android app's gesture bar
  with it, there is no dark version, so a light one leaves a light strip under a dark app. Without it,
  Android follows the phone's light or dark mode. The page's `<meta name="theme-color">` tags still colour
  the status bar. Don't add it back.
- **App icons** come from `scripts/icon.svg` via `npm run icons`, which also writes `icons/<colour>/` and
  `manifest-<colour>.webmanifest` for each preset accent. Rerun it after changing the icon, the presets or
  `manifest.webmanifest`; `tests/precache.spec.js` checks the copies match.
- **frata.cc** is deployed by Cloudflare from `main` (`wrangler.jsonc`, no build step). Only the paths
  let back in by `.assetsignore` are published; a new top-level app file or folder must be added there.
- **Names are escaped.** Every account, category, note or buyer name that goes into HTML goes through `esc()`
  (`thousandsInput()` and `toast()` already escape their text, so don't escape twice). `tests/safety.spec.js` checks it.
- **CSV cells are guarded.** `csvCell` in `js/report/monthly.js` prefixes `'` to text starting with `=`, `+`, `-`, `@` or
  a tab, so a spreadsheet won't run it as a formula; plain numbers (even negative) are exempt. XLSX stores text as text.
- **`_headers` stays published.** It sets the security headers (HSTS, `X-Frame-Options: DENY`, `frame-ancestors 'none'`,
  `nosniff`, `no-referrer`); keep `!/_headers` in `.assetsignore`. `tests/headers.spec.js` fails if either is missing.
- **`window.__qirsh` is for dev hosts only** (`isDevHost()` in `js/core/dev-host.js`: `localhost`, `127.0.0.1`). Never expose it
  elsewhere. It is tidiness, not a security boundary.
- **Plus expiry is optional** and judged with the `today` passed in (never `toISOString()`); old codes with no `e` must keep working.
- **Views and sheets are redrawn, so a CSS transition never sees a state change.** `js/ui/motion.js` animates it with
  GSAP instead (FLIP): `drawView()` and `drawSheet()` call `noteBefore()` / `playAfter()` (a `.seg` highlight slides, a
  toggle's chevron turns and its panel fades in, pie slices and Trends bars ease), and a tap that closes an open panel
  fades it out first (`closePanel()`). Content that slides or fades in uses `opacity`, not `autoAlpha`, so it is
  readable and tappable from its first frame. Tests slow GSAP with `gsap.globalTimeline.timeScale()` and read its
  tweens through `window.__qirsh.gsap`. A toggle with `aria-expanded` needs `aria-controls` naming its panel's id for that. Tests that read state right
  after tapping a closing toggle must wait (`expect.poll`), since the change lands when the fade ends.
- **Small guideline details:** tappable non-buttons (`[data-act]`, the ring) keep `touch-action: manipulation`; the
  "Skip to content" link and `<main id="main">` stay; placeholders and "Saving…"-style notices end with `…`.
- **New feature or substantial bug fix?** Add an entry at the top of `CHANGELOG` in `js/changelog.js`
  (next `v`, today's date, short plain bullets). It pops up as "What's new" for everyone after the update,
  so leave out small or hidden fixes, tips and notes that already explain themselves, and layout tweaks.

## Testing

- Specs in `tests/*.spec.js`, grouped by feature. Import `test`, `expect`, `openApp`, `appState` from
  `tests/helpers.js`: its `test` fails on any uncaught page error, and `openApp` seeds localStorage and
  suppresses "What's new".
- Drive the UI by `data-act` selectors (`[data-act=fsave]`) and inspect via `window.__qirsh`.
- Devices emulate a Pixel 7. `tests/server.mjs` can simulate slow networks and fake releases under
  `/t/<id>/` for offline/update tests.

## Git workflow

- Branch from `main` as `feature/<name>`, `fix/<name>` or `refactor/<name>`; open a PR; merge when CI passes.
- Commit subjects: imperative, sentence case, plain English, no prefixes
  (e.g. "Track money paid for others and paybacks").
- Preview a branch on a phone: `https://raw.githack.com/UnnamedH/qirsh/<branch>/index.html`.
