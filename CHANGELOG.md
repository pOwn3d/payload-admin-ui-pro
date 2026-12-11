# Changelog

## [0.8.1] - 2026-12-11

Maintenance release: no schema change, no API change.

### Changed

- Stricter clean-up of the login background value: `<` is now removed altogether (write it `%3C` in a
  data URI).
- List views build their `select` query more strictly.
- Tidier build script; the published files are the same.

## [0.8.0] - 2026-12-11

**Requirements raised — check them before updating.** `payload` and `@payloadcms/ui` must be
`>=3.90.0 <4` (was `^3.79.1`), React and `react-dom` `^19.0.1` (React 18 is no longer accepted, as
`@payloadcms/ui` already required 19), and Node `>=20.9.0` (was `^18.20.2 || >=20.9.0`). Payload
releases before `3.90.0` carry published security advisories. No schema change comes with this.

**`VersionDiff` is removed — regenerate your import map** (`payload generate:importmap`). The panel
called a route that does not exist, so it never showed; use Payload's **Versions** tab to compare
and restore. The `./client` export is gone.

**Behaviour change — check who can open Settings → Admin UI Pro after updating.** Writing the
settings is now refused to accounts that could do it before:

- accounts whose role is not `admin` or `superadmin` — including custom names such as `owner` or
  `manager`. Grant them with `access.permissions` returning `{ settings: true }`, or with
  `access.settings`. Only an account with no role information at all keeps the previous fallback;
- accounts the admin collection's `access.admin` keeps out of the panel;
- everyone, while an `access.permissions` resolver throws or rejects. An async resolver is now
  awaited by the settings rules.

**The journal settings of the panel now apply — check Retention (days) before updating.** It drives
the purge from now on, instead of `activity.retentionDays` in your code, which is only its default.

**Schema change.** The **Active Modules**, **List Views** and **Field Enhancements** settings, which
nothing read, are removed from the `aup-settings` global. See the README, *Upgrading*, for the
migration. The plugin config is unchanged.

### Security

- Tightened who can write the settings and who can read notification webhook URLs; webhook URLs are
  no longer part of the exported configuration. Updating is recommended.
- `user.aupPermissions` can only lower a permission level, no longer raise it.
- Activity log entries can no longer be deleted through the API; only the retention purge removes
  them.
- The development script that resets a demo site is no longer part of the published package.
- Presence now asks for panel access and read access to the document, and shows a name rather than
  an e-mail address when the account has one. Updating is recommended.

### Fixed

- **The document history shows the entries of the open document**, however many other documents were
  edited since, and also with text ids (MongoDB, UUID, custom ids). `GET /admin-ui-pro/activity`
  accepts `docId`.
- **Autosaves no longer flood the activity log and the webhooks.** The autosaves of one editor on
  one document share one entry for 10 minutes, and the notification rules fire once for it.
- **Leaving a document removes you from its presence list**, including when the tab is closed; the
  departure used to count as a new heartbeat.
- **Kanban and calendar show more than 20 documents.** The calendar loads the month on screen, the
  kanban each status column with its total and **Load more**, with the columns taken from the options
  of the status field. `+N` on a calendar day now unfolds it.
- **The alternative list views and the CSV export follow the search, filters and sort of the list**,
  and the search and filter controls are no longer hidden.
- **Retention (days)** set in the panel is used by the scheduled purge and the cleanup endpoint, and
  its description no longer promises an automatic deletion when no purge is scheduled.
- **Track changed field names**, unchecked, records no field name. `activity.trackFields` is now read
  as its default.
- The settings of a module turned off in code are no longer shown, and a `retentionDays` outside
  7–365 in the config no longer prevents the settings from being saved.
- **The command palette search finds documents** in collections that do not have both `title` and
  `name`, including on a custom `useAsTitle` field, and keeps apostrophes. The response gains
  `searched` and `total`, and the palette says when only some collections were searched.
- **The palette shortcut chosen in the settings works from the first key press**, the shortcuts help
  lists it, and `mod+/` no longer opens the help at the same time.
- **The number of recent documents is applied**, including `0`, and they are listed on opening on
  sites with many collections too.
- **The command palette and the shortcuts help are visible with the sidebar closed.** They were
  rendered inside it. `react-dom` is now declared as a peer dependency.

- **Editing from a list view no longer takes a published document offline.** On a collection with
  drafts, a published document with a pending draft went back to draft, with the draft's content,
  after a kanban or calendar drag, an inline edit or a bulk edit. The change is now saved into the
  pending draft, the published version stays as it was, and the view says so. Setting `_status`
  itself still publishes or unpublishes.

  Documents already taken offline are not restored by this update: publish them again from their
  edit view.
- **Pressing Enter in an inline edit on a card no longer opens the document**, and a click elsewhere
  on a card while the edit is saving no longer opens it.
- **A widget 7 or 8 rows tall no longer blocks the saving of the dashboard.** The screen and the
  server share the same bounds, and a change that is refused or lost is now reported. The 50,000
  character limit of a layout is enforced.
- **The image preview and the relation card show up**: they load the document behind the id,
  including numeric ids, polymorphic and `hasMany` values.
- **The toggle, status badge and rating fields respect `readOnly` and the disabled state.** They
  also no longer replace a `Field` or `Cell` component the host declared: on such a field yours is
  used again, so regenerate your import map.
- **`aup-audit-preferences` applies `--fix`, `--json` and `--slug`**, and exits `2` or `1` instead of
  always `0`: a CI job that passed may now fail. It stops without deleting anything when the admin
  accounts cannot be read.

### Changed

- `bulkUpdateStatus` also returns `drafted`, the number of successes saved into a pending draft.
- The plugin's two collections declare `versions: false` and its hooks read the settings with an
  explicit `overrideAccess: true`, so neither depends on a Payload default that changes in 4.

## [0.7.3] - 2026-12-10

Recommended update for every install with the `quickActions` module (on by default) or the calendar view.
Nothing to migrate.

### Fixed

- **⌘S / Ctrl+S is handled by Payload alone again.** The plugin bound the same shortcut and clicked
  a form button of its own choosing, which is not always the one that saves: on a collection or global
  with drafts and autosave it could publish the document. The binding and its line in the help
  dialog and the README are gone. Payload's native save shortcut applies.
- **Dragging a card in the calendar view no longer overwrites `createdAt`.** An auto-detected
  calendar now groups on, and writes to, the date field it detected. `createdAt` and `updatedAt`
  are never written: a calendar showing them is read-only and says so. A move now keeps the time of
  day, and a refused save is reported and the view reloaded instead of failing silently.

  Dates marked `admin.readOnly`, `admin.hidden`, `admin.disabled`, `hidden` or `virtual` (directly
  or through their container) are never written: they are skipped by detection, and naming one gives
  a read-only calendar.

  Dates already overwritten are not restored by this update.

### Changed

- **`listViews.collections[slug].calendarConfig` (`dateField`, `titleField`) is now read**, and takes
  precedence over `cardConfig.subtitleField` and `cardConfig.titleField` in the calendar. A calendar
  with no explicit date field now uses the collection's first editable content date instead of
  `createdAt`.
- **Dates inside rows, collapsibles, unnamed tabs and unnamed groups are now detected**, so
  auto-detection offers the calendar view on collections that did not have it before.

## [0.7.2] - 2026-09-29

Documentation release. No code change: nothing to migrate.

### Changed

- **The README credit links to the page about Payload CMS development.** It pointed to the root
  of consilioweb.fr; it now points to https://consilioweb.fr/services/developpement-web/payload-cms,
  the subject of this package.

