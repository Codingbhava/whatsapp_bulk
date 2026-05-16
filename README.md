# WhatsApp Bulk Sender

A self-hosted bulk WhatsApp messaging tool. Admin uploads an Excel file of contacts; the system distributes them across connected WhatsApp devices and sends a randomized greeting first. When a contact replies, the actual message is sent. All pacing is randomized to look natural.

- **Backend** — NestJS + MongoDB + Baileys (multi-device WhatsApp Web)
- **Frontend** — Next.js (App Router) + Tailwind + shadcn/ui

---

## ⚠️ Disclaimer — read before using

**This project is provided for educational and research purposes only. Use it at your own risk.**

- **Not affiliated with WhatsApp / Meta.** WhatsApp, WhatsApp Web, and all related marks are trademarks of Meta Platforms, Inc. This project is an independent tool built on the unofficial [Baileys](https://github.com/WhiskeySockets/Baileys) library and is **not endorsed by, sponsored by, or affiliated with WhatsApp or Meta** in any way.
- **Violates WhatsApp's Terms of Service.** Sending unsolicited bulk or automated messages is a direct violation of the [WhatsApp Terms of Service](https://www.whatsapp.com/legal/terms-of-service) and the [Business Messaging Policy](https://www.whatsapp.com/legal/business-policy). Officially, automated/bulk messaging is only permitted through the paid **WhatsApp Business API**.
- **Your number can — and likely will — get banned.** WhatsApp actively detects bulk-sending patterns. **Expect any number used with this tool to be temporarily or permanently banned**, lose its history, and become unusable for personal communication. Never use your primary number. Use a dedicated, disposable number you can afford to lose.
- **Legal risk is on you.** Sending unsolicited commercial messages may violate spam, telemarketing, and data-protection laws in your jurisdiction — including but not limited to GDPR (EU), CAN-SPAM (US), TCPA (US), CASL (Canada), PECR (UK), the DPDP Act (India), and similar laws elsewhere. Penalties can be significant. **You are solely responsible** for ensuring you have a lawful basis (e.g. prior explicit consent / opt-in) to message every recipient.
- **No warranty.** This software is provided "AS IS", without warranty of any kind, express or implied. The authors and contributors accept **no liability** for any damages, account bans, financial loss, legal action, or any other consequence arising from use of this software.
- **Don't be a jerk.** Even when it's legal, spamming people is rude. Only message contacts who have genuinely asked to hear from you.

By cloning, building, or running this software, you acknowledge that you have read and understood this disclaimer and accept full responsibility for how you use it.

---

## Features

- **Multi-device** — connect any number of WhatsApp accounts via QR code.
- **Round-robin distribution** — Excel rows are split equally across selected devices on campaign start.
- **Two-phase send** — phase 1 sends a random greeting from a configurable list; phase 2 sends the actual message *only after the contact replies*.
- **Randomized pacing** — every send waits a uniformly random delay between configurable min/max seconds (default 30–45 s). Applies independently to each device's greeting loop and to post-reply actual sends.
- **Per-device rate cap** — hard ceiling of N messages/hour, rolling 60-minute window.
- **Auto-pause on failures** — a device that hits 8 consecutive send failures pauses its campaigns automatically.
- **Three campaign modes** — common text, common text + media, or per-row message from Excel.
- **Live updates** — WebSocket-driven device status, QR refresh, and campaign progress.
- **Reply queueing** — if multiple contacts reply at the same time, the device sends to one, sleeps the random gap, then sends to the next.

---

## Project layout

```
whatsapp_bulk/
├── backend/           NestJS API + WhatsApp gateway
│   ├── src/
│   ├── auth_state/    Baileys session credentials (gitignored)
│   ├── uploads/       Uploaded campaign media (gitignored)
│   └── .env           Server config (gitignored)
└── frontend/          Next.js admin UI
    └── src/app/
```

---

## Prerequisites

- Node.js 20+ (LTS)
- MongoDB 6+ running locally or accessible via URI
- A free port 4000 (backend) and 3000 (frontend)

---

## Setup

### 1. Backend

```bash
cd backend
npm install
```

Create `backend/.env`:

```env
# Server
PORT=4000
CORS_ORIGIN=http://localhost:3000

# MongoDB
MONGODB_URI=mongodb://127.0.0.1:27017/whatsapp_bulk

# Seed admin user (created on first boot)
ADMIN_USERNAME=admin
ADMIN_PASSWORD=admin@123

# JWT
JWT_SECRET=replace-with-a-long-random-string
JWT_EXPIRES_IN=7d

# Baileys / WhatsApp
AUTH_STATE_DIR=./auth_state
UPLOADS_DIR=./uploads

# Send pacing defaults (overridable from the Settings page)
DEFAULT_MIN_DELAY_MS=30000
DEFAULT_MAX_DELAY_MS=45000
DEFAULT_MAX_PER_HOUR=80
```

Run:

```bash
npm run start:dev
```

The API will be available at <http://localhost:4000>.

### 2. Frontend

```bash
cd frontend
npm install
npm run dev
```

The UI will be available at <http://localhost:3000>. Log in with the admin credentials from your `.env`.

---

## Usage

1. **Add a device** — Devices page → *Add device* → scan the QR with WhatsApp → wait for status `connected`.
2. **Create a campaign** — pick a mode (common / common + media / individual), select one or more devices.
3. **Upload contacts** — download the Excel template from the campaign page, fill it in, and re-upload. Rows are distributed round-robin across the selected devices.
4. **Start** — the campaign begins phase 1 (greetings). Watch progress live.
5. **Replies trigger phase 2** — when a contact replies to the greeting, the actual message is queued and sent after a randomized delay.

---

## Configuration (runtime)

Open the **Settings** page in the UI to tune:

- **Delay between sends (random range)** — min/max seconds. A fresh random value is rolled before every send. Default 30–45 s.
- **Max messages per hour, per device** — rolling window cap.
- **No-reply timeout** — auto-cancel targets that never reply (0 = wait forever).
- **Greetings** — pool of phase-1 messages; one is picked at random per contact.
- **Password** — change the admin password.

---

## How pacing works

Every device runs an independent worker loop:

```
loop:
  if there's a REPLIED target on this device  → send actual,  sleep random(min..max)
  else if there's a PENDING target            → send greeting, sleep random(min..max)
  else                                         → exit (re-kicked on reply or reconnect)
```

Because phase 2 (post-reply) is claimed before phase 1, a wave of replies is drained before the device returns to greeting new contacts. Two simultaneous replies on the same device become: *actual #1 → sleep random(min..max) → actual #2*.

---

## Safety notes

- `auth_state/` contains your WhatsApp session credentials. **Never commit it** (it's in `.gitignore`).
- `.env` contains the JWT secret and admin password. **Never commit it**.
- **Ban risk is real.** WhatsApp can — and routinely does — ban numbers that send bulk or automated messages, regardless of pacing. The randomized delays, per-hour caps, and reply-gated phase 2 in this tool reduce the obvious footprint but **do not make sending safe or compliant**. Treat every connected number as disposable.
- Keep `maxPerHour` low (≤ 80 is the default for a reason), keep delays generous, and only message contacts who have explicitly opted in to hear from you.
- If you need to send bulk messages legitimately and at scale, use the official **[WhatsApp Business Platform / Cloud API](https://developers.facebook.com/docs/whatsapp/cloud-api)** instead. That's what it's for.

---

## Scripts

### Backend (`backend/`)

| Script | Purpose |
| --- | --- |
| `npm run start:dev` | Dev server with watch |
| `npm run start:prod` | Run compiled build (`node dist/main.js`) |
| `npm run build` | Compile TypeScript via Nest CLI |
| `npm run lint` | ESLint + autofix |

### Frontend (`frontend/`)

| Script | Purpose |
| --- | --- |
| `npm run dev` | Next dev server |
| `npm run build` | Production build |
| `npm start` | Run production build |
| `npm run lint` | ESLint |

---

## License

Released for educational and research purposes. The source is public so others can learn from it; **use of the software to send messages is entirely at your own risk and responsibility** — see the disclaimer at the top of this README.

The authors and contributors provide this software "AS IS", without warranty of any kind, and accept no liability for any consequence of its use, including but not limited to account bans, legal action, or financial loss.
