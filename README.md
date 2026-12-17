# EPC7 // Netrunner Power HUD

Cyberpunk-themed web HUD and Node.js/Express proxy for the Digital Loggers Ethernet Power Controller 7 (EPC7).

## Features

- **Multi-Mode Controller Adapter (`server/dli/`)**:
  - `mock` (active when `DLI_MOCK_MODE=true`): Built-in 8-outlet simulator for local development and testing without hardware.
  - `rest` (`server/dli/restDriver.js`): Modern `/restapi/` driver with HTTP Digest authentication (MD5/SHA-256), `X-CSRF: x`, `128 KB` max header support for large DLI `Link` headers, status caching, and `403` lockout cooldown protection.
  - `legacy` (`server/dli/legacyDriver.js`): HTTP Basic authentication and HTML state/index parser for older firmware.
  - `auto` (default `DLI_API_MODE=auto`): Probes the REST API first and falls back to legacy only when REST endpoints are absent.
- **PIN-Protected Console (`server/auth.js`)**: Timing-safe PIN check (`DASHBOARD_PIN`, default `0451`) that issues an HMAC-SHA256 signed `HttpOnly` `epc7_session` cookie with a 12-hour lifetime.
- **Eight HUD Tabs (`src/components/tabs/`)**:
  - **Control Grid**: Hold-to-act safety buttons, keyboard focus for outlets `1`–`8`, CRT scanlines toggle, `L` to lock, and `?` for shortcut help.
  - **AutoPing**: Configure and manage automated host-ping power-cycle rules.
  - **Sequences**: Build, run, and abort multi-step timed power sequences.
  - **Lua & Scripts**: Manage local HUD scripts and control the on-device EPC7 script engine and running threads.
  - **Meters & Log**: Live power telemetry, configurable poll interval, lockout pause/retry banner, and a 500-entry event log.
  - **Network & Protocols**: Inspect and configure controller network and integration protocol settings.
  - **Device Setup**: Configure controller relay, outlet names, system parameters, and hardware options.
  - **HUD Config**: Customize local outlet metadata and HUD display preferences.
- **Local Persistence (`server/store.js`)**: Saves local outlet configuration and event history to `./data/config.json` and `./data/events.json`.

## Prerequisites

- **Node.js 22+** (matches the `node:22-alpine` Dockerfile and built-in `node:test`), or
- **Docker** and **Docker Compose** for containerized deployment.

## Quick Start

### Local Development

1. Copy `.env.example` to `.env` and adjust settings:

```powershell
Copy-Item .env.example .env
```

2. Install dependencies:

```powershell
npm install
```

3. Start the Express backend (`http://localhost:3080`) and Vite React client (`http://localhost:5173`, proxying `/api` to `http://localhost:3080`):

```powershell
npm run dev
```

### Production Build

```powershell
npm run build
npm start
```

Serves both the compiled frontend (`dist/`) and `/api` endpoints on `http://localhost:3080` (or the configured `PORT`).

### Docker Compose

```powershell
docker compose up --build -d
```

Exposes `${PORT:-3080}:3080`, loads `.env`, and persists `./data` at `/app/data`.

### Tests

```powershell
npm test
```

Runs `node --test tests/*.test.js` covering DLI adapters (`tests/adapters.test.js`) and HTTP API routes (`tests/api.test.js`).

## Environment Variables

| Variable | Default | Description |
| :--- | :--- | :--- |
| `PORT` | `3080` | Express server port |
| `DLI_HOST` | `192.168.0.100` | EPC7 IP address or base URL |
| `DLI_USERNAME` | `admin` | EPC7 controller username |
| `DLI_PASSWORD` | `1234` | EPC7 controller password |
| `DLI_API_MODE` | `auto` | Controller driver mode: `auto`, `rest`, or `legacy` |
| `DLI_MOCK_MODE` | `true` | Set to `false` to talk to physical EPC7 hardware |
| `DASHBOARD_PIN` | `0451` | Console unlock PIN |
| `SESSION_SECRET` | `change-this-random-secret` | HMAC secret for signing session cookies |

> **Security Note**: Replace the default `DASHBOARD_PIN`, `SESSION_SECRET`, and `DLI_PASSWORD` values in `.env` before deploying on a LAN.

## API Endpoints

### Authentication

- `GET /api/auth/status` — Check whether the current session cookie is valid
- `POST /api/auth/login` — Unlock console with `{ "pin": "..." }`
- `POST /api/auth/logout` — Clear session cookie and lock console

### Controller and HUD (Authenticated)

- `GET /api/status` — Controller connection state, outlet states, latency, and active sequence status
- `POST /api/outlets/:id/state` — Set or cycle a single outlet
- `POST /api/outlets/all` — Apply an action across all outlets
- `GET /api/sequences`, `POST /api/sequences`, `DELETE /api/sequences/:id`, `POST /api/sequences/abort`, `POST /api/sequences/:id/run` — Manage and run timed sequences
- `GET /api/scripts`, `POST /api/scripts`, `DELETE /api/scripts/:id`, `POST /api/scripts/:id/run` — Manage and execute local scripts
- `GET /api/events`, `DELETE /api/events` — Read or clear the local event log
- `GET /api/config`, `PUT /api/config/outlets/:id` — Read and update local HUD outlet configuration

### Device REST Management (Authenticated)

- `PUT /api/device/outlets/:id` — Update on-device outlet settings
- `GET /api/device/relay`, `PUT /api/device/relay` — Read and update relay settings
- `GET /api/device/autoping`, `PUT /api/device/autoping`, `POST /api/device/autoping/items`, `PUT /api/device/autoping/items/:idx`, `DELETE /api/device/autoping/items/:idx` — AutoPing configuration and rule management
- `GET /api/device/script-engine`, `PUT /api/device/script-engine`, `GET /api/device/script-engine/snippets/:name`, `POST /api/device/script-engine/run`, `DELETE /api/device/script-engine/threads/:id` — On-device Lua script engine control
- `GET /api/device/meters` — Power meter readings
- `GET /api/device/system`, `PUT /api/device/system` — System configuration
- `GET /api/device/network`, `PUT /api/device/network` — Network configuration
- `GET /api/device/integrations`, `PUT /api/device/integrations/:protocol` — Protocol integrations

## Project Structure

- `server/` — Express entrypoint (`index.js`), cookie auth (`auth.js`), JSON store (`store.js`), API routes (`routes/api.js`), and DLI drivers (`dli/`)
- `src/` — React 18 frontend (`App.jsx`, `api/client.js`, shared HUD components, 8 tab views in `components/tabs/`, and `styles/cyberpunk.css`)
- `tests/` — Node test suites (`adapters.test.js`, `api.test.js`)
- `Dockerfile`, `docker-compose.yml`, `.env.example`, `vite.config.js` — Container build and dev proxy configuration