## [0.7.1] - 2026-09-08

Fixes a packaging defect that made 0.5.0, 0.6.0 and 0.7.0 unusable: a host
application could not build against them. If you are on any of those three,
this is the version to take — and it is the one that finally makes the 0.6.0
security fix applicable.

### Fixed

- **`dist/utils/security.js` imported `../types.js`, which was never emitted.**
  That file is produced by the unbundled tsup pass, which preserves relative
  imports verbatim, and `types.ts` is not one of that pass's entries — it only
  exists inlined inside `dist/index.js`. The host's bundler therefore failed to
  resolve it, on any install that mounts the branding module (the import trace
  runs through `LoginBackground`, which the import map pulls in):
  `Module not found: Can't resolve '../types.js'`.

  What hid it: every other importer of that module uses `import type`, which
  TypeScript erases, leaving nothing in the emitted file. `security.ts` was the
  only one importing a runtime value. Nothing in our toolchain could see it —
  `tsc` and vitest both read `src/`, where the module exists, and tsup has no
  reason to object. It surfaced in someone else's build, after publication.

  `VALIDATION_LIMITS` now lives in `src/utils/validationLimits.ts`, listed in
  that pass's entries. `types.ts` re-exports it, so the public API is unchanged.

### Added

- `scripts/verify-dist-imports.mjs`, wired into `pnpm build`. It walks every
  emitted `.js`/`.cjs`/`.mjs`, extracts the relative imports and fails the build
  when one points at a file that is not there. Run across the seven plugins it
  returned exactly two hits: this one and its twin in `payload-support`.

## [0.7.0] - 2026-09-08 — Controls that say what they are, a boundary that holds, and a log that forgets

Not a security release. Nothing here closes a vulnerability, and if you are still below 0.6.0 that
is the upgrade that matters — this one changes nothing about who can reach what. It is for panels
that have to answer to the EAA or to the RGAA, for anyone who has watched one injected component
take down a whole admin page, and for hosts who need to know what this plugin does to their database
and how to get rid of it. No schema change and no breaking change: upgrade when it suits you.

### Accessibility

- **Twelve inputs, textareas and selects had no accessible name at all.** A `placeholder` is not a
  name — it is a hint, it disappears the moment the field has content, and several assistive
  technologies never announce it. What a screen-reader user got was "edit text", with nothing to say
  what was being edited. The controls: the two config textareas (`ExportImportUI`,
  `ThemeMarketplace`), the nav rename input (`MenuEditor`), the filter and view name inputs
  (`SavedFilters`, `SavedViews`), both fields of the bulk editor (`BulkEditModal`), the bulk status
  select (`BulkActionBar`), the notes textarea (`NotesWidget`), the palette search
  (`CommandPalette`), and both editors of `InlineEditCell` — the last two named after the field
  being edited, since a table cell has no other context to offer. All of them are `aria-label`,
  because none of these controls had a `<label>` to bind to; `src/__tests__/accessibleNames.test.ts`
  additionally asserts that every key they pass through `t()` actually exists in the dictionaries,
  since a missing key makes the helper return the key itself and the screen reader would announce
  "notesPlaceholder".
- **The toggle switch had a label bound to nothing.** `role="switch"` and `aria-checked` were
  already correct, so it announced "switch, off" — correct, and useless, because nothing said which
  setting. The `<label>` next to it carried no `htmlFor`. It now does, and the switch carries
  `aria-labelledby`: `htmlFor` restores the click target (a `<button>` is a labelable element) and
  `aria-labelledby` makes the name unambiguous, the accessible-name algorithm preferring a button's
  own content, which is empty here. The ids come from `useId()` and not from a literal, because this
  component renders once per enhanced checkbox and a localised collection renders it once per
  language tab — duplicated ids would break the very association being created.
- **The focus indicator was invisible.** The stylesheet suppresses the native outline on every input
  of the panel (`outline: none !important`, a selector that reaches Payload's own login form) and
  replaced it with a ring built from `--aup-accent-subtle` — the 12 % wash used for row and card
  hover. Measured against a white input background that is 1.19:1, where WCAG 1.4.11 asks 3:1 of a
  focus indicator. There is now a token of its own, `--aup-focus-ring`, at 70 % in light (3.31:1);
  the same 70 % over Payload's dark elevation-0 would only reach 2.84:1, so the dark declaration is
  90 % (~4.0:1). The hover token is deliberately left where it was — raising the shared value would
  have made every hovered row glaring.
- **The five dialogs were dialogs in name only.** All of them declared `role="dialog"` with an
  `aria-label` and stopped there — a dialog assistive technology announces but does not isolate.
  `Tab` walked straight out into the admin panel behind, which was still there, still clickable and
  still read out; closing one dropped focus to `<body>`, so the next `Tab` restarted from the top of
  the page; and only the command palette closed on `Escape`. The new `useDialogA11y` hook adds
  containment, focus restoration and `Escape` to the onboarding wizard, the shortcuts help, the bulk
  edit modal, the gallery lightbox and the palette, and each now declares `aria-modal="true"` — the
  declaration being a promise the three behaviours are what make true. Only the two ends of the
  focus ring are intercepted, never every `Tab`, so composite widgets keep the browser's own order.
  Four of the five dialogs could previously only be dismissed with the mouse, by clicking the
  overlay; `Escape` is the keyboard equivalent they were missing.
- **The gallery opened its lightbox from an `<img>`.** An `<img onClick>` nested inside the tile's
  `<a>`, cancelling with `preventDefault()` the navigation it was sitting on: an image takes no
  focus and answers no key, so viewing a full-size image required a mouse, and the anchor announced
  "link, open document" for something that did not open the document. Two actions, so two elements
  now — a real `<button type="button">` with `aria-label` around the image for the preview, the
  filename below staying the link to the document, as it always was.

### Fixed

- **The error boundary re-rendered the very children that had just thrown.** `SafeErrorBoundary`
  (`src/utils/SafeProvider.tsx`) returned `this.props.fallback ?? this.props.children ?? null`.
  Called without a `fallback` — which was every intended call site, the docblock advertising a
  "silent catch" — it put the crashed subtree straight back on screen. It threw again, React caught
  again, and after a few cycles React gives up on a boundary that keeps failing and unmounts the
  whole root: the exact opposite of what it promised. The replacement, `AupErrorBoundary`, defaults
  to `null` and never treats `children` as a fallback. It also bumps a `resetCount` used as the
  wrapper `key`, so a reset remounts the subtree instead of resuming the instance that threw with
  the state that made it throw.
- **Sixteen components injected into somebody else's admin panel now fail alone.** The radius is the
  point: `FaviconInjector`, `NotificationBell`, `DarkModeToggle` and `CommandPaletteProvider` sit in
  `afterNavLinks` and render on *every* admin page; the five field enhancements render once per
  field row and `StatusBadgeCell` once per table cell; `LoginBackground` sits in `beforeLogin`, and
  a login page that does not render locks every administrator out of the panel with no way back in
  through the UI. Without a boundary, one exception in any of them takes the whole page with it
  rather than its own corner. Fifteen of the sixteen are wrapped at their own module level through
  `withAupErrorBoundary`, keeping the export name the import map references — Payload mounts these
  straight from the import map, so the plugin never gets to be their parent in the host's tree and
  the module is the only place a boundary fits. `LoginBackground` keeps an explicit boundary whose
  fallback is `children`, and that is safe there precisely because what can throw is its own inner
  component, never the host content Payload put in the slot.
  Two limits stated rather than glossed over: React boundaries only catch throws in render,
  lifecycle and constructors — a rejected promise in an async `useEffect` and a throw in an event
  handler both escape, which is why the login page's fetch also gained a `.catch()` that turns a
  network failure into nothing instead of an unhandled rejection in the administrator's console. And
  the package's five server components (`SettingsNavLink`, `LoginView`, `DashboardView`, and the two
  config bridges) are **not** covered, by a client boundary or by `try`/`catch`: Payload mounts them
  from the import map, so no client boundary can wrap them, and they render static markup from props
  they are handed — no fetch, no parsing, nothing to throw. They are guarded by having nothing to
  guard, not by a boundary.

