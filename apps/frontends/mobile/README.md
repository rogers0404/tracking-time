# Mobile Frontend

This folder contains the existing Expo React Native mobile frontend.

It was moved here from `apps/mobile` on the `react-web-frontend` branch so mobile development remains available while a separate React web frontend is developed in `apps/frontends/web`.

## Scope

- Expo Router mobile screens for login, settings, check-in, check-out, weekly summary, and activity.
- Expo SQLite offline queue.
- Foreground-only location capture at check-in and check-out.
- Sync against the local API at `EXPO_PUBLIC_API_BASE_URL`.
- Local status cache and service-state handling for `ACTIVE`, `READ_ONLY`, and `DISABLED`.

## Run

```bash
EXPO_PUBLIC_API_BASE_URL=http://localhost:3000/api/v1 npm run dev:mobile
```

The local API should be running separately with:

```bash
LOCAL_AUTH_ENABLED=true npm run dev:server
```

## Relationship To Web Frontend

The mobile and web frontends share API contracts from `packages/contracts`, but they intentionally keep separate local storage implementations:

- Mobile uses Expo SQLite.
- Web uses IndexedDB.

Keep product behavior aligned across both clients, but do not make web-specific UI changes inside this mobile folder.
