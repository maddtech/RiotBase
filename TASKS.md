# RiotBase — Active Tasks

## 🤖 AI Agent Guardrails (READ FIRST)

- **Review Roadmap:** Please read the ROADMAP.md to stay updated on current direction of the project.
- **Active Scope:** Only execute tasks under **Phase 1: Current Sprint**. Do not modify database schemas or UI components for **Phase 2** or **Backlog** items unless explicitly instructed.
- **Tech Stack Constraints:** FastAPI backend, SQLite (keep WAL mode intact), React + TypeScript + Tailwind CSS frontend. Do not introduce new third-party SaaS dependencies or external auth providers.
- **Completion Protocol:** When a task is verified working, check its box (`[x]`), add a brief note of modified files under **Completed**, and stop before picking up the next task.

---

## Phase 1 : v1.2.0 - Module 1: Band Fund & Member Reimbursement Ledger (`feature/band-ledger`)

- [x] **Additive Migration & Isolated Module Model:** `ledger_entries` table with integer-cent precision and safe `ondelete="SET NULL"` foreign keys to `events` and `users` under `backend/app/modules/ledger/`.
- [x] **Band Fund Ledger & Member Reimbursements API:** Summary math (`Band Fund Cash`, `Owed to Members`, `Net Available Budget`, per-member contributions/reimbursements, Event P&L, category breakdown), filterable entry CRUD, member expense submissions (`pending` queue + admin approve/reject), and `/reimburse` settle-up endpoint guarded by `require_module("ledger")`.
- [x] **Lazy-Loaded Frontend Ledger UI:** `LedgerPage` registered in `MODULE_REGISTRY` with KPI summary strip, filterable Transactions ledger + CSV export, Member Contributions & Settle Up modal, Expense Approvals / My Submissions workflow, and Show P&L & Category Budget views.
- [x] **JSON Backup Integration & Verification:** Include `ledger_entries` in band backup export/import (regardless of toggle state), verify app works cleanly with module ON or OFF, and rebuild Docker container.

## Phase 2 : v1.3.0 - Module 2: DIY Rolodex & Scene Networking (`feature/band-rolodex`)

- [x] **Band Contact Rolodex (`rolodex` module):** Isolated `app/modules/rolodex/` schema, additive Alembic migration, and CRUD API guarded by `require_module("rolodex")` for promoters, talent buyers, sound engineers, photographers, press, and sister bands tagged by city, state, and genre.
- [x] **Regional Scene & Bill-Building Finder:** Filter contacts and sister bands by city/market to assemble multi-band bills when routing out-of-town shows.
- [x] **Outreach Tracker & Backup Integration:** Track booking pitch status (`Not Contacted`, `Reached Out`, `Follow Up`, `Confirmed`) linked to target cities or venues, with JSON backup export/import support and lazy-loaded frontend UI.

## Completed

- **Security & Deployment Fixes (v1.3.1 — `release/v1.3.1`):** Required a real `SECRET_KEY` at startup, passed `WORKERS`, `SMTP_*`, and `GOOGLE_PLACES_API_KEY` through Docker Compose, and updated the README install version and security notice.
  - Modified: `.env.example`, `Dockerfile`, `docker-compose.yml`, `README.md`, `ROADMAP.md`, `backend/app/config.py`, `backend/app/main.py`, `backend/app/sentry_init.py`, `frontend/src/instrument.ts`, `frontend/vite.config.ts`.
- **Instance Admin Settings Backup & Restore (`feature/admin-settings-backup`):** Added Instance Admin–only endpoints (`POST /api/v1/admin/settings/export`, `/import/preview`, `/import`) and Settings UI to export and restore `InstanceSettings` (public signup, Google Places BYOK key, and SMTP credentials) separately from band-level backups, with optional passphrase encryption (PBKDF2-HMAC-SHA256 + Fernet), redacted preview, `Cache-Control: no-store` response headers, and secret preservation when importing redacted backups.
  - Modified/added: `backend/app/services/admin_settings_backup.py`, `backend/app/routers/utilities_admin.py`, `frontend/src/api/client.ts`, `frontend/src/pages/SettingsPage.tsx`.
- **DIY Rolodex & Scene Networking (v1.3.0 — `feature/band-rolodex`):** Implemented optional `rolodex` module with `rolodex_contacts` and `rolodex_outreach` tables, additive Alembic migration (`f3b9c1a68e4d`) using safe `ondelete="SET NULL"` foreign keys to `venues`, `events`, and `users`, full contacts directory (promoters, talent buyers, sound engineers, photographers, press, sister bands, other) with favorites & CSV export, Regional Scene & Bill-Building Finder (market directory + interactive Bill Builder workbench with pitch copy & 1-click outreach creation), Outreach Tracker (`Not Contacted`, `Reached Out`, `Follow Up`, `Confirmed`, `Passed / Declined`) with follow-up due alerts & quick status transitions, non-destructive toggle enforcement (`require_module("rolodex")` + lazy-loaded React chunk), and JSON backup export/import integration.
  - Modified/added: `backend/alembic/env.py`, `backend/alembic/versions/f3b9c1a68e4d_add_rolodex_tables.py`, `backend/app/main.py`, `backend/app/modules/__init__.py`, `backend/app/modules/rolodex/__init__.py`, `backend/app/modules/rolodex/models.py`, `backend/app/modules/rolodex/schemas.py`, `backend/app/modules/rolodex/router.py`, `backend/app/modules/rolodex/backup.py`, `backend/app/routers/utilities_admin.py`, `frontend/src/api/client.ts`, `frontend/src/modules/registry.ts`, `frontend/src/modules/rolodex/api.ts`, `frontend/src/modules/rolodex/RolodexPage.tsx`, `frontend/src/pages/SettingsPage.tsx`.