### Added

- **`activity.retentionSchedule` — the retention window finally purges something.** `retentionDays`
  (default 90) described something that never happened: its only reader was
  `DELETE /api/admin-ui-pro/activity/cleanup`, an endpoint nothing calls on its own. An audit trail
  that records every write on every tracked collection and never forgets is a data-minimisation
  problem that grows by itself, and the integrator who read the option believed it was handled.
  Set to `true` it registers a Payload Jobs task that deletes every `activity-log` entry older than
  `retentionDays` daily at 03:00; a string is taken as the cron expression, and
  `activity.retentionQueue` picks the queue. **Off by default**, and the reasons are in the code:
  declaring one task makes Payload append its `payload-jobs` collection, and a *scheduled* task adds
  the `payload-jobs-stats` global — two tables to migrate on a host that uses no jobs — and a
  scheduled task only fires if something drives the queue (`payload jobs:handle-schedules` then
  `payload jobs:run`, or `jobs.autoRun`). Paying the schema cost on every host to purge nothing on
  most of them was the worse trade. `retentionDays <= 0` purges **nothing** and is not an error:
  emptying the audit trail because a config value was left at its falsy default is a trap, not a
  feature. The cutoff now lives in one place, so the manual endpoint and the nightly job cannot
  disagree about what "older than 90 days" means.
- **`GET /api/admin-ui-pro/branding`, a public endpoint serving nine values instead of the whole
  settings document.** The login page is unauthenticated by definition and needs the logo, the brand
  name, the login background, layout, message and footer, the favicon and the theme preset. It got
  them by fetching `/api/globals/aup-settings` — module toggles, dashboard defaults, menu structure,
  saved themes, notification rules and all — so anything ever added to that global was, by
  construction, on the wire of a page nobody had authenticated on yet. **This closes nothing on its
  own**, and the endpoint's own docblock says so: `access.read` on the global is still `() => true`,
  so an anonymous caller can still read it directly. What it does is turn the login page's needs
  into an explicit, reviewable list, which is the prerequisite for a host to be *able* to gate the
  global later. The whitelist is positive and hand-written on purpose: a `delete settings.x`
  blacklist leaks the next sensitive field somebody adds.
- **`npx aup-audit-preferences`, shipped as a `bin`.** The remediation for the `dashboard-preferences`
  flaw closed in 0.6.0 — that release shut the door, it did not clean up what came through it. The
  script reports **orphans** (a `user` id matching no document of the admin collection: unreachable
  rows, planted or left by a deleted account) and **collisions** (an id resolving in the admin
  collection *and* in another auth collection). `--fix` deletes orphans only; collisions are
  reported and never deleted, because on any host with two auth collections most of them are
  legitimate and deleting them would destroy real layouts. It re-executes itself under the host's
  `payload` bin so a `payload.config.ts` can load, and talks to the database through the Local API,
  so it works on SQLite, Postgres and Mongo alike. `--json` for machine-readable output, `--slug=`
  for a custom slug. The `scripts/` directory now ships in the tarball, minus its tests and its
  dev-only tooling.
- **A CI guard on runtime dependencies.** The only moment the licence of a runtime dependency can
  actually be reviewed is the commit that adds it; after that it ships to every consumer and nobody
  looks again. The `security` workflow now fails on any `dependencies` entry outside the three the
  package actually has (`@dnd-kit/core`, `@dnd-kit/sortable`, `@dnd-kit/utilities`), with an error
  telling the author to check the licence and its transitive tree and to record the addition in the
  same commit. It is an allowlist of three names and not a licence scanner because
  `pnpm licenses --prod` is useless here: pnpm auto-installs the peers into
  `importers['.'].dependencies` and reports `payload`, `@payloadcms/*` and `react` as if they were
  ours.
- **`scripts/dev/schema-diff.sh` — "does this release owe a migration?" answered instead of
  remembered.** It extracts the declarations that actually shape a Payload schema (field `name`,
  collection and global `slug`, `type`, `relationTo`, and the `unique`/`index`/`required`/`hasMany`/
  `virtual` flags) at two refs and set-diffs them; everything else a release touches — `access`,
  `hooks`, `validate`, `admin.description` — is behaviour, and behaviour never needs a migration.
  Comments are stripped before matching, or the docblocks in this package that quote field names in
  backticks make every release look like a schema change. Development only, excluded from the
  tarball. It reports 106 declarations on both sides of `v0.6.0…HEAD`: **this release changes no
  schema.**
- **35 missing translations.** `SavedViews` used five keys that existed in none of the seven
  dictionaries (`savedViews`, `saveView`, `saveCurrentView`, `viewName`, `deleteView`) and leaned on
  `|| 'English literal'` fallbacks, so a German or Japanese panel showed English there regardless.
  The keys now exist in all seven locales and the fallbacks are gone from the input placeholder.
- **107 tests, over six new files** — `accessibleNames`, `errorBoundary`, `dialogA11y`,
  `brandingEndpoint`, `retention` and the pure logic of the audit script. The suite goes from 202
  tests over 14 files to **309 over 20**. The a11y ones are textual assertions on the sources, since
  these components live inside `useEffect` and `react-dom` is not installed here — but each fails on
  the state of the tree before its fix, which is what a guard is for.

### Changed

- **The login page now reads `/api/admin-ui-pro/branding` instead of `/api/globals/aup-settings`.**
  Same values on screen; a new public route appears in your app, and the login page stops requesting
  the settings global. If you proxy, cache or firewall admin API paths, that is one more path to
  know about.
- **`Escape` closes the onboarding wizard, the shortcuts help, the bulk edit modal and the gallery
  lightbox.** They ignored it before. In the wizard, `Escape` skips — the same action as the overlay
  click and the skip button, not a fourth behaviour.
- **In the gallery, keyboard focus on an image tile now opens the preview rather than the document.**
  The image became a button; the filename beneath it remains the link, and is now the keyboard route
  to the document. Mouse behaviour is unchanged.
- **`utils/SafeProvider.tsx` is deleted.** It was never listed as a build entry and never re-exported
  from `./client`, so it was unreachable from outside the package — dead code, not public API.
- **The wrapped components are the same components.** Same export names, same props, same rendering;
  the only visible difference is that one that throws now disappears on its own instead of taking
  the page down, and says why in the console with its name in the message.

### Documentation

- **Four new README sections.** *Database and updates* states what an audit keeps asking and nobody
  writes down: this plugin adds collections and a global to *your* config but does not own your
  schema, and it cannot ship migrations for you — Payload resolves them from the host application's
  single directory, so a migration file inside an npm package is never discovered. `push` in
  development, `payload migrate:create` then `payload migrate` in production, never `push` there.
  It also lists the three options that make tables appear and which of them are on by default.
  *Upgrading* carries a per-version note stating whether the schema changed (so far: never, and now
  verifiably so). *Maintenance scripts* documents `aup-audit-preferences` and why a collision is
  reported and not deleted. *Uninstall* gives the removal steps and the exact SQL and Mongo
  statements for the leftover data, with the warning to check the real table names first (`dbName`
  overrides them and relationship fields add `_rels` companions) and the warning **not** to drop
  `payload-jobs` on this plugin's account — those tables are Payload's, and your application may be
  using them.
