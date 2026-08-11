# Test Plan

Automated domain tests cover:

- online check-in/check-out
- weekly totals
- project totals
- double check-in rejection
- checkout without check-in rejection
- batch synchronization
- duplicate synchronization
- partial batch failure
- READ_ONLY and DISABLED write blocking
- stale/malformed request validation cases
- employee attempting to submit another employee's event

Manual mobile MVP checks:

1. `npm run db:migrate`
2. `npm run db:seed`
3. `npm run dev:server`
4. `EXPO_PUBLIC_API_BASE_URL=http://localhost:3000/api/v1 npm run dev:mobile`
5. Launch the Expo app.
6. Continue through Login.
7. Check in and confirm the event appears locally as pending or synced.
8. Disable connectivity, check out, and confirm the action still succeeds locally.
9. Restore connectivity and open Settings / Sync to force synchronization.
10. Open My Week and confirm server-confirmed totals update.
11. Set app status to `READ_ONLY`, then confirm new writes are blocked.
12. Set app status to `DISABLED`, then confirm sync and writes are blocked.

Manual web MVP checks:

1. `LOCAL_AUTH_ENABLED=true npm run dev:server`
2. `npm run dev:web`
3. Open the Vite URL, usually `http://127.0.0.1:5173`.
4. Confirm projects, locations, app status, and weekly totals load.
5. Check in and grant browser location permission.
6. Confirm Check In becomes disabled and Check Out becomes enabled for the current day.
7. Disable connectivity in dev tools, check out, and confirm the event remains queued in IndexedDB.
8. Confirm Check Out becomes disabled for the current day after the local event is saved.
9. Restore connectivity and click Sync Now.
10. Confirm the weekly totals and recent events update from the server.
11. Build the web app with `npm run build -w @tracking/web` and confirm `manifest.webmanifest` and `sw.js` are present in `apps/frontends/web/dist`.
12. In a production-like HTTPS environment, confirm Android shows an install prompt and iOS Safari can add the app to the home screen.
13. Change status to `READ_ONLY` in the Admin tab and confirm Check In / Check Out are disabled.
14. Change status to `DISABLED` and confirm sync/write attempts are blocked.

Security review command:

```bash
npm audit --omit=dev --workspaces --audit-level=high
```

Current audit status is documented in `README.md`.
