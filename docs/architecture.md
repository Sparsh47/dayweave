# Dayweave architecture

Dayweave stores each account’s planner, daily and habit journals and reading notes in a PostgreSQL database. The initial relational design lives in [the Prisma schema](../prisma/schema.prisma).

## Source map

```text
prisma/                   Schema and ordered SQL migrations
src/app/                  Next.js App Router, metadata, styles and login
  api/auth/               Account registration, sign-in and sign-out
  api/workspace/          Authenticated snapshots and feature mutations
  api/search/             Cross-entity PostgreSQL search
  api/backup/             Portable JSON and Markdown downloads and restore
src/components/           Workspace provider, dashboard, navigation, editor and pickers
src/features/
  journal/                Daily text entries, autosave and conflict handling
  habits/                 Exact month grid, independent logs and streaks
  timetable/              Recurrences, local-time slots, focus and daily recap
  books/                  Library, notes, heading extraction and flowcharts
  links/                  Entity links, backlinks and inline reference sync
  settings/               Personalization and backup controls
src/lib/                  Database, session handling, preferences and date helpers
public/brand/             Original mark, wordmark and cover artwork
```

## Request and storage model

A Next.js route handler resolves the signed-in account from an opaque session cookie and scopes every query and mutation to that user. Private LAN mode resolves the local owner directly. The workspace reads its PostgreSQL snapshot with GET /api/workspace?date=YYYY-MM-DD. The serialized snapshot includes settings (the preferences object), activities, logs, books, headings, rules, slots, templates, entities and links. POST /api/workspace accepts an action and payload, checks the request origin and delegates to the owning feature. The browser asks for a compact snapshot. One PostgreSQL statement reads an existing day. Large notes, uploaded covers and long journal entries load from the authenticated document endpoint on demand. The initial server render uses the same compact representation.

Most writes return the changed records in the response. The client updates its last confirmed state and reapplies pending optimistic edits in order. Structural changes can return a full compact snapshot. The client refreshes stale data on focus and requests missing recurring tasks when the day changes.

An account’s date entity holds its daily journal text in the summary field. The first save uses the same per-day transaction lock as check-ins. Later autosaves compare the previous text and update the entry atomically. When another client has edited the entry, the server returns the stored text so the writer can resolve the conflict.

Calendar dates are ISO civil-date strings. Slot starts are integer minutes after local midnight. A recurring rule uses its start date, recurrence JSON and an optional scheduled start. The unique rule/date occurrence key supports repeat materialization. Current time and the configured grace period determine active and skipped states without a background cron process. Explicit completions persist.

A registry row supplies the stable identifier shared by each concrete activity, log, book, heading and slot. A date can use its registry row alone. Directed EntityLink edges have an origin so removing an inline mention preserves an independently created manual link. The reverse index supports backlinks. PostgreSQL full-text search indexes titles and extracted plain text. Tiptap JSON is the source for book headings and summaries. Graph layout metadata is kept separately from prose.

The production image runs migrations before serving Next.js. Compose keeps PostgreSQL on its internal network and its files in a named volume. The JSON backup preserves entity IDs and content for restore. Markdown export provides human-readable copies for use outside Dayweave.