- The endpoint table now distinguishes the ten authenticated routes from the one public one, and the
  `activity.retentionDays` / `retentionSchedule` / `retentionQueue` rows say what is purged, on what
  delay, and what has to run for it to happen at all.
- `ExportButton` carries a comment explaining why it is the one list fetch in the package that does
  *not* restrict the fields it requests: the CSV columns are derived from the first document's keys,
  the component has no schema to consult, and a guessed whitelist would silently drop columns —
  a truncated export that looks complete being worse than a heavier fetch.

## [0.6.0] - 2026-09-08 — Ownership on the dashboard preferences, and a peer floor that means something

Fourth audit pass, actor by actor. Both flaws below are in every release published so far, 0.5.0 —
a few hours old — included. The first needs nothing more than an ordinary back-office account, no
role, and writes a row that another administrator's browser then renders; the second needs a second
auth collection and blinds the audit trail rather than reading it. Neither is reachable without an
account: if your panel has one user and your config one auth collection, this is a routine upgrade.

### Security

- **`create` on `dashboard-preferences` was never bound to the row it creates.** `read`, `update`
  and `delete` return a where-clause, so Payload scopes them to the caller's own row; `create` has
  no row to filter against and returned a bare `true` once membership of the `admin.user`
  collection was established, so Payload wrote whatever `user` the body carried.
  `POST /api/dashboard-preferences` is an ordinary REST route — `admin.hidden` takes the collection
  out of the nav, it does not close the API — so **any** account of the admin collection, with no
  role required (`editor`, `author`, `viewer`), could write the preferences row of an administrator
  who had none yet. `layout` is a bare `json` field: `validateLayout` lives in the plugin's own
  `PATCH /api/admin-ui-pro/dashboard` handler and the REST route does not replay it, so a layout
  planted this way escapes every check that handler applies — the widget-count cap, the lowercase
  widget-slug shape, and the `x`/`y`/`w`/`h` ranges. `unique: true` on `user` means there is exactly
  one such row per user, so the row that is planted *is* the one the victim's dashboard reads and
  renders at his next visit. A second door reached the same result on a row that already existed:
  `update` is a where-clause judged against the **stored** document, so it never sees the incoming
  value, and PATCHing your own row with `{"user": <another id>}` handed the row to that user.
  `create` now compares the posted `user` against the session — on the id alone and stringified,
  because `req.user.id` is a number on SQLite/Postgres and a string on Mongo while a JSON body may
  send either — and the `user` field is no longer writable on update, which closes the second door.
  **What to check:** the collection holds one row per user and nothing else, so list it. A row whose
  `layout` you cannot account for — a widget slug you do not recognise, a coordinate outside the
  grid — was not written by the account it names. Deleting it costs its owner nothing but a
  re-arranged dashboard: the view falls back to its default layout and his next save writes a fresh
  row.

- **The audit-trail read spent its rate-limit token before deciding whether the caller was entitled
  to anything.** `GET /api/admin-ui-pro/activity` checked `req.user`, incremented a counter keyed
  `activity-get:<id>`, and only then ran the `find` whose `overrideAccess: false` produced the
  `403`. Ids are per-collection sequences on SQLite and Postgres, so `customers#7` and `users#7` are
  the same `7`: an account on a **second auth collection** (a front-office `customers`, `members`,
  `subscribers`) never read a single log entry and still emptied the bucket of the administrator
  carrying that id, at 60 requests a minute. That route is the only one feeding the notification
  bell, the activity feed, the document timeline and the Activity Analytics widget, and all four
  render empty on a failed fetch — so the administrator's whole audit surface simply looked quiet.
  The handler now applies `canAccessActivityLog`, the collection's own read rule imported rather
  than restated so the two cannot drift, before it touches the counter; it refuses nobody the `find`
  would have refused, with the same `403` and without reaching the data layer. **What to check:** if
  an administrator has reported an empty notification bell or a blank activity feed while the log
  was filling normally, that is the shape this bug had. Nothing is lost — the entries were written,
  only the reads were denied.

### Breaking

- **`payload` and `@payloadcms/ui` peer ranges raised from `^3.0.0` to `^3.79.1`.** Payload releases
  below `3.79.1` carry a pre-authentication account takeover (GHSA-hp5w-3hxx-vmwf) and an SQL
  injection, and a plugin advertising `^3.0.0` told npm that installing one of them next to this
  package was fine. **Check the Payload version actually installed, not the range in your
  `package.json`** (`npm ls payload` / `pnpm why payload`): the advisory is in the dependency, so
  upgrading this plugin without upgrading Payload fixes nothing. The second reason is that `^3.0.0`
  was never true in the first place — the dashboard view is typed with `AdminViewServerProps`, which
  Payload added in `3.24.0`, and the document timeline and the presence indicator mount in
  `admin.components.edit.beforeDocumentControls`, a slot that did not exist before `3.36.0`; on an
  older host those two features rendered nowhere and said nothing about it. Nothing in the package
  needs anything newer than the floor, so the range stays open across the rest of the `3.x` line;
  development and CI run on `3.88`.
- **`POST /api/dashboard-preferences` carrying a `user` other than the caller now returns `403`.**
  Membership of the admin collection used to be the whole rule. If you seed dashboard layouts for
  your team from a script or a migration, that write no longer passes as one of your administrators
  — run it through the Local API with `overrideAccess: true`, which is what a seeding path should
  have been doing anyway.
- **The `user` relationship on `dashboard-preferences` is no longer writable on update.** A row
  cannot change hands. The field is dropped from incoming data and Payload falls back to the stored
  value, so rows already in your database stay updatable and the plugin's own save path — which
  sends `layout` and `version` only — is untouched.

### Changed

- **Per-caller rate-limit keys now carry the caller's auth collection as well as the id**, on all
  ten `/api/admin-ui-pro/*` routes. On the nine routes other than the activity read,
  `isAdminCollectionUser` already refused a foreign collection before the counter, so this is
  defence in depth — with one real exception: that guard deliberately fails open when
  `config.admin.user` is empty, which is the case for hand-rolled configs and for configs Payload
  has not sanitized yet. On such a host two accounts numbering from `1` in two collections genuinely
  shared one bucket. Whether two identities share a rate-limit bucket should not depend on a guard
  placed one line above it. The helper is internal; no exported API changes.

### Added

- **Nine regression tests** for both flaws, in `src/__tests__/fourthPassRegressions.test.ts` —
  including the two assertions that matter most after a fix of this shape: that the limiter still
  holds the administrator it exists to hold, and that the plugin's own dashboard-save path still
  passes the access rule it is now judged by. The suite goes from 193 to 202 tests over 14 files.

### Documentation

- The README compatibility table carries the real floor and the reasons for it, the endpoint section
  states that the limiter runs after the access decision and never before, and the
  `dashboard-preferences` row of the access table describes the write rule that now applies.

## [0.5.0] - 2026-09-08 — Security release

