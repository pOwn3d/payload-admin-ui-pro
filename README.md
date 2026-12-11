# @consilioweb/payload-admin-ui-pro

> Adds a themeable shell, a widget dashboard, alternative list views, a command palette, enhanced field controls and an audit trail to the Payload CMS 3 admin panel.

[![npm](https://img.shields.io/npm/v/@consilioweb/payload-admin-ui-pro.svg)](https://www.npmjs.com/package/@consilioweb/payload-admin-ui-pro)
[![license](https://img.shields.io/npm/l/@consilioweb/payload-admin-ui-pro.svg)](https://github.com/pOwn3d/payload-admin-ui-pro/blob/main/LICENSE)
[![Payload](https://img.shields.io/badge/Payload%20CMS-3.x-000000.svg)](https://payloadcms.com)

## About

Payload 3 ships an admin panel built for correctness rather than for the people who spend their day
in it. This plugin adds the layer editors usually ask for next: eight themes, a widget dashboard,
card/gallery/kanban/calendar list views, a `⌘K` palette, richer field controls, and an audit trail
that records who changed what.

Each of the six modules can be switched off independently from the plugin config, and most of the
day-to-day tuning happens in a settings global inside the admin panel rather than in code. The
plugin only touches `config.admin`, `config.endpoints`, collection hooks and two hidden collections
of its own — your collections and data model are left alone.

## Table of Contents

- [Installation](#installation)
- [Quick Start](#quick-start)
- [Modules](#modules)
- [Configuration](#configuration)
- [API Endpoints](#api-endpoints)
- [Collections and Globals](#collections-and-globals)
- [Package Exports](#package-exports)
- [Requirements](#requirements)
- [Access Control](#access-control)
- [Widget SDK](#widget-sdk)
- [Database and updates](#database-and-updates)
- [Upgrading](#upgrading)
- [Maintenance scripts](#maintenance-scripts)
- [Uninstall](#uninstall)
- [Support](#support)
- [License](#license)

## Features

- **8 theme presets** plus a `custom` accent mode, switchable live from the admin panel. Every
  accent is documented in the source with its contrast ratio against white (WCAG AA, 4.5:1).
- **Dashboard builder** — 9 built-in widgets, drag, drop and resize with `@dnd-kit`, layout saved
  per user.
- **5 list view modes** — table, cards, gallery, kanban, calendar — auto-detected from the fields
  a collection actually declares.
- **Command palette** (`⌘K`) over collections, globals, admin pages and recent documents, with a
  server-side search that runs as the caller.
- **Field enhancements** — toggle, status badge, star rating, image preview, relationship card;
  opt-in per field or automatic.
- **Login branding** — background, layout, welcome message, footer, favicon, title suffix.
- **Audit trail** — who did what and when, field names only, never field values; notification bell,
  per-document timeline, analytics widget and webhook rules.
- **Collaboration presence** — who else has this document open.
- **Dark mode toggle** and a **Plugins Hub** that detects the other ConsilioWEB plugins installed.
- **7 UI languages** — English, French, German, Spanish, Italian, Portuguese, Japanese — on both the
  client components and the Payload labels.

## Installation

```bash
pnpm add @consilioweb/payload-admin-ui-pro
```

Peer dependencies, if your project does not already declare them:

```bash
pnpm add payload @payloadcms/ui react react-dom
```

## Quick Start

```ts
// payload.config.ts
import { buildConfig } from 'payload'
import { adminUiProPlugin } from '@consilioweb/payload-admin-ui-pro'

export default buildConfig({
  plugins: [
    adminUiProPlugin({
      branding: {
        loginBackground: 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)',
        welcomeMessage: 'Welcome back',
      },
      listViews: { autoDetect: true },
      fieldEnhance: { aggressive: true },
      activity: { retentionDays: 90 },
    }),
  ],
})
```

Then regenerate the Payload import map — **this step is not optional**:

```bash
pnpm payload generate:importmap
```

The plugin registers its components by string path (`@consilioweb/payload-admin-ui-pro/client#...`).
Payload resolves those paths through `app/(payload)/admin/importMap.js`, so until that file is
regenerated none of the injected components render — no error, just nothing.
Re-run it after every upgrade of this package.

Appearance, dashboard, command palette and journal settings are edited from **Settings > Admin UI Pro**
in the admin panel (`/admin/globals/aup-settings`). Modules, list views and field enhancements are
configured in the plugin config.

## Modules

### Themes (8 presets)

| Theme | `theme.preset` id | Style |
|-------|-------------------|-------|
| Indigo Pro | `indigo-pro` | Deep indigo-violet. Professional, tech-forward. The default. |
| Emerald Nature | `emerald-nature` | Rich green accent. Organic, clean, trustworthy. |
| Slate Corporate | `slate-corporate` | Cool blue-gray. Minimal, enterprise, conservative. |
| Amber Warm | `amber-warm` | Warm golden-orange accent. Energetic, creative, confident. |
| Rose Soft | `rose-soft` | Soft pink-rose accent. Modern, elegant, premium. |
| Ocean Deep | `ocean-deep` | Deep teal-cyan accent. Calm, focused, data-oriented. |
| Crimson Bold | `crimson-bold` | Deep red accent. Strong, confident, media and publishing. |
| Midnight Dark | `midnight-dark` | Ultra-dark. Neon purple on near-black, OLED-optimized. |

Use the id, never the display name: an unknown id makes `getThemeById()` return `null`, no theme
CSS is emitted, and nothing warns. `custom` is also accepted — see `theme.accent` below.

The settings global also exposes a live preview and a small marketplace panel that exports the
current theme as JSON and imports a pasted one, validated against the preset schema.

### Dashboard

Replaces Payload's default dashboard view. Widgets are dragged, dropped and resized with
`@dnd-kit`; the layout is persisted per user in the `dashboard-preferences` collection. A widget spans
up to 12 columns and 8 rows; a change the server refuses or never receives is reported above the grid.

Built-in widgets: `stats` (collection counts), `quick-actions`, `recent-activity`,
`collection-overview`, `welcome`, `bookmarks`, `notes`, `chart` (documents created over the last 30 days, SVG only) and
`activity-analytics` (top collections, top contributors, action breakdown).

Two known gaps in the settings global's **Default Widgets** picker: it offers an `activity-feed`
entry that has no matching built-in widget (the slot renders nothing), and it does not offer
`activity-analytics`, which you can still add from the dashboard's own edit mode.

### List Views (5 modes)

| Mode | Description | Auto-detected when |
|------|-------------|--------------------|
| Table | Payload default | Always |
| Cards | Visual cards with images and badges | A `title`, `name` or `subject` text field, or an upload/`heroImage`/`image`/`thumbnail` field |
| Gallery | Image grid | The collection is an upload collection |
| Kanban | Drag and drop by status | A `select` field named `status` or `_status` |
| Calendar | Monthly grid; drag a card to change its date | A `date` field other than the system timestamps, on a non-upload collection |

A collection is only touched when auto-detection (or your explicit `listViews.collections` entry)
yields more than the table view. The chosen mode is remembered per collection in `localStorage`.

Every view follows the **search, filters and sort of the list**, whose controls stay above it; without
a sort, the newest change comes first. How much each one loads:

- **cards and gallery** — 20 documents per page;
- **kanban** — one column per option of the status field (or per `kanbanConfig.columns`), each with
  its total, 20 cards at a time with **Load more**. Documents with an empty or other value get a
  column of their own;
- **calendar** — the month on screen, up to 1,000 documents (it says so beyond that); `+N` on a day
  unfolds the rest. A document without the date appears on the day it was created.

The calendar groups on, and writes to, one date field: `calendarConfig.dateField`, else
`cardConfig.subtitleField`, else the first editable content `date` field stored at the top level of
the document (rows, collapsibles, unnamed tabs and unnamed groups are looked through; named groups
and tabs are not). A named field that is not a `date` is skipped. A date marked `admin.readOnly`,
`admin.hidden`, `admin.disabled`, `hidden` or `virtual` is never picked on its own, and naming one
shows it read-only. Field-level `access.update` is not checked. Dragging a card changes the day and
keeps the time. `createdAt` and `updatedAt` are never written: with either one, or with no editable
date field, the calendar is read-only and says so. If a save is refused, the view reports it and
reloads.

The non-table views add a toolbar with **saved views** (name the current query, view mode and
columns; stored in Payload preferences, so they follow the user across browsers) and a **CSV
export**. The export re-fetches from the collection's REST endpoint with the search, filters and sort
of the list (not just the page, column or month on screen): it is capped at 500 documents and keeps
scalar fields only. Cells starting with `=`, `+`, `-`, `@`, a tab or a carriage return are prefixed with an
apostrophe so a spreadsheet reads them as text — a value stored through a public form must not
become a formula in the exporting administrator's Excel.

Two further features live inside the views rather than in that toolbar, and neither covers all of
them: **inline editing** of titles and status, in cards and kanban, and **bulk select** with a
bulk-edit modal, in the cards view **only** — gallery, kanban and calendar have no selection.
`useBulkSelect`, `BulkActionBar` and `BulkEditModal` are exported from `./client` if you want to
wire them elsewhere.

**Collections with drafts.** The list views show published documents. When a published document has
a pending draft, a kanban or calendar drag, an inline edit or a bulk edit is saved **into that
draft**: the published version does not change, the view says so, and the card keeps its published
values until you publish. Setting `_status` itself (a kanban on `_status`, or the cards' status
badge and bulk status menu when `cardConfig.statusField` is `_status`, the default) is a publication
or unpublication and is applied as such: publishing puts the pending draft online. With a custom
status field, those controls save into the draft like any other edit.
Because the views show published values, typing the published value again is not seen as a change
and leaves the draft as it is: undo a draft change from the document's edit view.
This relies on the account being able to read drafts: for an account that may update documents but
only reads published ones (a `read` access rule on `_status`), the pending draft cannot be seen, and
an edit from a list view still puts the document back to draft with the draft's content.

### Command Palette

`⌘K` / `Ctrl+K`. Indexes collections, globals, a create shortcut per collection, the dashboard and
account pages, and recent documents from the first four collections.

From three characters, it also queries `GET /api/admin-ui-pro/search` (debounced, rate limited to
30 requests per minute). That search is a `like` match on the fields that name a document — the
collection's `useAsTitle`, `title`, `name` and `filename`, whichever it has as a `text`, `textarea`
or `email` field — and it runs as the caller: documents the account cannot read are not returned.

It queries at most five collections, in config order, and returns at most five results per collection
and fifteen in total. Collections with none of those fields do not count towards the five. When some
are left out, the palette says how many were searched out of how many.

The shortcut key and the number of recent documents come from the settings global. Only `mod+k`,
`mod+p` and `mod+/` are supported; anything else falls back to `⌘K`. With `mod+/`, that key opens the
palette and no longer the shortcuts help. On opening, the palette lists its first twenty entries, then
the recent documents; `0` lists none.

### Field Enhancements

| Field type | Enhanced into | `admin.custom.enhance` | Auto-applied with `aggressive: true` when |
|------------|---------------|------------------------|-------------------------------------------|
| `checkbox` | Toggle switch | `'toggle'` | The field carries no other `admin.custom.enhance` value |
| `select` | Colored badge (field + list cell) | `'badge'` | Name is `status`, `_status`, `state`, `phase` or `stage` |
| `number` | Star rating | `'rating'` | `max` is 5 or 10, and `min` is 0 or left undeclared |
| `upload` | Inline image preview | `'preview'` | Always |
| `relationship` | Card preview | `'card'` | The field is not `hasMany` |

Applies to collections and globals, recursing into `group`, `array`, `row` and `collapsible`
fields. Tabs are not traversed. Collections marked `admin.hidden` are skipped.

The toggle, badge and rating controls follow `readOnly` (including field access) and the disabled
state of the form. A field that already declares its own `admin.components.Field` or `Cell` keeps it.

### Branding

Injected on the login screen and on every admin page: gradient or image login background, centered
or split layout, welcome message, footer text, favicon override, and an app title suffix. Brand
name, logo URL and logo height are set in the settings global rather than in the plugin config.

This module also injects the favicon override and the dark mode toggle into `afterNavLinks`, so
`branding: false` removes those two along with the login page — they are not independent switches.

### Activity and Notifications

- Audit trail on every tracked collection: who, what action, which collection, which document,
  which field **names** changed — never the values, and the fields listed in `SENSITIVE_FIELDS`
  (password, token, apiKey, …) are stripped.
- **Autosaves are grouped**: the autosaves of one editor on one document share one entry for 10
  minutes, which gathers the changed field names and fires the notification rules once. Any other
  write to the document — publishing, for instance — gets its own entry. The grouping is kept in
  memory, so several server instances may write a few more entries.
- Notification bell in the nav with an unread count and a dropdown feed.
- Per-document timeline (the 20 latest entries of that document) and collaboration presence,
  injected into the edit view's `beforeDocumentControls`.
- Comparing and restoring versions is Payload's own **Versions** tab; the plugin adds none.
- Notification rules, configured in the settings global: match an event (create/update/delete), a
  collection slug (or `*`), and optionally a field-equals condition, then POST the action metadata
  to a webhook — fire-and-forget, 5 s timeout, never any field values. The `in-app` channel is a
  no-op: the notification bell already reads the activity log. The target must be `https` and must
  resolve to a public address: loopback, RFC1918, CGNAT and link-local ranges are refused, at input
  time and again at request time, on the initial URL and after every redirect. Add
  `activity.webhookAllowedHosts` when you deliberately notify an internal endpoint — the allowlist
  is honoured by both checks. A URL already stored before the plugin was upgraded is not re-judged
  when you save an unrelated setting (that would freeze the whole global behind one `400`), but it
  is still refused at request time, so it never fires.

### Dark Mode

Light, dark and auto (system preference), toggled from the admin nav and remembered in
`localStorage`. The toggle is injected by the branding module, so `branding: false` takes it away.

### Plugins Hub

A panel in the settings global that detects which other ConsilioWEB plugins are installed — by
looking for their admin nav links — and links to their configuration page or their npm install
command: `payload-admin-nav`, `payload-seo-analyzer`, `payload-maintenance`, `payload-spellcheck`
and `payload-support`.

### Keyboard Shortcuts

| Shortcut | Action |
|----------|--------|
| `⌘K` | Command palette |
| `⌘/` | Shortcuts help dialog (not when `mod+/` is the palette shortcut) |
| `⌘E` | Toggle sidebar |

## Configuration

### Plugin options

| Option | Type | Default | Description |
|--------|------|---------|-------------|
| `enabled` | `boolean` | `true` | `false` returns the incoming config untouched, so the plugin's tables leave your schema — read [Turning the plugin or a module off](#turning-the-plugin-or-a-module-off) first. |
| `userCollectionSlug` | `string` | auto-detected | Slug of the collection that authenticates admin users; both hidden collections build a relationship on it. Resolution order: this option, then `admin.user`, then the first collection with `auth`, then `'users'`. Set it only when auto-detection picks the wrong one. |
| `dashboard` | `false \| DashboardModuleConfig` | enabled | Widget dashboard replacing the default view. |
| `listViews` | `false \| ListViewsModuleConfig` | enabled | Alternative list views. |
| `quickActions` | `false \| QuickActionsModuleConfig` | enabled | Command palette and keyboard shortcuts. |
| `fieldEnhance` | `false \| FieldEnhanceModuleConfig` | enabled | Enhanced field components. |
| `branding` | `false \| BrandingModuleConfig` | enabled | Login page, favicon, title suffix. |
| `activity` | `false \| ActivityModuleConfig` | enabled | Audit trail. |
| `theme.preset` | `string` | `'indigo-pro'` | Default value of the settings global's preset select. |
| `theme.accent` | `string` | — | Default custom accent (HSL). Read **only** when the preset is `custom`; with any other preset the theme's own accent wins. Custom colours are validated as whole colour values — a string that could terminate its CSS declaration is refused, at input time and again before injection. |
| `access.settings` | `Access` | see [Who can write the settings](#who-can-write-the-settings) | Update access on the `aup-settings` global, also applied to reading webhook URLs. |
| `access.permissions` | `(user) => Record<string, boolean \| string> \| Promise<Record<string, boolean \| string>>` | — | Custom permission resolver. The exported `PermissionsCallback` type is narrower (`AupPermissions`), but this is the signature TypeScript actually enforces on the config. See [Access Control](#access-control). |
| `componentPaths` | `{ loginBackground?, faviconInjector? }` | package paths | Override component paths for symlinked monorepo development. |

### Module options

| Option | Type | Default | Description |
|--------|------|---------|-------------|
| `branding.loginBackground` | `string` | — | Image URL or CSS gradient. |
| `branding.loginLayout` | `'center' \| 'split'` | `'center'` | Login card layout. |
| `branding.welcomeMessage` | `string \| false` | — | Heading on the login page. |
| `branding.loginFooter` | `string` | — | Footer text on the login page. |
| `branding.titleSuffix` | `string` | — | Appended to the admin document title as ` — <suffix>`. |
| `listViews.autoDetect` | `boolean` | `true` | Derive the available views from each collection's fields. |
| `listViews.collections` | `Record<string, CollectionViewConfig>` | `{}` | Explicit per-collection configuration; overrides auto-detection for that slug. |
| `fieldEnhance.aggressive` | `boolean` | `false` | Enhance eligible fields without an `admin.custom.enhance` opt-in. |
| `fieldEnhance.toggle` | `boolean` | `true` | Enable the checkbox enhancement. |
| `fieldEnhance.statusBadge` | `boolean` | `true` | Enable the select enhancement. |
| `fieldEnhance.rating` | `boolean` | `true` | Enable the number enhancement. |
| `fieldEnhance.imagePreview` | `boolean` | `true` | Enable the upload enhancement. |
| `fieldEnhance.relationCard` | `boolean` | `true` | Enable the relationship enhancement. |
| `activity.retentionDays` | `number` | `90` | Age cutoff for the purge, and default of **Retention (days)** in the settings global: once the settings are saved, the panel value is the one the cleanup endpoint and the scheduled job apply. `0` or a negative value purges **nothing**. |
| `activity.trackFields` | `boolean` | `true` | Record the names of the changed fields. Default of the matching panel setting, which wins once saved. |
| `activity.retentionSchedule` | `boolean \| string` | `false` | Runs the purge automatically as a Payload Jobs task. `true` schedules it daily at 03:00; a string is used as the cron expression. **Off by default** — see [Database and updates](#database-and-updates) for what switching it on adds to your schema, and what has to run the queue. |
| `activity.retentionQueue` | `string` | `'default'` | Queue the retention job is filed under. |
| `activity.collections` | `string[]` | all | Track only these collections. |
| `activity.skipCollections` | `string[]` | `[]` | Exclude collections, on top of the plugin's own internal ones. |
| `activity.webhookAllowedHosts` | `string[]` | `[]` | Hostnames accepted as notification-webhook targets even though they resolve into private address space. Webhook targets are otherwise refused when they land on loopback, RFC1918, CGNAT or link-local addresses — including after a redirect. Declared in code on purpose: editing the settings global can never widen it. |

`CollectionViewConfig` takes `views` (required), `defaultView`, `cardConfig`
(`imageField`, `titleField`, `subtitleField`, `statusField`, `statusOptions`) and `kanbanConfig`
(`statusField`, `columns`) and `calendarConfig` (`dateField`, `titleField`).

```ts
adminUiProPlugin({
  listViews: {
    autoDetect: true,
    collections: {
      posts: {
        views: ['table', 'cards', 'kanban', 'calendar'],
        defaultView: 'cards',
        cardConfig: {
          titleField: 'title',
          imageField: 'heroImage',
          statusField: '_status',
        },
        calendarConfig: { dateField: 'publishedAt' },
        kanbanConfig: { statusField: '_status' },
      },
    },
  },
})
```

### Declared but not implemented

These fields exist on the config types — so your editor will suggest them — but nothing in the
plugin reads them. They are kept so existing configurations keep type-checking, and are listed here
so nobody spends an afternoon wondering why they do nothing.

| Option | What to use instead |
|--------|---------------------|
| `theme.sync`, `nav.sync` | Nothing syncs with `payload-admin-theme` or `payload-admin-nav`; the Plugins Hub only detects them from the DOM. |
| `dashboard.widgets`, `dashboard.defaultLayout` | Register widgets client-side with `registerWidget` — see [Widget SDK](#widget-sdk). |
| `dashboard.maxWidgets` | Fixed at 20 (`VALIDATION_LIMITS.maxWidgets`), enforced by the save endpoint. |
| `dashboard.allowUserCustomization` | `dashboardConfig.allowCustomization` in the settings global. |
| `listViews.savedFilters` | Saved views are always available on the non-table views. |
| `quickActions.shortcut`, `quickActions.recentDocsCount` | The `commandPalette` group of the settings global. |
| `quickActions.actions`, `quickActions.searchCollections` | No substitute today; the palette is injected without props. |
| `branding.faviconUrl` | `branding.faviconUrl` in the settings global. |
| `componentPaths.loginView` | Only `loginBackground` and `faviconInjector` are read. |

### Runtime vs build-time settings

| Setting | Type | Requires restart? |
|---------|------|-------------------|
| Theme, branding, dashboard, journal retention and field names, command palette, notification rules | Runtime (settings global) | No |
| List Views auto-detect | Build-time (plugin config) | Yes |
| Field Enhance aggressive | Build-time (plugin config) | Yes |
| Activity collections | Build-time (plugin config) | Yes |

## API Endpoints

Registered on Payload's REST route (`/api` by default). Every endpoint but one requires a session
**on the collection named by `admin.user`** — an account authenticated on another auth collection (a
front-office `customers`, `members`…) gets a `403`, not a `200`. Those ten are rate limited per user,
per the quotas below.

The exception is `GET /admin-ui-pro/branding`, which is public by necessity: it serves the login
page, and nobody is authenticated there yet. It answers with a hand-written whitelist of nine
branding values — never the settings global itself.

The limiter runs **after** the access decision, never before, and its counter is keyed on the
caller's collection *and* id. Both halves matter: a caller who is refused must not be able to spend
a bucket, and ids are per-collection sequences on SQLite and Postgres, so a key built on the bare id
would put `users#3` and `customers#3` in one bucket.

| Method | Path | Access | Rate limit | Purpose |
|--------|------|--------|------------|---------|
| `GET` | `/api/admin-ui-pro/branding` | **Public** | none | The nine branding values the login page needs (logo, brand name, login background/layout/message/footer, favicon, theme preset). Positive whitelist: nothing else in the settings global can reach it. |
| `GET` | `/api/admin-ui-pro/collections` | Admin collection | 300/min | Lists non-internal collections and globals for the palette and the widgets. |
| `GET` | `/api/admin-ui-pro/dashboard` | Admin collection, runs as the caller | 60/min | The caller's saved widget layout. |
| `PATCH` | `/api/admin-ui-pro/dashboard` | Admin collection, runs as the caller | 30/min | Saves the layout after strict size and structure validation. |
| `DELETE` | `/api/admin-ui-pro/dashboard` | Admin collection, runs as the caller | 10/min | Resets the layout to the default. |
| `GET` | `/api/admin-ui-pro/search` | Admin collection, runs as the caller | 30/min | `like` search on `useAsTitle`/`title`/`name`/`filename` across up to 5 collections, 15 results max. Answers `{ results, searched, total }`. |
| `GET` | `/api/admin-ui-pro/activity` | Administrators (see below) | 60/min | Paginated audit trail, filtered by `collection`, `docId` and `action`. Answers `403` to everyone else. |
| `DELETE` | `/api/admin-ui-pro/activity/cleanup` | Admin collection **and** an explicit administrator role | 5/min | Deletes entries older than the retention set in the settings global (`activity.retentionDays` until then). |
| `GET` | `/api/admin-ui-pro/presence` | Admin collection, passing `access.admin` and able to read the document | 120/min | Who is currently editing a given key. The key must match `presence:<collection>:<id>`. Editors appear under their `name`, or their e-mail when the account has none. |
| `POST` | `/api/admin-ui-pro/presence` | Same as `GET` | 30/min | Presence heartbeat; entries expire after 60 s. |
| `DELETE` | `/api/admin-ui-pro/presence` | Admin collection | 30/min | Leaves the presence list. |

Presence is kept in memory, per server instance — it does not survive a restart and is not shared
across replicas.

> `activity/cleanup` remains stricter than the audit trail's read rule on one axis: it demands an
> explicit administrator role, so a host that declares no role field at all is denied rather than
> failing open. It now applies the `admin.user` collection check as well, closing the asymmetry
> where an account in another auth collection carrying an `admin` role was refused on read yet
> could still purge the log.

## Collections and Globals

| Slug | Role | Read | Write |
|------|------|------|-------|
| `activity-log` | Audit trail entries. Hidden from the nav. | Members of the `admin.user` collection holding an `admin`/`superadmin` role (case-insensitive, plain strings or `{ value }` entries). Hosts that declare no role field at all keep access. | Create, update and delete are refused for everyone — entries are written by internal hooks and only the retention purge removes them. |
| `dashboard-preferences` | One widget layout per user. Hidden from the nav. | Own row, and only for members of the `admin.user` collection — ids are per-collection sequences, so an id scope alone does not separate `users#3` from `customers#3`. | Update and delete: same rule. Create: members of the `admin.user` collection, **and only for their own row** — the posted `user` must be the caller. The `user` field also refuses to be rewritten afterwards, so a row cannot change hands; `unique` on `user` is what keeps it to one row each. |
| `aup-settings` (global) | All admin-panel settings. Appears under **Settings**. | Public — the login page reads its branding before anyone signs in — **except** the `activityConfig` group, restricted to the `admin.user` collection because it carries webhook URLs, which are bearer credentials. | `access.settings` if set; otherwise members of the `admin.user` collection who pass its `access.admin` and hold the RBAC `settings` permission. `webhookUrl` is read under the same rule. See [Who can write the settings](#who-can-write-the-settings). |

Both collection slugs are fixed. The `user` relationship on each points at the collection resolved
from `userCollectionSlug`.

## Package Exports

| Subpath | Exposes | Environment |
|---------|---------|-------------|
| `.` | `adminUiProPlugin`, `createAdminUiProSettingsGlobal`, `createActivityLogCollection`, `createActivityEndpoints`, `createDashboardPreferencesCollection`, `createDashboardEndpoints`, the RBAC helpers, the security validators, `SENSITIVE_FIELDS`, `VALIDATION_LIMITS` and every config type | Server — imported from `payload.config.ts` |
| `./client` | The `'use client'` components (views, widgets, fields, palette, activity UI) plus `registerWidget` / `getRegisteredWidgets` and the settings/collections caches | Browser — resolved through the Payload import map |
| `./views` | `DashboardView`, `BrandingConfigBridge`, `ListViewsConfigBridge`, `SettingsNavLink` | React Server Components — resolved through the import map |

## Requirements

| Dependency | Version | Peer |
|------------|---------|------|
| Node.js | `>=20.9.0` | engines |
| Payload CMS | `>=3.90.0 <4` | required |
| `@payloadcms/ui` | `>=3.90.0 <4` | required — the field-enhance components import `useField` |
| React and `react-dom` | `^19.0.1` | required |

The floor is `3.90.0`: Payload releases before it carry published security advisories, some of them
critical, and the range of a plugin should not invite a host to stay on one. Development and CI run
on `3.95`, and Payload 4 is not supported yet.

Your Payload version narrows these ranges further. Check the `engines` of `payload` and the peers of
`@payloadcms/ui` and `@payloadcms/next`: recent releases require Node `22.23.5` or later and newer
React 19 and Next.js patch releases.

Next.js is not a peer dependency of this package.

The package ships **ESM only**. `require()` from a CommonJS file is not supported.

`@dnd-kit/core`, `@dnd-kit/sortable` and `@dnd-kit/utilities` are regular dependencies and are
installed for you.

## Access Control

Permissions are resolved per user and consumed by the dashboard, the settings global and the
branding UI.

```ts
import { resolvePermissions, hasPermission } from '@consilioweb/payload-admin-ui-pro'
```

Resolution: `access.permissions` from the plugin config, or else the role table below. The result is
then narrowed by `user.aupPermissions`, if the user document carries one: it can lower a level,
never raise it.

| Role (`user.role` or `user.roles`) | dashboard | listViews | quickActions | fieldEnhance | branding | activity | settings |
|------------------------------------|-----------|-----------|--------------|--------------|----------|----------|----------|
| `admin`, `superadmin` | edit | yes | yes | yes | edit | view | yes |
| `editor`, `author` | view | yes | yes | yes | view | view | no |
| `user`, `viewer` | view | no | no | no | no | no | no |
| Any other role | view | no | no | no | no | no | no |
| No authenticated user | view | no | no | no | no | no | no |
| No role information at all | edit | yes | yes | yes | edit | view | yes |

The last row is the admin preset, so that a project without RBAC is not locked out of its own admin
panel. "No role information" means no `roles` value and no `role` value (missing, `null` or empty).
A `roles` list, even empty, counts as information, and so does a `role` held as a relation or a
number. If your auth collection has an optional role field, give every account a role: an account
left without one is treated as an administrator. Roles are matched case-insensitively, and a `roles`
array may hold plain strings or `{ value }` entries.

An empty-string `role` is ignored in favour of the `roles` array, so `{ role: '', roles: ['editor'] }`
resolves to the editor preset.

```ts
adminUiProPlugin({
  access: {
    // The callback receives the USER, not a { user } wrapper. It may be async.
    permissions: (user) => ({
      dashboard: 'edit',
      settings: user.role === 'admin',
      activity: 'view',
    }),
  },
})
```

> Whatever your resolver returns is merged on top of the admin preset: the modules you omit keep
> their admin value. `settings` is the exception — omitted, it follows the role table. To restrict
> other modules, return them explicitly.

> A resolver that throws, rejects or returns something other than an object **refuses** access, and
> the error is logged with `[admin-ui-pro]`. The synchronous `resolvePermissions` refuses an async
> resolver too: use `resolvePermissionsAsync`.

### Who can write the settings

Without `access.settings`, writing the `aup-settings` global takes all three:

1. an account of the `admin.user` collection;
2. that collection's `access.admin`, if defined, returning true;
3. the `settings` permission above.

`access.settings`, when set, replaces the three checks. Reading a notification `webhookUrl` follows
the same rule as writing, and the exported configuration (**Export / Import**) leaves webhook URLs
out. Importing it on the same site keeps the stored URLs; on another site, add `webhookUrl` to each
webhook rule before importing.

## Widget SDK

`dashboard.widgets` in the plugin config is not implemented. Register widgets from the client
instead, before the dashboard mounts — an `admin.components.providers` entry is the usual place:

```ts
'use client'
import { registerWidget } from '@consilioweb/payload-admin-ui-pro/client'

registerWidget({
  id: 'my-custom-widget',
  name: 'My Widget',
  icon: '🎯',
  component: MyWidgetComponent,
  defaultSize: { w: 6, h: 2 },
})
```

Registered widgets appear next to the built-in ones in the dashboard's edit mode. Duplicate ids are
ignored — the first registration wins.

## Database and updates

This plugin adds collections and a global to **your** Payload config; it does not own your schema,
and it cannot ship migrations for you. Payload resolves migrations from a single directory — the
host application's — so a migration file delivered inside an npm package is never discovered.

- **In development**, `push` (the default on the SQLite and Postgres adapters) syncs the schema for
  you when the plugin's collections appear.
- **In production**, generate and run them yourself: `payload migrate:create` then `payload migrate`.
  Never `push` — Payload skips it as soon as `NODE_ENV=production`, and mixing it with a migration
  ledger triggers a data-loss warning.
- Every release of this plugin states in its [Upgrading](#upgrading) section whether it changes the
  schema. **No release up to 0.7.3 did** — verified, not assumed: `scripts/dev/schema-diff.sh v0.5.0 v0.6.0`
  set-diffs the field `name`/`slug`/`type`/`relationTo` and `unique`/`index`/`required`/`hasMany`/
  `virtual` declarations between two refs, and comes back empty for every tag pair since `v0.4.0`.

Three options make tables appear. The first two are on by default and are the plugin's own storage;
the third brings Payload's job infrastructure with it:

| Option | What it adds |
|--------|--------------|
| `activity` (on by default) | `activity-log`. |
| `dashboard` (on by default) | `dashboard-preferences`. |
| `activity.retentionSchedule` | Payload's own `payload-jobs` collection, plus a `payload-jobs-stats` global — Payload appends both as soon as one scheduled task exists. If your app already uses Jobs, nothing new appears. |

`activity.retentionSchedule` also needs something to drive the queue: `payload jobs:handle-schedules`
followed by `payload jobs:run` (a system cron, a platform scheduled task), or `jobs.autoRun` in your
config. Registered without a runner, the task exists and never fires. This is why it is off by
default rather than on: paying two tables for a purge that would not run is the worse trade.

### Turning the plugin or a module off

A module that is off does not declare its collection, and `enabled: false` declares nothing at all.
The next `push` or `payload migrate:create` then proposes to **drop** those tables, with their data:

| Setting | Dropped |
|---------|---------|
| `activity: false` | `activity-log` |
| `dashboard: false` | `dashboard-preferences` |
| `enabled: false` | both, plus the `aup-settings` global |

To pause the journal and keep its history, use `activity: { collections: [] }` instead: the schema
does not change and nothing is recorded. There is no such switch for the whole plugin: if you turn
it off for a while, do not generate or push a migration in the meantime.

## Upgrading

The releases below say whether they change the schema.

### 0.7.x → next release

**Requirements raised.** `payload` and `@payloadcms/ui` `>=3.90.0 <4`, React `^19.0.1`, Node
`>=20.9.0` — see [Requirements](#requirements).

**`VersionDiff` is removed** from `./client`. Regenerate the import map
(`payload generate:importmap`) before building.

**Schema change: columns removed from the settings global.** Three groups of settings that nothing
read are gone: **Active Modules**, **List Views** and **Field Enhancements**. Use the plugin config
(`dashboard`, `listViews`, `quickActions`, `fieldEnhance`, `branding`, `activity`) instead; a box
unchecked there never switched anything off.

- On SQLite and Postgres, run `payload migrate:create` then `payload migrate`. It drops the
  `modules_enabled_*`, `list_views_config_*` and `field_enhance_config_*` columns of `aup_settings`
  and no other setting. The new code also runs against the old schema (tried on SQLite), so the
  migration can follow the deployment. In development, `push` asks to confirm the removal.
- MongoDB has nothing to migrate.
- `AdminUiProSettingsData` no longer declares `modulesEnabled`, `listViewsConfig` nor
  `fieldEnhanceConfig`.

**Before updating, check Settings → Admin UI Pro → Activity Feed → Retention (days).** That value
now drives the purge. It may differ from `activity.retentionDays` in your code if the settings were
saved before you changed the code, and a shorter value deletes more history at the next purge.

### 0.5.x → 0.6.0

**No schema change. No migration to generate.**

- `POST /api/dashboard-preferences` carrying a `user` other than the caller now returns `403`. If
  you seed dashboard layouts for your team from a script, that write no longer passes as one of your
  administrators — run it through the Local API with `overrideAccess: true`.
- The `user` relationship on `dashboard-preferences` is no longer writable on update, so a row
  cannot change hands. Rows already stored stay updatable: Payload drops the field from incoming
  data and falls back to the stored value.
- The `payload` and `@payloadcms/ui` peer ranges moved from `^3.0.0` to `^3.79.1`. Check the version
  actually installed (`pnpm why payload`), not the range in your `package.json`.

Rows planted before this release are not cleaned up by it. Run
[`npx aup-audit-preferences`](#aup-audit-preferences) once after upgrading.

### 0.4.x → 0.5.0

**No schema change. No migration to generate.**

This one is a security release, and it changes what existing data does rather than what shape it
has. Two things to audit:

**Values already stored are grandfathered — kept, but no longer applied.** Several validators were
tightened (theme colours, CSS values, webhook URLs), and each judges a value only when it is
introduced or changed. That is deliberate: Payload revalidates the whole merged document on every
update, so an unconditional validator would re-judge rows it never saw written and turn the settings
global into a permanent `400` — you could not even change the logo. The safety net is elsewhere: an
unsafe colour is dropped at render time by `generateCustomCSS` / `generateThemeCSS`, and a webhook
target is re-resolved on every fire, redirects included. So nothing unsafe is applied, but the
settings screen still shows the old value and will keep showing it. Open **Settings → Admin UI Pro**,
re-save the colour fields and the webhook URLs, and they go through the current validator.

**One field is not grandfathered.** `branding.loginBackground` refuses a stored value containing
`url(`, `image-set(`, `@import`, `expression(` or `javascript:` — the settings global will not save
at all until that field is fixed, because the value renders on the anonymous login page.

Also worth checking after this upgrade: accounts authenticated on a second auth collection lose
access to every `/api/admin-ui-pro/*` route, to `dashboard-preferences` and to writing the settings
global; back-office roles below administrator lose read access to the `activityConfig` subtree;
self-hosted webhook targets on private address space need `activity.webhookAllowedHosts`; presence
keys must match `presence:<collection>:<id>`; and CSV exports now prefix formula-looking cells with
an apostrophe.

## Maintenance scripts

### `aup-audit-preferences`

`dashboard-preferences.user` is a relationship to one collection, so the database stores a bare id —
and ids are per-collection sequences on SQLite and Postgres, where `users#3` and `customers#3` are
the same `3`. Before the access rules were tightened, `create` accepted any `user` id from any
authenticated account, and `unique: true` made the planted row *the* row the victim's dashboard
reads. The fix closes that door. It does not clean up what came through it.

```bash
# read-only report; exits 2 if it finds orphan rows
npx aup-audit-preferences

# delete the orphan rows
npx aup-audit-preferences --fix
```

Run it from the root of the host application — it loads your Payload config through the `payload`
binary and talks to your database through the Local API, so it works on SQLite, Postgres and Mongo
alike. It reports two things:

- **orphans** — the `user` id matches no document of the `admin.user` collection. Unreachable rows,
  either planted or left behind by a deleted account. `--fix` deletes these.
- **collisions** — the id resolves in the admin collection *and* in another auth collection.
  Reported only, **never** deleted: on any host with two auth collections most of these are
  perfectly legitimate, and deleting them would destroy real layouts.

`--json` gives machine-readable output, `--slug=` targets a custom slug. The exit code is `0` when
there is no orphan left, `2` when a read-only run finds some, and `1` or more when the audit could not
run: nothing is deleted if the admin accounts cannot be read.

## Uninstall

1. Remove `adminUiProPlugin(...)` from your `payload.config.ts`
2. Uninstall the package:

```bash
pnpm remove @consilioweb/payload-admin-ui-pro
```

3. Regenerate the import map:

```bash
pnpm generate:importmap
```

### Data cleanup (optional)

Nothing is removed from your database by uninstalling. What this plugin created:

| Object | Created by |
|--------|-----------|
| `activity-log` collection | the `activity` module |
| `dashboard-preferences` collection | the `dashboard` module |
| `aup-settings` global | always |
| rows in `payload-preferences` with a key starting `aup-saved-views-` | the saved views of the list-views module |

**Check the real table names before dropping anything** (`.tables` on SQLite, `\dt` on Postgres).
Payload derives them from the slug and a `dbName` override changes them, and relationship fields add
`_rels` companions.

**SQLite:**
```sql
DROP TABLE IF EXISTS activity_log_rels;
DROP TABLE IF EXISTS activity_log;
DROP TABLE IF EXISTS dashboard_preferences_rels;
DROP TABLE IF EXISTS dashboard_preferences;
DROP TABLE IF EXISTS aup_settings;
DELETE FROM payload_preferences WHERE key LIKE 'aup-saved-views-%';
```

**PostgreSQL:**
```sql
DROP TABLE IF EXISTS activity_log_rels CASCADE;
DROP TABLE IF EXISTS activity_log CASCADE;
DROP TABLE IF EXISTS dashboard_preferences_rels CASCADE;
DROP TABLE IF EXISTS dashboard_preferences CASCADE;
DROP TABLE IF EXISTS aup_settings CASCADE;
DELETE FROM payload_preferences WHERE key LIKE 'aup-saved-views-%';
```

**MongoDB:**
```js
db.getCollection('activity-log').drop()
db.getCollection('dashboard-preferences').drop()
db.getCollection('globals').deleteOne({ globalType: 'aup-settings' })
db.getCollection('payload-preferences').deleteMany({ key: /^aup-saved-views-/ })
```

**Do not drop** `payload-jobs` or `payload-jobs-stats` on the basis of this plugin: they belong to
Payload, and your application may be using them for something else. They are only relevant here if
you had turned `activity.retentionSchedule` on and nothing else in your app uses Jobs.

## Support

- Issues: <https://github.com/pOwn3d/payload-admin-ui-pro/issues>
- Changelog: <https://github.com/pOwn3d/payload-admin-ui-pro/blob/main/CHANGELOG.md>
- If this plugin saves you time: [buy me a coffee](https://buymeacoffee.com/pown3d)

## License

MIT — [ConsilioWEB](https://consilioweb.fr/services/developpement-web/payload-cms)
