import http from 'node:http';
import express from 'express';
import cors from 'cors';
import { WebSocketServer, WebSocket } from 'ws';
import { RootNetStore } from './store.js';

const PORT = Number(process.env.PORT || 4000);
const CORS_ORIGIN = process.env.CORS_ORIGIN || '*';
const SIMULATION_ENABLED = process.env.SIMULATION_ENABLED !== 'false';
const SIMULATION_INTERVAL_MS = Number(process.env.SIMULATION_INTERVAL_MS || 4000);

const app = express();
const store = new RootNetStore();

app.use(
  cors({
    origin: CORS_ORIGIN === '*' ? true : CORS_ORIGIN.split(',').map((s) => s.trim()),
  })
);
app.use(express.json());

const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws' });

function getOpenClientCount() {
  let count = 0;
  for (const client of wss.clients) {
    if (client.readyState === WebSocket.OPEN) count += 1;
  }
  return count;
}

function broadcastSnapshot() {
  const message = JSON.stringify({
    type: 'snapshot',
    payload: store.getSnapshot(getOpenClientCount()),
  });

  for (const client of wss.clients) {
    if (client.readyState === WebSocket.OPEN) {
      client.send(message);
    }
  }
}

wss.on('connection', (ws) => {
  ws.send(
    JSON.stringify({
      type: 'snapshot',
      payload: store.getSnapshot(getOpenClientCount()),
    })
  );

  // Notify others about updated client count
  broadcastSnapshot();

  ws.on('message', (raw) => {
    try {
      const msg = JSON.parse(raw.toString());
      if (msg?.type === 'ping') {
        ws.send(JSON.stringify({ type: 'pong', timestamp: new Date().toISOString() }));
      } else if (msg?.type === 'request_snapshot') {
        ws.send(
          JSON.stringify({
            type: 'snapshot',
            payload: store.getSnapshot(getOpenClientCount()),
          })
        );
      }
    } catch {
      // Ignore malformed client frames
    }
  });

  ws.on('close', () => {
    broadcastSnapshot();
  });
});

// REST API
app.get('/api/health', (_req, res) => {
  res.json({
    status: 'ok',
    uptimeSeconds: Math.round(process.uptime()),
    wsClients: getOpenClientCount(),
    simulationEnabled: SIMULATION_ENABLED,
    updatedAt: new Date().toISOString(),
  });
});

app.get('/api/snapshot', (_req, res) => {
  res.json(store.getSnapshot(getOpenClientCount()));
});

app.get('/api/vehicles', (_req, res) => {
  res.json(store.getSnapshot(getOpenClientCount()).vehicles);
});

app.get('/api/vehicles/:id', (req, res) => {
  const vehicle = store.vehicles.find((v) => v.id === req.params.id);
  if (!vehicle) return res.status(404).json({ error: 'Vehicle not found' });
  res.json(vehicle);
});

app.post('/api/telemetry', (req, res) => {
  const { vehicleId, healthScore, fault } = req.body || {};
  if (!vehicleId) return res.status(400).json({ error: 'vehicleId is required' });

  const updated = store.ingestTelemetry({ vehicleId, healthScore, fault });
  if (!updated) return res.status(404).json({ error: 'Vehicle not found' });

  broadcastSnapshot();
  res.json({ vehicle: updated, snapshot: store.getSnapshot(getOpenClientCount()) });
});

app.post('/api/vehicles/:id/diagnostics', (req, res) => {
  const vehicle = store.runDiagnostics(req.params.id);
  if (!vehicle) return res.status(404).json({ error: 'Vehicle not found' });

  broadcastSnapshot();
  res.json({ vehicle, snapshot: store.getSnapshot(getOpenClientCount()) });
});

app.get('/api/alerts', (_req, res) => {
  res.json(store.getSnapshot(getOpenClientCount()).alerts);
});

app.post('/api/alerts/:id/acknowledge', (req, res) => {
  const alert = store.acknowledgeAlert(req.params.id);
  if (!alert) return res.status(404).json({ error: 'Alert not found' });

  broadcastSnapshot();
  res.json({ alert, snapshot: store.getSnapshot(getOpenClientCount()) });
});

app.get('/api/technicians', (_req, res) => {
  res.json(store.technicians);
});

app.post('/api/technicians/:id/assign', (req, res) => {
  const { task, vehicleId, faultId } = req.body || {};
  const tech = store.assignTechnician(req.params.id, { task, vehicleId, faultId });
  if (!tech) return res.status(404).json({ error: 'Technician not found' });

  broadcastSnapshot();
  res.json({ technician: tech, snapshot: store.getSnapshot(getOpenClientCount()) });
});

app.post('/api/technicians/:id/release', (req, res) => {
  const tech = store.releaseTechnician(req.params.id);
  if (!tech) return res.status(404).json({ error: 'Technician not found' });

  broadcastSnapshot();
  res.json({ technician: tech, snapshot: store.getSnapshot(getOpenClientCount()) });
});

app.get('/api/appointments', (_req, res) => {
  res.json(store.appointments);
});

app.post('/api/appointments', (req, res) => {
  const { time, vehicle, vehicleId, serviceType } = req.body || {};
  if (!time || !serviceType || (!vehicle && !vehicleId)) {
    return res.status(400).json({ error: 'time, serviceType, and vehicle (or vehicleId) are required' });
  }

  const appointment = store.createAppointment({ time, vehicle, vehicleId, serviceType });
  broadcastSnapshot();
  res.status(201).json({ appointment, snapshot: store.getSnapshot(getOpenClientCount()) });
});

app.get('/api/activity', (_req, res) => {
  res.json(store.getSnapshot(getOpenClientCount()).recentActivity);
});

let tickTimer;
if (SIMULATION_ENABLED) {
  tickTimer = setInterval(() => {
    store.simulateTelemetryTick();
    broadcastSnapshot();
  }, SIMULATION_INTERVAL_MS);
}

server.listen(PORT, () => {
  console.log(`[rootnet-server] HTTP listening on http://localhost:${PORT}`);
  console.log(`[rootnet-server] WebSocket listening on ws://localhost:${PORT}/ws`);
  console.log(
    `[rootnet-server] Telemetry simulation: ${SIMULATION_ENABLED ? `enabled (${SIMULATION_INTERVAL_MS}ms)` : 'disabled'}`
  );
});

function shutdown() {
  if (tickTimer) clearInterval(tickTimer);
  wss.close(() => {
    server.close(() => process.exit(0));
  });
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