- **Band Fund & Member Reimbursement Ledger (v1.2.0 — `feature/band-ledger`):** Implemented optional `ledger` module with integer-cent precision, five entry types (`income`, `band_expense`, `member_contribution`, `member_expense`, `reimbursement`), member expense submission & Band Admin approve/reject workflow, automatic per-member owed balance calculations, 1-click Settle Up payouts, event-linked Show P&L, category budget breakdown, CSV export, non-destructive toggle enforcement (`require_module("ledger")` + lazy-loaded React chunk), and JSON backup export/import integration.
  - Modified/added: `backend/alembic/env.py`, `backend/alembic/versions/e7a3c9f14b2d_add_ledger_entries_table.py`, `backend/app/main.py`, `backend/app/modules/__init__.py`, `backend/app/modules/ledger/__init__.py`, `backend/app/modules/ledger/models.py`, `backend/app/modules/ledger/schemas.py`, `backend/app/modules/ledger/router.py`, `backend/app/modules/ledger/backup.py`, `backend/app/routers/utilities_admin.py`, `frontend/src/api/client.ts`, `frontend/src/modules/registry.ts`, `frontend/src/modules/ledger/api.ts`, `frontend/src/modules/ledger/LedgerPage.tsx`, `frontend/src/pages/SettingsPage.tsx`.
- **Event Flyer Attachments (v1.1.0):** Added single-flyer upload/preview/download/delete per event with Pillow verification (`JPG`, `PNG`, `WebP`, up to 10 MB), EXIF orientation normalization & metadata stripping, `/data/uploads/flyers/{band_id}/` storage, disk cleanup on replace/delete, and JSON backup export/import references.
  - Modified/added: `backend/requirements.txt`, `backend/app/models/core.py`, `backend/alembic/versions/9c4e7f2a1d8b_add_event_flyer_columns.py`, `backend/app/services/flyer_storage.py`, `backend/app/schemas/calendar_venues.py`, `backend/app/routers/calendar_venues.py`, `backend/app/routers/utilities_admin.py`, `frontend/src/api/client.ts`, `frontend/src/components/EventFlyerPreview.tsx`, `frontend/src/pages/CalendarPage.tsx`, `frontend/src/pages/DashboardPage.tsx`.
- **Band Module Toggle Framework (v1.1.0):** Added `Band.enabled_modules` JSON column with additive Alembic migration, backend module catalog + `require_module("<key>")` FastAPI guard, `GET`/`PATCH /api/v1/bands/{band_id}/modules` endpoints, JSON backup export/import support, React `MODULE_REGISTRY` with lazy-loaded guarded routes + sidebar/drawer navigation (mobile 4-tab bottom bar kept fixed), and Band Admin Settings UI showing the 4 planned modules (`v1.2.0`–`v1.5.0`) as Coming Soon until released.
  - Modified/added: `backend/app/modules/__init__.py`, `backend/app/models/core.py`, `backend/alembic/versions/d4f8a2b1c9e0_add_band_enabled_modules.py`, `backend/app/deps.py`, `backend/app/schemas/auth_bands.py`, `backend/app/routers/bands.py`, `backend/app/routers/utilities_admin.py`, `frontend/src/api/client.ts`, `frontend/src/modules/registry.ts`, `frontend/src/App.tsx`, `frontend/src/pages/SettingsPage.tsx`.

## 🧊 Backlog / Feature Improvements / Small Updates

- [ ] \*\* Save the "Stage View" setlist as a PDF.
- [ ] Add Reverse Proxy instructions for proxmox LXC\Docker Installs.
- [ ] Space out "Stage View" layout for better view on mobile.
- [ ] Add Application Version to login\register page and on the settings page as well.
- [ ] **Dynamic Page Titles & Browser Tab Branding**
  - Replace the default `frontend` fallback `<title>` in `index.html` with `RiotBase`.
  - Add a reusable `useDocumentTitle` hook so each route updates the browser tab dynamically (e.g., `Dashboard | RiotBase`, `Gigs | RiotBase`, `Settings | RiotBase`).
- [ ] **About & Version Info Section (Sync & Settings)**
  - Inject the running version dynamically from `package.json` (currently `v1.3.0`) via `vite.config.ts` so it stays in sync on future releases.
  - Add a link to the GitHub Roadmap (`https://github.com/maddtech/RiotBase/blob/main/ROADMAP.md`) opening in a new tab.
  - Add a link to `https://maddoxtech.com` opening in a new tab.

## Bug Fixes

- [ ] Adjust the placement of the Song Title and other data on the "Stage View" option so it appears better for mobile users.