Security release: every version up to and including 0.4.0 carries the flaws below, so this is not
an optional upgrade. The recurring root cause is `!!req.user` used as an admin check — on a host
running a second auth collection next to `admin.user` (a front-office `customers`, `members`,
`subscribers`…), an ordinary signup was enough to reach the plugin's settings, endpoints and
preferences. If your Payload config declares more than one auth collection, audit the settings
global (branding, theme colours, notification rules) and your access logs on
`/api/globals/aup-settings` and `/api/admin-ui-pro/*` before upgrading.

### Security

- **The `aup-settings` global was writable by an account authenticated on any auth collection.**
  `defaultUpdateAccess` checked `req.user`, then called `resolvePermissions(req.user)` — whose
  documented fallback grants full permissions to an authenticated principal carrying no recognised
  role. `/api/globals/aup-settings` is a normal REST route, not an admin-panel-only one, so a
  front-office customer who signed up through your public form could rewrite the login page
  branding (credential phishing served from your own domain), inject custom theme CSS on every
  admin page, and register notification webhooks pointed at their own server. Update now requires
  membership of the collection named by `admin.user` before RBAC is consulted at all. The generous
  fallback for an admin-collection account with an unrecognised role is unchanged.
- **A host-provided `access.permissions` resolver was never called on the settings global.**
  `defaultUpdateAccess` called `resolvePermissions(req.user)` without the plugin config, so the
  README's promise that the resolver feeds the settings global was false: a host who wrote
  `access: { permissions: (user) => ({ settings: user.role === 'owner' }) }` believed writes were
  restricted while the resolver was skipped and the built-in role table decided. The resolver is
  now consulted. **This can remove access that appeared to work** — see Changed.
- **The notification webhook URL was readable by any authenticated account, on any auth
  collection.** The `aup-settings` global is `read: () => true` by design (the login page reads its
  branding before anyone signs in) and the `activityConfig` subtree was gated by `!!req.user`
  alone. A Slack, Discord, Mattermost or n8n incoming-webhook URL *is* the credential: whoever
  reads it can post into the channel it targets. The `conditionField` / `conditionEquals` values,
  which name business fields, and the retention policy leaked with it. Reading that subtree now
  requires the same rule as the audit trail itself (`canAccessActivityLog`: admin collection plus
  an `admin`/`superadmin` role, with the documented fail-open for hosts declaring no role field),
  or the `settings: edit` permission on an admin-collection account.
- **SSRF through the notification webhook (`activity` module).** The only check on `webhookUrl` was
  `startsWith('https://')`, and the send used a bare `fetch` that follows redirects by default. A
  rule pointing at `https://127.0.0.1:8080/…`, `https://169.254.169.254/latest/meta-data/`, or at
  a public URL answering `302` toward one of those, made the Node process issue a POST from inside
  your private network — on every document change, with every error swallowed. Any account able to
  write the settings global (before this release, per the first item, a front-office one) could arm
  it. Webhook targets are now resolved and judged at request time by `assertSafeWebhookUrl`:
  https only, no embedded credentials, loopback / RFC1918 / CGNAT / link-local / IPv4-mapped-IPv6
  literals refused, DNS answers refused when any of them lands in private space, `redirect:
  'manual'` with every hop revalidated, three redirects maximum. Deliberate internal targets are
  declared in code via the new `activity.webhookAllowedHosts`. Stated rather than hidden: DNS
  rebinding between the check and the connection remains possible — closing it needs a pinned-IP
  connect that `fetch` does not expose.
- **The presence endpoints exposed administrators' e-mail addresses and their live editing
  activity to any authenticated account.** `GET`, `POST` and `DELETE
  /api/admin-ui-pro/presence` checked `!!req.user` only, the key space is fully predictable
  (`presence:<collection>:<docId>`), and the `GET` carried no rate limit at all — an enumerable
  read of `userName`, which is the administrator's e-mail, plus who was editing which document in
  real time. The `POST` let the same account register *itself* as an editor on any document, so its
  e-mail appeared in the "X is editing" banner shown to administrators. All three now require the
  admin collection, validate the key against `presence:<collection>:<id>`, and are rate limited
  (GET 120/min, POST 30/min, DELETE 30/min).
- **Stored CSS injection on every admin page through the custom theme colours.**
  `theme.customAccent` was validated on its prefix only (`/^hsl\(\s*\d+/`), which judged the first
  characters and accepted everything after them; `theme.customGreen`, `customAmber` and `customRed`
  had no validation whatsoever. The favicon injector mounts on every admin page and
  `generateCustomCSS` interpolated those values into a `<style>` tag, so a value able to terminate
  its declaration could append arbitrary rules to the whole panel. Colours are now checked at input
  (`validateCssColor`, anchored at both ends) *and* again before injection (`isSafeCssValue` in
  `generateCustomCSS` and `generateThemeCSS`), because a value stored before this release, or
  written through a path that skips Payload validation, never meets a field validator.
- **CSS injection on the unauthenticated login page through `branding.loginBackground`.**
  `validateUrl` accepted anything that merely *started* with `data:image/`, `validateBackground`
  returned early on that branch without ever running `containsDangerousCSS`, and the three
  `background-image: url(…)` interpolations were unquoted. The result is rendered in a `<style>` on
  `/admin` **before authentication**, inside a `position: fixed; inset: 0` pseudo-element: a
  crafted value could close the url token, end the declaration and add its own, giving a full-page
  overlay over the login form (clickjacking, fake re-authentication prompt) and an outbound beacon
  fired by every anonymous visitor of the page. Data URIs are now matched against a complete
  anchored shape (`isSafeDataImageUri`, the single source of truth shared by the validator and by
  `sanitizeCSS`), the dangerous-pattern check runs on **every** branch instead of the gradient one
  only, `image-set()` joins the banned list next to `url()` (same remote-fetch capability, and it
  was reachable from the gradient branch), url tokens are emitted double-quoted with `"` and `\`
  escaped, and `sanitizeCSS` strips `;` from anything that is not a complete image data URI.
- **IDOR on `dashboard-preferences`.** Access control was an id scope
  (`{ user: { equals: req.user.id } }`) with `!!req.user` on create. Ids are per-collection
  sequences on SQLite and Postgres, so `customers#3` and `users#3` are the same `3`: a front-office
  account read, overwrote and deleted an administrator's saved layout, and the `unique` constraint
  on `user` then stopped the victim from recreating it. The dashboard endpoints compounded it by
  running their Local API calls without `req`, i.e. at the elevated `overrideAccess: true` default,
  so the collection's rules never executed. All four operations now require the admin collection,
  and the endpoints forward `req` with `overrideAccess: false`.
- **CSV formula injection in the list-view export.** Cells were quoted on `,`, `"` and `\n` only —
  none of which a formula contains. A value stored by an anonymous visitor through a public
  collection (a contact form, a signup, a support ticket) reached the file bare, and Excel or
  LibreOffice evaluated it in the exporting administrator's session; a `HYPERLINK` payload
  exfiltrates neighbouring cells, that is the personal data of every other exported row. Cells
  beginning with `=`, `+`, `-`, `@`, a tab or a carriage return are now prefixed with an apostrophe
  (plain numbers exempted), and `\r` also forces quoting.
- **`GET /api/admin-ui-pro/collections` disclosed the application schema to any authenticated
  account.** Collections were filtered against the internal slugs but globals were returned whole,
  hidden ones included — the usual opening move of an IDOR sweep on the generated `/api/<slug>`
  routes. Globals now go through the same hidden/skip filter, and the endpoint requires the admin
  collection.
