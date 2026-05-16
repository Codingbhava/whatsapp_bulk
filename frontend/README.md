# WhatsApp Bulk — Frontend

Admin console for the WhatsApp Bulk Sender. A Next.js 16 (App Router) +
TypeScript + Tailwind v4 + shadcn/ui app that talks to the NestJS + Baileys
backend over REST and Socket.IO.

Use it to pair WhatsApp devices via QR, build campaigns (single message,
message + media, or per-row Excel), monitor send progress in realtime, and
inspect the full message audit log.

## Stack

- **Next.js 16** (App Router, Turbopack-ready) + **React 19** + **TypeScript 5**
- **Tailwind CSS v4** with `tw-animate-css`
- **shadcn/ui** components on top of **Radix UI** primitives, `lucide-react` icons
- **socket.io-client** for realtime QR / device status / campaign progress
- **react-hook-form** + **zod** for forms
- **next-themes** for light/dark mode, **sonner** for toasts
- JWT auth — token stored in `localStorage`, sent as `Authorization: Bearer …`

## Quick start

```powershell
# from the frontend folder
npm install

# the backend must be running at http://localhost:4000 (see ../backend)
npm run dev
```

Open <http://localhost:3000>. The root path redirects to `/dashboard`, which
redirects to `/login` if no token is present. Default admin (seeded by the
backend on first boot): `admin` / `admin@123` — rotate this in production.

### Environment

`frontend/.env` (or `.env.local`) — both vars must be `NEXT_PUBLIC_*` so they
reach the browser:

```ini
NEXT_PUBLIC_API_BASE=http://localhost:4000/api
NEXT_PUBLIC_SOCKET_BASE=http://localhost:4000
```

`NEXT_PUBLIC_SOCKET_BASE` has no `/api` prefix — Socket.IO mounts at the host
root on `/socket.io`.

## Scripts

```powershell
npm run dev      # next dev — http://localhost:3000
npm run build    # next build (production)
npm run start    # next start — serves the production build
npm run lint     # eslint
```

## Pages

Route segment `(dashboard)` is wrapped in [`AuthGuard`](src/components/auth-guard.tsx),
so every dashboard page redirects to `/login` if the JWT is missing.

| Path | What it does |
|---|---|
| [`/login`](src/app/login/page.tsx) | Username + password → stores `{ accessToken, user }` in `localStorage` |
| [`/dashboard`](src/app/(dashboard)/dashboard/page.tsx) | Counters and recent activity |
| [`/devices`](src/app/(dashboard)/devices/page.tsx) | Add / connect / disconnect / logout WhatsApp devices, scan QR |
| [`/campaigns`](src/app/(dashboard)/campaigns/page.tsx) | List campaigns, create new |
| [`/campaigns/[id]`](src/app/(dashboard)/campaigns/[id]/page.tsx) | Targets table, Excel import/export, lifecycle (start / pause / resume / cancel) |
| [`/messages`](src/app/(dashboard)/messages/page.tsx) | Audit log filtered by campaign / kind |
| [`/settings`](src/app/(dashboard)/settings/page.tsx) | Pacing (`sendIntervalMs`, `jitterMs`, `maxPerHour`), greetings, no-reply timeout, change password |

## Project layout

```
frontend/
├── src/
│   ├── app/
│   │   ├── layout.tsx              # root layout + providers
│   │   ├── page.tsx                # redirect → /dashboard
│   │   ├── login/                  # public login page
│   │   └── (dashboard)/            # auth-guarded segment
│   │       ├── layout.tsx          # AuthGuard + sidebar + topbar
│   │       ├── dashboard/
│   │       ├── devices/
│   │       ├── campaigns/
│   │       │   └── [id]/           # campaign detail + targets
│   │       ├── messages/
│   │       └── settings/
│   ├── components/
│   │   ├── ui/                     # shadcn/ui primitives
│   │   ├── app-sidebar.tsx         # left nav
│   │   ├── topbar.tsx
│   │   ├── auth-guard.tsx
│   │   ├── providers.tsx           # theme + toast providers
│   │   ├── devices/                # add-device, qr-dialog
│   │   └── campaigns/              # create-campaign, add-target
│   └── lib/
│       ├── api.ts                  # fetch wrapper, JWT injection, ApiError
│       ├── socket.ts               # singleton socket.io client
│       ├── config.ts               # API_BASE / SOCKET_BASE / storage keys
│       ├── auth.ts                 # useAuth hook
│       ├── types.ts                # shared API types
│       ├── format.ts               # date / number formatters
│       └── hooks/use-fetch.ts
├── components.json                 # shadcn/ui config
├── next.config.ts
├── tsconfig.json
└── package.json
```

## Talking to the backend

### REST — [`src/lib/api.ts`](src/lib/api.ts)

Single typed wrapper around `fetch`. Reads the JWT from `localStorage`
(`wa-bulk:token`) and adds `Authorization: Bearer …` automatically. Throws
`ApiError` with `status` + parsed body on non-2xx.

```ts
import { api } from "@/lib/api";

const devices = await api<Device[]>("/devices");
await api("/campaigns", { method: "POST", body: { name, mode, deviceIds } });
```

For binary downloads (Excel template / export) use `downloadFile(path, name)`
from the same module.

### Socket.IO — [`src/lib/socket.ts`](src/lib/socket.ts)

`getSocket()` returns a singleton — call it once at app boot, then subscribe
per visible screen:

| Subscribe with | Receive |
|---|---|
| `subscribe:device` `{ deviceId }` | `device:status`, `device:qr`, `device:incoming` |
| `subscribe:campaign` `{ campaignId }` | `campaign:progress`, `campaign:target` |

`device:status` is also broadcast globally so the device list updates without
per-row subscriptions. The QR payload is already a data URL — render it
directly into an `<img>`.

## Adding shadcn/ui components

```powershell
npx shadcn@latest add <component-name>
```

New components land in [`src/components/ui/`](src/components/ui/). Tailwind v4
tokens live in `src/app/globals.css` — adjust the `--background`, `--primary`,
`--sidebar-*`, etc. variables there for theming.

## Backend

See [`../backend/README.md`](../backend/README.md) for the API contract,
two-phase send design, anti-block pacing, and data model.
