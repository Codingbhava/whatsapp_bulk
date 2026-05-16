# WhatsApp Bulk Backend

NestJS + Baileys + MongoDB backend for a single-admin WhatsApp bulk-message
sender. Implements:

- JWT-protected admin (seeded from `.env`)
- Multi-device WhatsApp sessions via Baileys (`useMultiFileAuthState`)
- Realtime QR / auth state / campaign progress over Socket.IO
- Three campaign modes:
  1. `common_message` — same text for all targets
  2. `common_message_media` — same text + same media for all targets
  3. `individual_message` — per-row message (from Excel), optional common media
- **Two-phase send**: greeting (hi/hey/hello) first; actual message only after
  the contact replies — designed to reduce WhatsApp/user block risk.
- Excel template / import / export
- Media upload + URL support, served statically at `/uploads`
- Per-device queue with jitter, max-per-hour throttle, retries, auto-pause on
  consecutive failures
- Full audit trail in `message_logs` (greeting / reply / actual)

## Quick start

```powershell
# 1. From the backend folder
cp .env.example .env       # then edit values
npm install

# 2. Make sure a local MongoDB is reachable at MONGODB_URI
# 3. Start in dev mode (auto-reload)
npm run start:dev
```

The API is served at `http://localhost:4000/api`.

## Default admin

`AdminService` seeds the single admin on first boot using the `.env` values:

```
ADMIN_USERNAME=admin
ADMIN_PASSWORD=admin@123
```

Change those before first start (or rotate the password via
`POST /api/auth/change-password`).

## REST endpoints (high level)

| Method | Path | Purpose |
|---|---|---|
| `POST` | `/api/auth/login` | Returns `{ accessToken, user }` |
| `GET`  | `/api/auth/me` | Current admin |
| `POST` | `/api/auth/change-password` | Rotate password |
| `GET/POST/PATCH/DELETE` | `/api/devices` | CRUD WhatsApp devices |
| `POST` | `/api/devices/:id/connect` | Start Baileys session (emits QR via WS) |
| `POST` | `/api/devices/:id/disconnect` | Soft disconnect, keep creds |
| `POST` | `/api/devices/:id/logout` | Wipe creds (re-pair next time) |
| `GET`  | `/api/devices/:id/qr` | Latest QR (data URL) and status |
| `GET/PATCH` | `/api/settings` | Pacing & greetings |
| `GET/POST/PATCH/DELETE` | `/api/campaigns` | CRUD campaigns |
| `GET/POST/PATCH/DELETE` | `/api/campaigns/:id/targets[/:targetId]` | Manage rows |
| `POST` | `/api/campaigns/:id/targets/bulk` | Add many rows in one call |
| `POST` | `/api/campaigns/:id/start\|pause\|resume\|cancel` | Lifecycle |
| `GET`  | `/api/campaigns/:id/stats` | Counts by status |
| `GET`  | `/api/excel/template` | Download template `.xlsx` |
| `POST` | `/api/excel/campaigns/:id/import` (multipart `file`) | Import rows |
| `GET`  | `/api/excel/campaigns/:id/export?status=...` | Export campaign |
| `POST` | `/api/media/upload` (multipart `file`) | Upload media → returns `{ url, localPath, ... }` |
| `GET`  | `/api/messages?campaignId=...&kind=greeting...` | Audit log |

## Socket.IO

Connect to the same host without a custom path (default `/socket.io`).

### Rooms

- `subscribe:device` `{ deviceId }` — emits:
  - `device:status` `{ deviceId, status, qr?, waNumber?, waName? }`
  - `device:qr` `{ deviceId, qr }` (qr is a data URL)
  - `device:incoming` `{ deviceId, fromNumber, text, messageId }`
- `subscribe:campaign` `{ campaignId }` — emits:
  - `campaign:progress` `{ campaignId, status }`
  - `campaign:target` `{ campaignId, targetId, status, ... }`

`device:status` is also broadcast globally so the device list can update in
realtime without per-row subscriptions.

## Folder layout

```
src/
  admin/         — admin schema + seed
  auth/          — JWT login, change-password
  settings/      — global pacing + greetings
  devices/       — device CRUD + status
  whatsapp/      — Baileys manager + Socket.IO gateway
  campaigns/     — campaigns + targets + 2-phase runner
  messages/      — audit log (greeting, reply, actual)
  excel/         — template / import / export
  media/         — file upload, public /uploads
  common/        — utilities, filters, decorators
```

## Anti-block design

- Per-device queue with `sendIntervalMs ± jitterMs` between every outgoing.
- Hard cap `maxPerHour` per device (rolling 60-minute window).
- Greetings (`Hi` / `Hello` / `Hey` / `Hi there`) randomized per send.
- Actual message is **only sent after a real reply** — `noReplyTimeoutMinutes`
  may be set to auto-cancel stalled targets, otherwise we wait indefinitely.
- Auto-pause campaign if a device has 8 consecutive send failures.
- Group messages and broadcasts are ignored.

## Data model summary

- `Admin` — `{ username, passwordHash }`
- `Settings` — `{ key: 'global', sendIntervalMs, jitterMs, maxPerHour, greetings[], noReplyTimeoutMinutes }`
- `Device` — `{ name, phoneNumber, status, qr, waNumber, waName, autoConnect, ... }`
- `Campaign` — `{ name, mode, status, deviceIds[], commonMessage?, media?, ...counters }`
- `CampaignTarget` — `{ campaignId, deviceId, phoneNumber, name, message, status, greetingText, greetingSentAt, replyText, repliedAt, actualSentAt, retries, lastError }`
- `MessageLog` — `{ deviceId, campaignId, targetId, direction, kind, phoneNumber, text, waMessageId, error, sentAt }`

## Notes for the frontend

- Pass the JWT as `Authorization: Bearer <token>` on every REST request.
- Open the Socket.IO connection **once** at app boot and subscribe to rooms
  per visible screen.
- On the QR screen for a device, call `POST /devices/:id/connect`, then
  subscribe to `device:${id}` and render `device:qr.qr` (already a data URL).
- For media uploads, use `POST /media/upload` then save the returned
  `localPath` into the campaign's `media.localPath` (preferred over `url` for
  the lowest latency at send-time).
