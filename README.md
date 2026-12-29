# RootNet — Multi-Agent Real-Time Predictive Vehicle Maintenance Platform

RootNet connects **vehicle owners**, **service centers**, and **OEM manufacturers** through a real-time **React + Vite** frontend, a **Node.js/Express + WebSocket** backend, a persistent **SQLite** database (`node:sqlite`), a trained **scikit-learn** ML inference worker, and a **Master Agent + 6 specialized agents** orchestration graph.

---

## Transparency Notice (Audit Findings)

- **No pre-trained model files or OEM/OBD datasets** were present in this repository.
- To provide genuine end-to-end ML inference instead of random scores, [`ml/train.py`](ml/train.py) generates a **physics-grounded synthetic dataset** (`ml/data/vehicle_telemetry.csv`, 6,000 samples) and trains real `scikit-learn` models (`RandomForestClassifier` + `IsolationForest`).
- Measured held-out test-set metrics (saved in `ml/artifacts/model_metadata.json`, never hardcoded):
  - **Status Classifier (`healthy` / `warning` / `critical`)**: `96.17%` accuracy, `0.9512` macro F1
  - **Fault Classifier (`none`, `battery_thermal`, `coolant_restriction`, `powertrain_vibration`, `pressure_drop`, `sensor_drift`)**: `94.75%` accuracy, `0.9068` macro F1
  - *Retrain `python ml/train.py` on real vehicle telemetry before production deployment.*
- **PostgreSQL / Docker** are not installed in this local environment, so persistence uses Node.js 24's built-in **SQLite (`node:sqlite`)** database (`server/data/rootnet.db`). The schema is standard SQL and `server/.env.example` documents `DATABASE_URL` for future PostgreSQL migration.
- **No external LLM API key is required or exposed**: the Master Agent and 6 specialized agents execute as an explicit, auditable state-graph orchestrator modeled on LangGraph's `StateGraph` pattern.

---

## Architecture

```mermaid
flowchart LR
  UI["React + Vite Frontend (/oem, /service, /owner)"] -- "REST + Bearer Auth" --> API["Express API + Security/RBAC"]
  UI <-- "WebSocket /ws" --> WS["WebSocket Broadcaster"]
  API --> MA["Master Agent Orchestrator"]
  MA --> A1["1. Data Analysis Agent"]
  A1 --> ML["Python scikit-learn Worker (RF + IsolationForest)"]
  MA --> A2["2. Diagnosis Agent"]
  MA --> A3["3. Customer Engagement Agent"]
  MA --> A4["4. Scheduling Agent"]
  MA --> A5["5. Feedback Agent"]
  MA --> A6["6. Manufacturing Insights Agent"]
  API --> DB[("SQLite DB (server/data/rootnet.db)")]
  MA --> DB
  API --> WS
```

---

## Tech Stack

- **Frontend**: React 19, TypeScript, Vite, Tailwind CSS, Recharts, Lucide Icons, Web Speech API
- **Backend**: Node.js 24, Express 5, `ws` WebSocket server, `node:sqlite`, `node:crypto` (scrypt + SHA-256 session tokens)
- **ML Pipeline**: Python 3.10+, `scikit-learn`, `pandas`, `numpy`, `joblib`

---

## Installation & Setup

```bash
# 1. Install frontend and backend dependencies
npm install
npm --prefix server install

# 2. Install Python ML dependencies (if needed)
pip install -r ml/requirements.txt

# 3. Train ML models & generate artifacts (already pre-run in this repo)
python ml/train.py

# 4. Run frontend + backend together
npm run dev:all
```

Or run them separately:

```bash
npm run server   # http://localhost:4000 & ws://localhost:4000/ws
npm run dev      # http://localhost:5173 (proxies /api and /ws)
```

---

## Live Demo Deployment (Single-Service Production)

In production, `server/index.js` serves the built React `dist/` bundle alongside `/api/*` and `/ws` on a single port (`4000` by default).

### Option A — Deploy to Render (Free Docker Blueprint)
1. Push your repository to GitHub.
2. On [Render](https://render.com), choose **New + → Blueprint** and select your repo (it uses [`render.yaml`](render.yaml) and [`Dockerfile`](Dockerfile) automatically).
3. Once deployed, your live demo URL will serve `/`, `/oem`, `/service`, `/owner`, `/api/*`, and `/ws`.

### Option B — Deploy via Docker (Railway / Fly.io / Cloud Run / Local)
```bash
docker build -t rootnet-demo .
docker run -p 4000:4000 rootnet-demo
```

### Option C — Local Production Mode
```bash
npm run build
npm start
# Open http://localhost:4000
```

---

## Local Dev Demo Accounts

Seeded once when `server/data/rootnet.db` is empty (password configurable via `DEMO_PASSWORD`, default `rootnet123`):

| Role | Email | Capabilities |
| --- | --- | --- |
| **OEM** | `oem@rootnet.local` | All analytics, submit ML telemetry, generate manufacturing reports, manage faults/alerts |
| **Service** | `service@rootnet.local` | Submit telemetry, assign/release technicians, resolve faults, update appointment statuses |
| **Owner** | `owner@rootnet.local` | Book service, run ML health checks, submit feedback, read notifications, Voice Assistant |

---

## Key API Endpoints

| Method | Endpoint | Auth / Role | Purpose |
| --- | --- | --- | --- |
| `GET` | `/api/health` | Public | Server, SQLite, WS, and ML worker health |
| `GET` | `/api/ml/metadata` | Public | Real model metrics & dataset source notice |
| `POST` | `/api/auth/login`, `/register`, `/logout` | Public | Session auth (hashed opaque tokens in SQLite) |
| `GET` | `/api/snapshot` | Public | Full real-time fleet snapshot |
| `POST` | `/api/telemetry` | `oem` / `service` or `x-telemetry-key` | Ingest 6 sensor channels → ML + Master Agent |
| `POST` | `/api/vehicles/:id/diagnostics` | Auth | Re-run ML + agents on latest reading |
| `POST` | `/api/faults/:id/resolve` | `service` / `oem` | Resolve fault & release technician |
| `POST` | `/api/alerts/:id/acknowledge` | `service` / `oem` | Mark alert done |
| `POST` | `/api/technicians/:id/assign`, `/release` | `service` / `oem` | Technician dispatch |
| `POST` | `/api/appointments` | Auth | Schedule service appointment |
| `PATCH` | `/api/appointments/:id/status` | `service` / `oem` | Update appointment status |
| `POST` | `/api/feedback` | Auth | Save & analyze feedback (Feedback Agent) |
| `POST` | `/api/assistant/query` | Public | Customer Engagement Agent Q&A |
| `POST` | `/api/notifications/:id/read` | Auth | Mark customer notification read |
| `GET` | `/api/agents/runs` | Public | Multi-agent execution traces |
| `POST` | `/api/manufacturing/reports/generate` | `oem` | Generate recurring defect report |

---

## Environment Variables

- **Root `.env.example`**: `VITE_API_BASE_URL`, `VITE_WS_URL` (leave unset in local dev to use Vite proxy).
- **Backend `server/.env.example`**: `PORT`, `CORS_ORIGIN`, `SQLITE_PATH`, `PYTHON_BIN`, `TELEMETRY_API_KEY`, `DEMO_PASSWORD`, `DATABASE_URL` (future PostgreSQL migration).
