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

Manual MVP checks:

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

Security review command:

```bash
npm audit --omit=dev --workspaces --audit-level=high
```

Current audit status is documented in `README.md`.
