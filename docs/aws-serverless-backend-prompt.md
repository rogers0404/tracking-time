# Separate AWS Serverless Backend Prompt

Use this prompt when you are ready to replace or extend the local server with a low-cost AWS backend.

Build a production-minded but minimal AWS serverless backend for the employee check-in / check-out app.

## Stack

- Runtime: Node.js 20 on AWS Lambda.
- API: API Gateway HTTP API.
- Database: DynamoDB on-demand.
- Auth: Cognito User Pool JWT authorizer.
- Infrastructure: AWS CDK or AWS SAM.
- Logging: CloudWatch.

## Routes

- `GET /health`
- `GET /app-status`
- `POST /admin/app-status`
- `POST /events/check-in`
- `POST /events/check-out`
- `POST /sync/batch`
- `GET /timesheets/{employeeId}/weekly`
- `GET /projects`
- `GET /locations`

## Requirements

- Validate Cognito JWTs on protected routes.
- Reject duplicate `eventId` submissions idempotently.
- Reject invalid sequences such as double check-in without check-out.
- Persist raw events immutably.
- Derive worked hours server-side from event history.
- Include `receivedAt` and `syncedAt` timestamps.
- Use one DynamoDB table with clear `PK` and `SK` values.
- Support app status states `ACTIVE`, `READ_ONLY`, and `DISABLED`.
- Allow admin-only status changes.
- Keep dependencies minimal, pinned, and audited.

## Suggested DynamoDB Keys

- App status: `PK=APP#STATUS`, `SK=CURRENT`
- Event idempotency lock: `PK=EVENT_ID#{eventId}`, `SK=LOCK`
- Employee event: `PK=USER#{employeeId}`, `SK=EVENT#{offlineCreatedAt}#{eventId}`
- Projects: `PK=PROJECTS`, `SK=PROJECT#{projectId}`
- Locations: `PK=LOCATIONS`, `SK=LOCATION#{locationId}`

Use conditional writes or transactions so duplicate event IDs cannot create duplicate event records.
