# Employee Time & Location Tracking Mobile MVP

Offline-first mobile MVP for employee check-in/check-out, project/location selection, sync, weekly totals, and owner-controlled service status.

## Architecture

The code is split so business logic does not import Express, SQLite, Expo, Lambda, API Gateway, DynamoDB, or Cognito types.

```text
apps/
  frontends/mobile/     Expo React Native app, Expo Router, Expo SQLite offline queue
  frontends/web/        React web app, IndexedDB offline queue, Vite dev server
  server/               Express transport and local SQLite infrastructure adapters
packages/
  contracts/            Transport-independent API DTOs and enums
  domain/               Entities, business rules, use cases, and repository ports
  shared/               Generic shared utilities only
```

Important boundaries:

- `packages/domain`: official time calculation, sequence validation, sync idempotency, app-status write blocking, authorization checks.
- `packages/contracts`: API request/response shapes that should stay stable for Express now and API Gateway/Lambda later.
- `apps/server/src/interfaces`: Express request/response mapping only.
- `apps/server/src/infrastructure`: local SQLite repositories, migration, seed.
- `apps/frontends/mobile/src`: device SQLite store, app-status TTL policy, location capture, sync engine.
- `apps/frontends/web/src`: React web UI, browser IndexedDB queue, foreground geolocation capture, sync engine.

## Local Setup

```bash
npm install
npm run build
npm test
npm run typecheck
npm run db:migrate
npm run db:seed
```

Run the API:

```bash
LOCAL_AUTH_ENABLED=true npm run dev:server
```

Run the mobile app in another terminal:

```bash
EXPO_PUBLIC_API_BASE_URL=http://localhost:3000/api/v1 npm run dev:mobile
```

Run the React web app in another terminal:

```bash
npm run dev:web
```

The web dev server proxies `/api` to `http://127.0.0.1:3000`, so the default `VITE_API_BASE_URL=/api/v1` works for local development.

The React web app is also a PWA. Build and serve it over HTTPS in production, then Android users can install it from the browser install prompt and iOS users can install it with Safari's Add to Home Screen flow. The PWA shell caches the app UI for offline launch; event data continues to use IndexedDB and syncs when the API is reachable again.

The local server binds only to loopback. Do not expose the MVP's header-based local authentication over a LAN. Test on a physical device only after adding a real identity provider (for example Cognito JWT verification).

## API

All product routes are versioned under `/api/v1`.

- `GET /health`
- `GET /api/v1/app-status`
- `POST /api/v1/admin/app-status`
- `GET /api/v1/projects`
- `GET /api/v1/locations`
- `POST /api/v1/events/check-in`
- `POST /api/v1/events/check-out`
- `POST /api/v1/sync/batch`
- `GET /api/v1/timesheets/me/weekly?weekStart=YYYY-MM-DD&timezone=America/New_York`

Local authentication is disabled by default. `LOCAL_AUTH_ENABLED=true` enables the `x-user-id: local-user` development identity only while the server is bound to `127.0.0.1`, `::1`, or `localhost`. The server refuses to start with this mode on a non-loopback host. Production deployment requires a verified identity provider; the weekly endpoint never accepts `employeeId` from the mobile client.

Admin status changes require:

```bash
curl -X POST http://localhost:3000/api/v1/admin/app-status \
  -H "authorization: Bearer local-development-admin-token-change-me" \
  -H "content-type: application/json" \
  -d '{"status":"READ_ONLY","message":"Timesheets are visible, writes are paused."}'
```

## Offline Behavior

The mobile app writes every check-in/check-out to Expo SQLite before attempting the network. Events include client-generated `eventId`, employee/project/location, foreground GPS coordinates, GPS accuracy, device id, original device timestamp, timezone, sync attempts, and sync status.

The React web app follows the same product rule with browser APIs: it writes each event to IndexedDB before sync, captures foreground geolocation only at the clock event, and disables Check In / Check Out after the allowed event for the current local day is recorded. Check In is available once per local day. Check Out is available only after today's Check In and is also available once per local day.

Sync states are `PENDING`, `SYNCING`, `SYNCED`, and `FAILED`. `POST /sync/batch` returns per-event results, and `eventId` is the idempotency key. Duplicate events are acknowledged without inserting another row.

App status is cached locally as `lastKnownAppStatus` plus `statusFetchedAt`. Offline devices use the cached status within the configured TTL. If there is no cached status yet, local events are allowed so first-run offline work is possible, but those events may be rejected by the server during sync. Stale cached status falls back to read-only. This is an explicit limitation: a cloud-controlled kill switch cannot instantly disable a fully offline device.

## Local Database Schema

`apps/server/src/infrastructure/sqlite.ts` creates:

- `users(user_id, employee_id, display_name, roles_json)`
- `projects(project_id, name, active)`
- `locations(location_id, project_id, name, latitude, longitude, active)`
- `events(event_id, employee_id, event_type, project_id, location_id, location_name, latitude, longitude, accuracy_meters, device_id, offline_created_at, local_timezone, server_received_at)`
- `app_status(singleton_id, status, message, updated_at, updated_by)`

Raw events are immutable audit records. Server calculations pair `CHECK_IN` and `CHECK_OUT` events by original device timestamp and store `serverReceivedAt` separately.

## Dependency Review

Runtime dependencies were kept intentionally small:

- `express`: local HTTP transport only; isolated from domain logic.
- Expo/React Native packages: required for the mobile app, router, foreground location, device SQLite, navigation primitives, and connectivity state.
- React/Vite packages: required for the browser frontend and local dev server proxy.

`npm audit --omit=dev --workspaces --audit-level=high` currently reports remaining high findings in Expo/React Native transitive tooling (`@xmldom/xmldom`, `image-size`) and a moderate `uuid` advisory through Expo config tooling. The Express advisory was remediated by upgrading to `express@4.22.2`. `npm audit fix --force` proposes changing Expo to a different major line, so it was not applied automatically.

## Verification

Current checks:

```bash
npm run typecheck
npm test
npm run build
npm audit --omit=dev --workspaces --audit-level=high
```

The first three pass. Audit currently exits non-zero for the Expo transitive findings described above.
