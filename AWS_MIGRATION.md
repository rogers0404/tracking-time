# AWS Migration Plan

The local MVP is designed so AWS replaces adapters, not business rules.

## Keep Unchanged

- `packages/contracts`: API DTOs, enums, sync request/response protocol.
- `packages/domain`: repository ports, validation, authorization rules, sync idempotency, weekly time calculation, app-status enforcement.
- `apps/frontends/mobile`: unchanged except `EXPO_PUBLIC_API_BASE_URL` and production authentication token handling.

## Replace

- `apps/server/src/interfaces/http.ts`
  - Replace Express handlers with API Gateway HTTP API Lambda adapters.
  - Keep route paths and JSON contracts unchanged.

- `apps/server/src/interfaces/auth.ts`
  - Replace local `x-user-id` lookup with Cognito JWT claim parsing.
  - Populate the same `AuthenticatedUser { userId, employeeId, roles }` shape.

- `apps/server/src/infrastructure/sqlite.ts`
  - Replace SQLite repositories with DynamoDB implementations of:
    - `EventRepository`
    - `ProjectRepository`
    - `LocationRepository`
    - `UserRepository`
    - `AppStatusRepository`

- Local console logging
  - Replace with structured CloudWatch logs and metrics.

## DynamoDB Shape

Suggested tables:

- `Users`: partition key `userId`, attributes `employeeId`, `roles`.
- `Projects`: partition key `projectId`.
- `Locations`: partition key `locationId`, optional GSI by `projectId`.
- `Events`: partition key `employeeId`, sort key `offlineCreatedAt#eventId`, plus GSI `eventId` for idempotency.
- `AppStatus`: singleton item, partition key `APP_STATUS`.

Event writes should use a conditional expression on `eventId` to preserve idempotency. Raw events should remain immutable; correction workflows should create new records rather than mutating audit history.

## API Gateway Routes

Keep:

- `GET /health`
- `GET /api/v1/app-status`
- `POST /api/v1/admin/app-status`
- `GET /api/v1/projects`
- `GET /api/v1/locations`
- `POST /api/v1/events/check-in`
- `POST /api/v1/events/check-out`
- `POST /api/v1/sync/batch`
- `GET /api/v1/timesheets/me/weekly`

## Security Notes

- Cognito authorizers should enforce token validity before Lambda invocation.
- Lambda handlers must never trust employee id or role values from request bodies.
- GPS coordinates should not be logged except in tightly controlled operational diagnostics.
- Cloud app status cannot instantly disable fully offline mobile devices; the mobile stale-status TTL policy remains necessary.
