<p align="center"><img src="public/brand/cover.svg" alt="Dayweave, a personal field journal" width="100%"></p>

# Dayweave

Dayweave is a self-hosted personal workspace for planning your day, tracking habits, and turning reading notes into knowledge maps. A timetable block, a habit check-in, and a heading in a book can all point to each other. Open any of them to follow the connection back to its source.

The app runs alongside PostgreSQL on your own machine. Authentication, fonts, diagrams, search, and backups work without an external account or API key.

## Run with Docker Compose

Install Docker with the Compose plugin, then clone the repository and copy its configuration.

```sh
git clone https://github.com/Sparsh47/dayweave.git
cd dayweave
cp .env.example .env
```

Set `POSTGRES_PASSWORD` in `.env` to a unique, URL-safe value. You can generate one with `openssl rand -hex 32`. Start the app and database.

```sh
docker compose up -d --build
docker compose logs -f app
```

Open **[localhost:3000](http://localhost:3000)** and create your account. In password mode, anyone with the site URL can choose **Create an account** to start a separate private planner. Each person signs in with their own email address and password. The first start applies the database migration automatically. Your workspace begins empty. Choose **Load sample day** on the overview if you want to try the features with a connected example.

| Setting | Purpose |
| --- | --- |
| `POSTGRES_PASSWORD` | Database password used to initialize the PostgreSQL volume on first start. |
| `BIND_ADDRESS` | Host interface for the app. The default is `127.0.0.1`. |
| `APP_PORT` | Published web port, default `3000`. |
| `SINGLE_USER_MODE` | Default `false` enables separate accounts, public sign-up and HTTP-only sessions. Set to `true` for a trusted local network where every visitor may access the same workspace. |
| `APP_URL` | Public origin when using a reverse proxy, for example `https://journal.example.org`. Use HTTPS for remote access. |
| `BACKUP_MAX_BYTES` | Maximum backup restore size in bytes. Defaults to 128 MiB. |
| `DATABASE_URL` | PostgreSQL connection for development outside Docker. Compose supplies the app container's connection internally. |

PostgreSQL stores data in the named `dayweave_data` volume. Use `docker compose stop` to pause both services and `docker compose start` to resume. To update, export a backup, run `git pull --ff-only`, then rerun `docker compose up -d --build`.

## Install Dayweave and turn on reminders

Open your Dayweave HTTPS address and sign in on each device.

| Device | Install |
| --- | --- |
| Mac | In Safari on macOS Sonoma or later, use **File → Add to Dock**. In Chrome or Edge, use the install option in the address bar or browser menu. |
| iPhone or iPad | On iOS/iPadOS 16.4 or later, open Dayweave in Safari, choose **Share → Add to Home Screen**, then launch it from the new icon. If offered, select **Open as Web App**. |
| Android | Open Dayweave in a supported browser such as Chrome and choose **Install app** or **Add to Home screen**. |

In the installed app, open **Settings → App & reminders → Enable reminders** and allow notifications. Repeat on each device you want notified. A scheduled 9:00 task is due for a reminder at 8:50 in the device's timetable timezone. This includes recurring blocks and tasks just after midnight. Completed and flexible tasks are skipped. Tap a reminder to open its timetable entry.

Web Push works while the app is closed. The scheduler checks every minute, and delivery time also depends on your network, browser, and OS notification or Focus settings. The app refreshes the device timezone when you reopen it. The offline launch screen lets you retry when connectivity returns. Viewing or changing workspace data requires a connection.

### Running the reminder scheduler

- **Docker Compose** starts the reminder worker alongside the app. Serve the app over HTTPS for other devices. The server creates and stores its Web Push signing keys in PostgreSQL. Back up the database volume to preserve those keys and subscriptions. Portable workspace exports omit device credentials. Set the optional `VAPID_SUBJECT` to a contact HTTPS URL or `mailto:` address.
- **This repository's Vercel + Supabase deployment** uses Supabase Cron and `pg_net` to call the production dispatch endpoint each minute when subscriptions exist. After deploying the app and applying Prisma migrations, the **Supabase reminder scheduler** Actions workflow supports **enable** and **status**. It uses the existing `MIGRATION_DATABASE_URL` repository secret. A successful enable verifies an authenticated HTTP callback. The workflow and SQL pin the production hostname. Forks must replace that hostname and use their own database before enabling. Vercel Cron is unnecessary.

## A day in Dayweave

![The Dayweave overview showing five time blocks, a habit check-in list, and the current book.](docs/images/overview.png)

- **Plan a block.** In **Quick add → Timetable block**, choose a start and duration or keep the task flexible. Add a recurrence and an optional habit or book. The timetable shows the active countdown and marks elapsed, unchecked blocks as skipped after your chosen grace period. You can complete a past block, add a reason, reuse a day template, or run a focus timer.
- **Write about your day.** Open **Journal** or **Quick add → Journal entry** and pick any date. Write a private plain-text entry, even on a day with no plans or habits. Entries save as you type and when you switch days. Look for **Saved** before closing the app. Use recent entries, the calendar, or workspace search to revisit a day. If two devices edit the same entry, you can review the saved version before choosing which to keep.
- **Record what you practiced.** Click a habit cell to check it off. Open its journal to write a dated entry with formatted text, images, code, and linked items. Monthly progress uses checked days against each habit’s target. A target longer than the month uses the number of days available. Extra check-ins count toward the activity total once a goal is met and each habit earns up to 100% toward the monthly summary.
- **Turn reading into a map.** Choose chapters or pages and enter the book’s total. Use **Finish chapter** or **Read through page** in the book to update its percentage. Reaching the total marks the book completed. You can correct counts in **Edit book**. Older books keep their saved percentage until you enter counts. Structure reading notes with headings. A Summary block supplies the map node's description, with the opening paragraph or list item as a fallback. Switch between notes, map, and split views. Click a node to focus its heading, move nodes, collapse branches, or export the map as SVG or PNG.
- **Follow a connection.** Type `[[` in a rich-text editor to find an item. Use `/` to insert a heading, summary, list, image, or code block. The Linked Items picker works alongside the editor, and Backlinks shows incoming references. **⌘K / Ctrl+K** searches across the workspace.
- **Set your rhythm.** Settings controls themes and accent, typography, motion, density, visible modules, dashboard widgets, time format, waking hours, slot length, and optional habit completion from the timetable.

<details>
<summary>See a book and its live heading map</summary>

![Reading notes and their linked heading map in split view.](docs/images/reading-map.png)

</details>

## Export or restore

Open **Settings → Backup & restore**. A JSON download preserves stable IDs, notes, links, preferences, recurrence rules, graph layouts, and templates. The Markdown ZIP contains a readable collection and the complete JSON backup. To move to a different installation, sign in to the destination account, choose either backup format, and confirm restore.

Restore replaces the signed-in account’s workspace in a database transaction. An invalid archive leaves the current data intact. Account credentials and sessions stay with their installation. Locally embedded images travel with the notes. Images that reference external URLs retain those URLs.

## Development

For Vercel deployments, choose a function region near PostgreSQL to keep database round trips short. This repository sets `icn1` (Seoul) in `vercel.json` for the current Supabase region. Change it if your database is elsewhere.

Use Node.js 22.12 or newer and a running PostgreSQL database. Set `DATABASE_URL` in `.env` to the database you want to use.

```sh
npm ci
npx prisma generate
npm run db:migrate
npm run dev
```

```sh
npm test
npm run typecheck
npm run build
```

Next.js App Router and TypeScript serve the interface and authenticated route handlers. Tailwind CSS, shadcn-style Radix components, and Framer Motion power the controls. Tiptap documents, React Flow and Dagre maps, and PostgreSQL full-text search share one entity registry through Prisma. Calendar keys represent local civil dates. Timetable offsets represent minutes from local midnight.

The source map and request lifecycle are documented alongside the full schema. [Architecture](docs/architecture.md) · [Prisma schema](prisma/schema.prisma) · [SQL migration](prisma/migrations/20261209000100_initial/migration.sql)
