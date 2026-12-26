# RootNet — Real-Time Vehicle Predictive Maintenance

React + Vite frontend connected to a Node.js / Express + WebSocket backend (`/server`).

## Quick Start

Install dependencies once (root and server):

```bash
npm install
npm --prefix server install
```

Run both frontend and backend together:

```bash
npm run dev:all
```

Or run them in separate terminals:

```bash
# Terminal 1 — Backend API & WebSocket server (port 4000)
npm run server

# Terminal 2 — Vite frontend (port 5173, proxies /api and /ws)
npm run dev
```

## Architecture

- **Frontend (`src/`)**:
  - [domain.ts](src/types/domain.ts): Shared TypeScript types.
  - [api.ts](src/services/api.ts): Typed REST client (`/api/...`).
  - [RealtimeContext.tsx](src/context/RealtimeContext.tsx): Initial snapshot fetch + WebSocket subscription (`/ws`) with automatic reconnect and live action helpers.
  - Connected views: `/oem` (`OemDashboard`), `/service` (`ServiceCenter`), `/owner` (`OwnerApp`).
- **Backend (`server/`)**:
  - [index.js](server/index.js): Express REST API + `ws` WebSocket server broadcasting snapshots on telemetry updates and mutations.
  - [store.js](server/store.js): In-memory state store, telemetry simulator (toggle via `SIMULATION_ENABLED=false`), and mutation handlers.

## REST API & Telemetry Ingestion

| Method | Endpoint | Description |
| --- | --- | --- |
| `GET` | `/api/health` | Server status and connected WebSocket count |
| `GET` | `/api/snapshot` | Full real-time state snapshot |
| `GET` | `/api/vehicles` | List vehicles |
| `POST` | `/api/telemetry` | Ingest live telemetry (`{ vehicleId, healthScore, fault? }`) |
| `POST` | `/api/vehicles/:id/diagnostics` | Run vehicle diagnostics |
| `POST` | `/api/alerts/:id/acknowledge` | Acknowledge an alert |
| `POST` | `/api/technicians/:id/assign` | Assign a technician (`{ task, vehicleId?, faultId? }`) |
| `POST` | `/api/technicians/:id/release` | Release a technician back to available |
| `POST` | `/api/appointments` | Schedule service (`{ time, vehicle, vehicleId?, serviceType }`) |

Example live telemetry push:

```bash
curl -X POST http://localhost:4000/api/telemetry \
  -H "Content-Type: application/json" \
  -d '{"vehicleId":"v3","healthScore":62,"fault":{"title":"Sensor Drift","severity":"medium","description":"Front radar calibration drift detected."}}'
```

## Environment Variables

- **Frontend (`.env.example`)**: Leave unset during local dev (uses Vite proxy). Set `VITE_API_BASE_URL` and `VITE_WS_URL` when connecting to a separate host.
- **Backend (`server/.env.example`)**: `PORT` (default `4000`), `CORS_ORIGIN` (default `*`), `SIMULATION_ENABLED` (default `true`), `SIMULATION_INTERVAL_MS` (default `4000`).