- **`DELETE /api/admin-ui-pro/activity/cleanup` now applies the `admin.user` collection check**,
  closing the asymmetry documented as a known gap in 0.4.0: an account belonging to another auth
  collection but carrying an `admin` role was refused when reading the audit trail yet could still
  purge it. The explicit-administrator-role requirement is unchanged; the handler still deletes
  with `overrideAccess: true`.

### Fixed

- **The audit trail no longer stores a foreign-collection id in its `user` relationship.** That
  relationship points at the admin user collection, but `req.user.id` was written unconditionally:
  a document changed by an account from another auth collection stored, say, a `customers` id in
  it — a dangling foreign key on Postgres, and a row that renders as a completely different person
  in the audit trail. The field is now left empty in that case; `userName` still records who acted,
  so nothing is lost from the trail.
- **`DELETE /api/admin-ui-pro/presence` had no rate limiter** although the README listed all ten
  routes as rate limited. It is now capped at 30/min, matching the POST it pairs with.
- **A theme pasted into the Theme Marketplace whose colours are refused now reports an error**
  instead of silently blanking the `aup-theme-override` style tag and leaving the preview state
  desynchronised from what is rendered.
- **A theme name containing `*/` no longer escapes the CSS comment it is written into** by
  `generateThemeCSS`. Self-inflicted and limited to the pasting user's own browser, but it handed
  the rest of the string to the CSS parser.

### Changed

- **Every `/api/admin-ui-pro/*` endpoint, the `dashboard-preferences` collection and update access
  on the `aup-settings` global now require a session on the collection named by `admin.user`.** An
  account authenticated on another auth collection receives `403` where it used to receive `200`.
  If you were deliberately serving the dashboard, search or presence features to a second auth
  collection, that stops working.
- **A notification webhook whose target resolves into private address space no longer fires.** The
  rule stays stored and the failure is silent, as webhook failures always were. Self-hosted
  endpoints (an internal n8n, a Mattermost on `10.0.0.5`) must be declared in the plugin config as
  `activity.webhookAllowedHosts: ['n8n.internal']` — an exact, case-insensitive hostname match. The
  allowlist deliberately lives in code, so editing the settings global can never widen it.
- **Back-office accounts with an `editor`, `author`, `user` or `viewer` role lose read access to
  the `activityConfig` subtree** of the settings global — the notification rules, their webhook URLs
  and the retention setting. They previously read it as any authenticated principal did.
- **`access.permissions` now decides `settings: edit` on the global.** A resolver that was written
  but never consulted starts applying: accounts it denies lose the ability to save the settings
  global, which they had until now.
- **Custom theme colours must be complete colour values** (`hsl(...)`, `hsla(...)`, `rgb(...)`,
  `oklch(...)`, `#rrggbb`…). A value already in the database is not re-judged when you save an
  unrelated setting — Payload revalidates the whole merged document, so a strict pass over legacy
  values would turn the global into a permanent `400` — but it is dropped at render time and the
  colour simply does not apply. `theme.customAccent` still requires the HSL family, as before.
- **`branding.loginBackground` is the one field where a dangerous pattern is refused even on a
  value already stored.** If your current value contains `url(`, `image-set(`, `@import`,
  `expression(` or `javascript:`, the settings global will refuse to save until that field is
  fixed. This is deliberate: the value renders on the anonymous login page, and grandfathering it
  would keep the hole open.
- **Presence keys must match `presence:<collection>:<id>`** (collection segment up to 64
  characters, id up to 64, `A-Za-z0-9_.-`). The built-in indicator already produces that shape; a
  custom caller using another key gets `{ editors: [] }` on read and `400` on write.
- **CSV exports change shape.** Cells that used to start with `=`, `+`, `-`, `@`, a tab or a
  carriage return now carry a leading apostrophe. Plain numbers such as `-12.5` are exempt, so
  numeric columns still sum, but any downstream parser reading these files should be checked.
- **GitHub Actions are pinned by commit SHA in every workflow, the publish one included** — that
  workflow is the path the npm artifact travels, so a moved tag on a third-party action was a
  supply-chain hole in the released package.

### Added

- **`activity.webhookAllowedHosts?: string[]`** — hostnames accepted as notification-webhook
  targets even though they resolve into private address space. Honoured by both the field validator
  and the runtime guard, so a legitimate internal endpoint no longer has to choose between being
  refused at input and being blocked at send time.
- **`.github/workflows/security.yml`** — dependency audit (`pnpm audit --audit-level high`),
  gitleaks secret scan over the full history, and CodeQL with `security-extended`, on push, on pull
  request and weekly, so an advisory published after a merge still surfaces before the next
  release.
- **`.github/dependabot.yml`** — weekly npm updates and monthly action updates, with major bumps of
  `payload`, `react`, `react-dom` and `next` excluded: those ranges are the package's public
  contract and widening them is a semver decision, not an automated one.

## [0.4.0] - 2026-09-07 — Access control on the audit trail, and an install contract that matches reality

### Breaking

- **The package is ESM only.** `dist/index.cjs` and `dist/index.d.cts` are no longer built or
  published, and the `require` condition is gone from `exports["."]`; `main` now points at
  `dist/index.js`. `require('@consilioweb/payload-admin-ui-pro')` from a CommonJS file fails with
  `ERR_PACKAGE_PATH_NOT_EXPORTED`. That path was already broken — the CJS bundle emitted
  `require('payload/shared')` and `payload` is ESM-only — but it happened to work on Node ≥ 20.19 /
  22.12 through `require(esm)`, so those consumers are the ones this changes. Import the plugin from
  an ESM file; a Payload config is loaded as ESM anyway.

- **`@payloadcms/ui` is now a required peer dependency.** It sat in `peerDependenciesMeta` as
  `optional` while five field-enhance components import `useField` from it. Installs that did not
  already declare it — strict pnpm in particular — will now report a missing peer. Add
  `@payloadcms/ui@^3.0.0` to your own dependencies.

- **`optionalDependencies` removed.** `@consilioweb/payload-admin-nav` and
  `@consilioweb/payload-admin-theme` are no longer pulled in with this package. Neither was ever
  imported (the Plugins Hub detects them from the DOM at runtime), and the pinned `^0.12.0` /
  `^0.2.0` ranges could no longer reach their current releases. If you were relying on them arriving
  transitively, install them yourself.

- **`next`, `react-dom`, `@payloadcms/next` and `@payloadcms/translations` are no longer declared as
  peer dependencies.** None of them is imported by this package. Nothing breaks at install time —
  this only removes constraints — but the announced compatibility matrix changes: the hard
  `next: ^14 || ^15 || ^16` requirement is gone, and `react-dom` is no longer constrained by this
  package. `react` itself is untouched: still declared `^18.0.0 || ^19.0.0`, exactly as in 0.3.0.
  The version you can run in practice is the one your `@payloadcms/ui` release allows — recent ones
  require React 19 — but that is a property of `@payloadcms/ui`, not a constraint this version
  relaxes.

- **`engines.node` narrowed** from `>=18` to `^18.20.2 || >=20.9.0`, aligned with `payload`'s own
  engines. Node 18.0–18.20.1, the entire 19.x line and 20.0–20.8 now produce an install warning,
  and an error under `engine-strict`.

