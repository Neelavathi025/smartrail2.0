# SmartRail 2.0 Database Reference

SmartRail 2.0 uses a lightweight, zero-cost local JSON persistence layer managed by the Express backend. No external database server or paid API key is required for academic demonstrations.

## Runtime Storage (`server/data/`)

At runtime, the server creates and updates JSON files inside `server/data/` (ignored by `.gitignore` so live booking edits are never committed):

| File | Managed By | Contents |
| --- | --- | --- |
| `server/data/smartrail-db.json` | `server/railwayStore.ts` | Versioned store (v3) holding `stations`, `trains`, `schedules`, `users`, `bookings`, `cancellations`, and `auditLogs`. |
| `server/data/smartrail-tracking.json` | `server/liveTrackingStore.ts` | Demonstration tracking stages, alert preferences, and emitted smart stop alerts. |
| `server/data/smartrail-transfer-rules.json` | `server/journeyRescueEngine.ts` | Admin-configured per-station minimum transfer time overrides (5–180 minutes). |

## Automatic Seeding

Whenever `server/data/` is missing or empty, the backend automatically seeds all records on startup from:

- `src/data/seedData.ts` — 10 Indian railway stations, 23 trains, demo user profiles, and 7 sample bookings (including connecting booking `bk-007`, PNR `7412589630`).
- `src/data/routeSequences.ts` — intermediate station stops and schedule sequences used by connecting search, Live Tracking, and Admin Route Management.

## Files in This Folder

- `README.md` — this overview.
- `schema.json` — structural schema describing the three persisted JSON stores.
- `seed-stations-and-trains.json` — static reference snapshot of the seeded stations, trains, and default station transfer buffers (no personal/account fields).

## Resetting to Clean Seed State

Delete the generated JSON files in `server/data/` and restart the server. SmartRail will automatically recreate them with the default seed data.