- **The audit trail now enforces access control** (see Security below).
  `GET /api/admin-ui-pro/activity` answers 403 to accounts that are not administrators, and the four
  components that read it — the notification bell, the activity feed, the Activity Analytics widget
  and the Document Timeline — render empty for them instead of failing. The same rule is now the
  `access.read` **and** the `access.delete` of the `activity-log` collection itself, so a direct
  `DELETE /api/activity-log/:id` over the REST API is refused where it used to pass — on a host with
  no role field, any authenticated account could previously delete log rows that way.
  For an account to keep reading or deleting the log it must (1) belong to the collection declared in
  `admin.user` of your Payload config — members of any other auth collection are now refused — and
  (2) hold an administrator role in `user.role` or `user.roles`: `admin` or `superadmin`,
  case-insensitive, as plain strings or as `{ value: 'admin' }` entries. Hosts that declare no role
  field at all are unaffected and keep full access.

- **`DELETE /api/admin-ui-pro/activity/cleanup` now requires an explicit administrator role.** It
  deletes rows, so the fail-open branch is closed on that endpoint: a host declaring no role field at
  all is denied there, while the read path still passes. That role check is the only axis on which
  the cleanup endpoint is stricter than the collection rule. It does **not** apply the `admin.user`
  collection check, and it still deletes with `overrideAccess: true`, so an account belonging to
  another auth collection but carrying an `admin` role is refused when reading the log yet can still
  purge it. That asymmetry is a known gap in 0.4.0; if such accounts exist on your host, keep the
  endpoint behind your own edge rule.

- **An empty-string `role` no longer falls back to administrator permissions.** `getPrimaryRole`
  used to return `''` for an account shaped `{ role: '', roles: ['editor'] }`; `''` is falsy, so
  `resolvePermissions` skipped the role table entirely and applied its no-recognised-role fallback,
  which is `ADMIN_PERMISSIONS`. The empty string is now ignored in favour of `roles`, and that same
  account resolves to `EDITOR_PERMISSIONS`. This narrows permissions everywhere the plugin reads them
  — dashboard, settings, branding, list views — not only on the audit trail. Accounts with an empty
  `role` **and** no `roles` array still fall back to admin, as before.

- **The command palette (⌘K) now returns only documents the caller may read.** A restricted editor
  will see fewer results than before; collections the account cannot read are skipped rather than
  failing the search.

- **`activityConfig` is no longer part of an unauthenticated `GET /api/globals/aup-settings`.** The
  global stays publicly readable — the login page reads its branding before anyone is signed in —
  but that group is now gated on `req.user`. Code of yours reading `activityConfig.retentionDays`,
  `activityConfig.trackFields` or `activityConfig.notificationRules` from an unauthenticated fetch
  now gets `undefined`; send the request with a session.

### Security

- **Notification webhook URLs were readable without an account.** The `aup-settings` global is
  declared `read: () => true`, so an unauthenticated `GET /api/globals/aup-settings` returned
  `activityConfig.notificationRules[].webhookUrl` — a Slack or Discord webhook URL is a bearer
  credential — together with the tracked collection slugs and event rules, to anyone able to reach
  the API. The `activityConfig` group now requires an authenticated session; the rest of the global
  (branding, theme) stays public because the login screen needs it.

- **The audit trail was readable by any authenticated account.** `GET /api/admin-ui-pro/activity`
  only checked that a session existed, then read with `overrideAccess: true` behind a comment
  claiming an admin check had happened above — there was none. Any signed-in user, including one
  belonging to an unrelated auth collection such as a front-office customer or an API client, could
  page through the whole log: administrator e-mail addresses, collection names, document ids and
  changed field names. The handler now forwards `req` with `overrideAccess: false`, so the
  collection's own `access.read` decides, and that rule now also refuses users outside the admin
  user collection.

- **The command-palette search ran fully elevated.** `GET /api/admin-ui-pro/search` called
  `payload.find()` without `req`, and the Local API defaults to `overrideAccess: true`, so the
  result list could surface documents the caller has no right to read. It now searches as the
  caller.

### Added

- **`userCollectionSlug` option in `AdminUiProConfig`.** The activity log and the dashboard
  preferences each build a relationship on the admin user collection, and both hardcoded
  `relationTo: 'users'`. On a host whose auth collection is named `admins`, `staff` or `members`,
  config sanitization threw `InvalidFieldRelationship` and the app would not boot with the plugin at
  all — the only workaround being to disable both the `activity` and `dashboard` modules. Worse and
  silent: a host keeping a non-auth `users` collection next to an `admins` one booted fine, then
  wrote `admins` ids into a relation pointing at `users`. The slug is now resolved as: this option >
  `admin.user` of your config > the first collection with `auth` > `'users'`. Set it only when
  auto-detection picks the wrong one. Sites whose auth collection is already called `users` see no
  schema change and have nothing to migrate.

- **`createActivityLogCollection(slug, userCollectionSlug)`.** The exported factory takes a second
  parameter (default `'users'`) so callers wiring the collection by hand can point its `user`
  relationship at their own auth collection; the plugin now passes the resolved slug.
  `createDashboardPreferencesCollection` already had that parameter — it was simply never passed.
  Existing one-argument calls are unaffected.

- **Unit test suite** — 124 tests in `src/__tests__/` (up from 30) covering the endpoint handlers,
  RBAC resolution, audit-trail access, locale key parity, the six module config transforms and the
  dashboard widget fetches.

### Changed

- **A throwing `access.permissions` resolver is now reported instead of swallowed.** The `catch` was
  empty and the fallback is `ADMIN_PERMISSIONS`, so a resolver that crashed granted *more* access
  than intended, without a single line of log. It now writes
  `[admin-ui-pro] access.permissions resolver threw (…)`. Resolved permissions are unchanged — only
  the console output is new, which matters if your CI fails on warnings. The usual cause was the
  README's own example, written `permissions: ({ user }) => …`: the callback receives the user
  document itself, not a `{ user }` wrapper. The example is corrected; check your server logs after
  editing yours.

- **`"sideEffects": false`** is declared in `package.json`, so bundlers can drop the unused part of
  the `./client` barrel, which re-exports about 50 modules — `@dnd-kit/core` was being kept on every
  admin page for the dashboard's drag and drop alone. No module in this package has a load-time side
  effect; if you imported one purely for its evaluation, it may now be tree-shaken away.

- **README corrections that change what a working configuration looks like**: the eight themes are
  now listed with their real `theme.preset` ids (`indigo-pro`, `emerald-nature`, `slate-corporate`,
  `amber-warm`, `rose-soft`, `ocean-deep`, `crimson-bold`, `midnight-dark`) instead of display names
  that `getThemeById()` resolves to `null` with no warning and no theme CSS; the command-palette
  example uses the real `quickActions.actions: [{ id, label, action: { type: 'url', url } }]` shape
  rather than the `customActions: [{ href }]` form, which does not typecheck; `theme.preset` and
  `theme.accent` are documented in the options reference, with the rule that `accent` is read only
  when `preset === 'custom'`; and the install section now states the mandatory
  `pnpm payload generate:importmap` step, without which none of the components injected by string
  path resolve — no error, just nothing rendered. Re-run it after every upgrade of this package.

### Fixed

- **Document Timeline, Presence Indicator and Version Diff now actually render.** They were injected
  into `admin.components.afterDocument`, which is not a slot Payload knows about; unknown keys are
  dropped in silence, so three features listed in the README have never appeared in the edit view.
  They now mount in `admin.components.edit.beforeDocumentControls`, preserving any component your
  own config already placed there. Version Diff is still added only to collections with `versions`
  enabled.

- **The Stats widget no longer downloads whole collections in order to count them.** It fetched
  `/api/<slug>?limit=0&depth=0`, and in Payload `limit=0` means "disable pagination": the adapter
  returned every row, ran access control and `afterRead` hooks on each, then serialised the lot —
  for up to 8 collections on every visit to `/admin`, since `stats-1` is in the default layout. It
  now calls `/api/<slug>/count`, which applies the same access control, and falls back to
  `?limit=1&depth=0` on 404/405 for builds without that route. If you filter or instrument admin API
  traffic, expect these paths instead of the old one.

- **The dashboard and the command palette no longer fetch complete documents to display a title.**
  `select[...]` is now applied to the Recent Activity widget, the Collection Overview widget and the
  command palette's recent-documents query, each of which pulled full documents — a Lexical body
  weighs 40–50 KB — to render a single line of text.

- **Administrator roles are recognised consistently everywhere.** Three divergent inline checks
  existed (`user.role === 'admin'`, `user.roles?.includes('admin')`, and the normalising
  `getPrimaryRole`), so an account whose role is spelled `superadmin` or `Admin`, or whose `roles`
  array holds `{ value: 'admin' }`, was granted full permissions everywhere but got a 403 on the
  audit trail — an empty notification bell and activity feed for a genuine administrator. All call
  sites now share a single `isAdminRole` implementation. An empty-string `role` also no longer
  shadows a populated `roles` array — which tightens the permissions of accounts shaped that way, see
  Breaking above.

- **Six interface strings were missing from five locales.** `welcomeThemeDesc`,
  `welcomeBrandingDesc`, `welcomeDashboardDesc`, `pluginsActive`, `pluginsAvailable` and
  `pluginsConfigure` fell back to English on the welcome widget and the Plugins Hub in `de`, `es`,
  `it`, `pt` and `ja`.

## 0.2.1 (2026-04-10)

### New Features

#### Dashboard — Bento layout & 2D resize
- **2D grid layout**: widgets can now span both columns AND rows (`w` × `h`).
  Grid uses `grid-auto-rows: 90px` + `grid-auto-flow: dense` so a tall card on
  the left lines up automatically with two short cards stacked on the right.
- **Mouse-driven resize handle**: drag from the bottom-right corner of any
  widget in edit mode to resize on both axes. Snaps to grid units, bounded
  to `w∈[2,12]` and `h∈[1,8]`.
- `addWidget()` now honors the `defaultSize` from `registerWidget()` instead
  of always creating new widgets at 6×2.
- `resizeWidget(id, w, h?)` accepts an optional height parameter.

### Fixes

- `.aup-grid` columns now use `minmax(0, 1fr)` instead of `1fr` so widgets
  with long content can no longer push columns past their share of the
  container width.

### New Features

#### Dashboard
- Dashboard builder with drag & drop (@dnd-kit)
- 10 widgets: Stats, Quick Actions, Recent Activity, Collection Overview, Welcome, Bookmarks, Notes, Chart (SVG), Activity Feed, Activity Analytics
- Widget resizing (1/4, 1/3, 1/2, 2/3, full)
- Widget SDK: `registerWidget()` for custom widgets
- Customizable title and subtitle

#### List Views
- 5 view modes: Table, Cards, Gallery, Kanban, Calendar
- Auto-detection based on collection field types
- Inline editing (double-click on titles/status in cards and kanban)
- Bulk edit modal (mass editing of arbitrary fields)
- CSV export from list views
- Saved Views persisted server-side (Payload preferences)
- Calendar drag & drop for scheduling documents
- ViewSwitcher with localStorage persistence

#### Command Palette
- Cmd+K / Ctrl+K with fuzzy search
- Full-text server-side search (300ms debounce, rate limited)
- Keyboard shortcuts: Cmd+/ (help), Cmd+E (sidebar), Cmd+S (save)
- Custom actions with JS callback support

#### Activity & Notifications
- Audit trail (who did what, when — never logs values)
- Notification bell with dropdown feed and unread count
- Collaboration: presence indicators (heartbeat + colored avatars)
- Document Timeline: per-document modification history
- Version Diff: field-by-field comparison with word-level diff + restore
- Activity Analytics: stats, top collections, top contributors
- Notification rules: webhook fire-and-forget on events

#### Branding & Login
- 8 professional themes with live preview
- Theme marketplace: import/export JSON
- Dark mode toggle (auto/light/dark)
- Login page: gradient, glassmorphism, welcome message, footer
- Design applied on login, forgot password, reset password, create-first-user
- Customizable logo and brand name (replaces "Payload")
- Customizable favicon and title suffix

#### Field Enhance
- Checkbox → Toggle switch
- Select → Colored status badge
- Number → Star rating
- Upload → Inline image preview
- Relationship → Card preview

#### Security & RBAC
- Granular permissions per module/role (admin/editor/user)
- Rate limiting on all endpoints
- SENSITIVE_FIELDS: 20 fields excluded + pattern detection
- CSS sanitization (anti-XSS)

#### Infrastructure
- i18n: 7 languages (en, fr, de, es, it, pt, ja) — client + server
- Plugins Hub: automatic detection of installed ConsilioWEB plugins
- Mobile responsive: tablet (1024px) + mobile (640px)
- 5 Playwright E2E test files
- Complete README with configuration examples

### Bug Fixes

- Fix hydration mismatch (greeting + title deferred to client)
- Fix race condition dashboard prefs vs settings
- Fix ListViewsInitializer timing (MutationObserver fallback)
- Fix "Toggle block" text in collapsibles
- Fix validateLayout prototype pollution check
- Fix duplicate key media/create in QuickActionsWidget
- Fix CollectionOverviewWidget slug detection
- Fix login CSS white labels (selectors scoped to .template-minimal)
- Fix dbName for PostgreSQL enum > 63 chars

## 0.1.0 (2026-04-09)

- Initial release with 6 base modules

## [0.3.0] - 2026-08-08 — Le code peut enfin déclarer sa charte

### Added
- **`theme.preset` et `theme.accent`** dans la configuration du plugin. Jusqu'ici la seule
  source de vérité était le global stocké en base, imposé en `!important` : un consommateur
  n'avait aucun moyen de fixer sa charte depuis son code, il fallait la ressaisir à la main
  dans l'interface sur chaque environnement, sans que rien ne le documente. Ces valeurs sont
  posées en `defaultValue` sur les champs du global : elles s'appliquent tant que personne
  n'a rien choisi, et cèdent dès qu'un choix explicite est enregistré. Ordre de priorité :
  choix de l'utilisateur en base → configuration du code → `indigo-pro`.

### Fixed
- **`branding.loginBackground` n'est plus écrasé par le préréglage en base.** L'ordre de
  résolution était `themeLoginBg || b.loginBackground` : une valeur posée explicitement par
  le consommateur était systématiquement ignorée, et l'option semblait simplement ne rien
  faire. Un préréglage est une valeur *par défaut* — il doit reculer devant un choix explicite.

### Documentation
- **`dashboard.widgets` et `dashboard.defaultLayout` sont signalés comme NON IMPLÉMENTÉS.**
  Les deux champs sont typés, documentés et exportés, et aucune partie du plugin ne les lit :
  `widgets` n'est jamais enregistré dans `widgetRegistry`, `defaultLayout` n'est jamais semé à
  la création d'une préférence. Les déclarer n'a aucun effet, et rien ne le signalait — le
  consommateur ne pouvait le constater qu'en cherchant pourquoi son widget n'apparaissait pas.
  Ils restent en place pour ne pas casser les configurations existantes, avec l'avertissement
  et la voie qui fonctionne réellement (`admin.components.providers`). À implémenter ou à
  retirer en version majeure.

