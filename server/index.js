import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import { WebSocketServer, WebSocket } from 'ws';
import { createDatabase } from './db.js';
import { MLClient } from './mlClient.js';
import { createSessionToken, sanitizeUser, verifyPassword } from './auth.js';
import {
  validateAppointmentInput,
  validateAppointmentStatus,
  validateEmail,
  validateFeedbackInput,
  validatePassword,
  validateSensorReading,
} from './validation.js';
import { MasterAgent } from './agents/masterAgent.js';
import { customerEngagementAgent } from './agents/customerEngagementAgent.js';
import { feedbackAgent } from './agents/feedbackAgent.js';
import { manufacturingInsightsAgent } from './agents/manufacturingInsightsAgent.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIST_DIR = path.resolve(__dirname, '..', 'dist');
const PORT = Number(process.env.PORT || 4000);
const ALLOWED_ORIGINS = [
  ...(process.env.CORS_ORIGIN || 'http://localhost:5173,http://127.0.0.1:5173')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
  ...(process.env.RENDER_EXTERNAL_URL ? [process.env.RENDER_EXTERNAL_URL] : []),
  ...(process.env.RAILWAY_PUBLIC_DOMAIN ? [`https://${process.env.RAILWAY_PUBLIC_DOMAIN}`] : []),
];
const TELEMETRY_API_KEY = process.env.TELEMETRY_API_KEY || '';

const repo = createDatabase();
const mlClient = new MLClient();
const masterAgent = new MasterAgent({ repo, mlClient });

const app = express();
app.disable('x-powered-by');

// Basic security headers
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin || ALLOWED_ORIGINS.includes(origin) || ALLOWED_ORIGINS.includes('*')) {
        callback(null, true);
      } else {
        callback(new Error(`Origin ${origin} is not allowed by CORS`));
      }
    },
    credentials: true,
  })
);
app.use(express.json({ limit: '100kb' }));

// Lightweight in-memory rate limiter for auth & write-heavy endpoints
const rateBuckets = new Map();
function rateLimit(maxRequests, windowMs) {
  return (req, res, next) => {
    const key = `${req.ip}:${req.baseUrl}${req.path}`;
    const now = Date.now();
    const bucket = rateBuckets.get(key) || { count: 0, resetAt: now + windowMs };
    if (now > bucket.resetAt) {
      bucket.count = 0;
      bucket.resetAt = now + windowMs;
    }
    bucket.count += 1;
    rateBuckets.set(key, bucket);
    if (bucket.count > maxRequests) {
      return res.status(429).json({ error: 'Too many requests. Please slow down.' });
    }
    next();
  };
}

// Extract bearer token from Authorization header
function extractToken(req) {
  const header = req.headers.authorization || '';
  if (header.startsWith('Bearer ')) return header.slice(7).trim();
  return null;
}

// Attach req.user if valid token present
app.use((req, _res, next) => {
  const token = extractToken(req);
  if (token) {
    req.user = repo.getUserBySessionToken(token);
  }
  next();
});

function requireAuth(req, res, next) {
  if (!req.user) {
    return res.status(401).json({ error: 'Authentication required. Please sign in.' });
  }
  next();
}

function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Authentication required. Please sign in.' });
    }
    if (!roles.includes(req.user.role)) {
      return res.status(403).json({ error: `Forbidden: requires role ${roles.join(' or ')}.` });
    }
    next();
  };
}

function requireAuthOrTelemetryKey(req, res, next) {
  if (req.user && ['oem', 'service'].includes(req.user.role)) {
    return next();
  }
  if (TELEMETRY_API_KEY && req.headers['x-telemetry-key'] === TELEMETRY_API_KEY) {
    return next();
  }
  if (req.user) {
    return res.status(403).json({ error: 'Forbidden: requires oem or service role.' });
  }
  return res.status(401).json({ error: 'Authentication required to submit sensor telemetry.' });
}

const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws' });

function getOpenClientCount() {
  let count = 0;
  for (const client of wss.clients) {
    if (client.readyState === WebSocket.OPEN) count += 1;
  }
  return count;
}

function currentSnapshot() {
  return repo.getSnapshot({
    connectedClients: getOpenClientCount(),
    mlMetadata: mlClient.getMetadata(),
    mlStatus: mlClient.getStatus(),
  });
}

function broadcastSnapshot() {
  const payload = currentSnapshot();
  const message = JSON.stringify({ type: 'snapshot', payload });
  for (const client of wss.clients) {
    if (client.readyState === WebSocket.OPEN) {
      client.send(message);
    }
  }
}

wss.on('connection', (ws) => {
  ws.send(JSON.stringify({ type: 'snapshot', payload: currentSnapshot() }));

  ws.on('message', (raw) => {
    try {
      const msg = JSON.parse(raw.toString());
      if (msg?.type === 'ping') {
        ws.send(JSON.stringify({ type: 'pong', timestamp: new Date().toISOString() }));
      } else if (msg?.type === 'request_snapshot') {
        ws.send(JSON.stringify({ type: 'snapshot', payload: currentSnapshot() }));
      }
    } catch {
      // Ignore malformed client frames
    }
  });
});

// --- Health & Model Metadata ---
app.get('/api/health', (_req, res) => {
  res.json({
    status: 'ok',
    database: 'sqlite',
    uptimeSeconds: Math.round(process.uptime()),
    wsClients: getOpenClientCount(),
    ml: mlClient.getStatus(),
    readingsCount: repo.countSensorReadings(),
    updatedAt: new Date().toISOString(),
  });
});

app.get('/api/ml/metadata', (_req, res) => {
  const meta = mlClient.getMetadata();
  if (!meta) return res.status(503).json({ error: 'ML metadata unavailable. Run python ml/train.py.' });
  res.json({ ...meta, workerStatus: mlClient.getStatus() });
});

// --- Auth Endpoints ---
app.post('/api/auth/login', rateLimit(20, 60_000), (req, res) => {
  const emailCheck = validateEmail(req.body?.email);
  if (!emailCheck.ok) return res.status(400).json({ error: emailCheck.error });

  const passCheck = validatePassword(req.body?.password);
  if (!passCheck.ok) return res.status(400).json({ error: passCheck.error });

  const user = repo.getUserByEmail(emailCheck.value);
  if (!user || !verifyPassword(passCheck.value, user.password_hash, user.salt)) {
    return res.status(401).json({ error: 'Invalid email or password.' });
  }

  const { rawToken, tokenHash, expiresAt } = createSessionToken();
  repo.createSession(user.id, tokenHash, expiresAt);

  res.json({
    token: rawToken,
    expiresAt,
    user: sanitizeUser(user),
  });
});

app.post('/api/auth/register', rateLimit(10, 60_000), (req, res) => {
  const emailCheck = validateEmail(req.body?.email);
  if (!emailCheck.ok) return res.status(400).json({ error: emailCheck.error });

  const passCheck = validatePassword(req.body?.password);
  if (!passCheck.ok) return res.status(400).json({ error: passCheck.error });

  const name = String(req.body?.name || '').trim();
  if (!name || name.length > 80) {
    return res.status(400).json({ error: 'Name is required (max 80 characters).' });
  }

  // Self-registration defaults to 'owner' role unless explicitly allowed
  const requestedRole = req.body?.role;
  const role = ['owner', 'service', 'oem'].includes(requestedRole) ? requestedRole : 'owner';

  if (repo.getUserByEmail(emailCheck.value)) {
    return res.status(409).json({ error: 'An account with that email already exists.' });
  }

  const created = repo.createUser({
    email: emailCheck.value,
    name,
    role,
    password: passCheck.value,
    vehicleId: role === 'owner' ? 'v1' : null,
  });

  const { rawToken, tokenHash, expiresAt } = createSessionToken();
  repo.createSession(created.id, tokenHash, expiresAt);

  res.status(201).json({ token: rawToken, expiresAt, user: created });
});

app.post('/api/auth/logout', (req, res) => {
  const token = extractToken(req);
  if (token) repo.deleteSessionByToken(token);
  res.json({ ok: true });
});

app.get('/api/auth/me', requireAuth, (req, res) => {
  res.json({ user: req.user });
});

// --- Snapshot & Vehicles ---
app.get('/api/snapshot', (_req, res) => {
  res.json(currentSnapshot());
});

app.get('/api/vehicles', (_req, res) => {
  res.json(currentSnapshot().vehicles);
});

app.get('/api/vehicles/:id', (req, res) => {
  const vehicle = currentSnapshot().vehicles.find((v) => v.id === req.params.id);
  if (!vehicle) return res.status(404).json({ error: 'Vehicle not found' });
  res.json(vehicle);
});

app.get('/api/vehicles/:id/readings', (req, res) => {
  const vehicle = repo.getVehicleById(req.params.id);
  if (!vehicle) return res.status(404).json({ error: 'Vehicle not found' });
  res.json(repo.getRecentSensorReadings(vehicle.id, 25));
});

// --- Real ML Telemetry Ingestion + Master Agent Workflow ---
app.post('/api/telemetry', rateLimit(60, 60_000), requireAuthOrTelemetryKey, async (req, res, next) => {
  try {
    const vehicleId = String(req.body?.vehicleId || '').trim();
    if (!vehicleId) return res.status(400).json({ error: 'vehicleId is required.' });
    if (!repo.getVehicleById(vehicleId)) return res.status(404).json({ error: 'Vehicle not found.' });

    const sensorCheck = validateSensorReading(req.body?.reading || req.body);
    if (!sensorCheck.ok) return res.status(400).json({ error: sensorCheck.error });

    const outcome = await masterAgent.runTelemetryWorkflow({
      vehicleId,
      readingInput: sensorCheck.value,
      triggerType: 'telemetry',
    });

    broadcastSnapshot();
    res.status(201).json({ ...outcome, snapshot: currentSnapshot() });
  } catch (err) {
    next(err);
  }
});

// Run a live ML checkup on the vehicle's latest stored reading (or provided reading)
app.post('/api/vehicles/:id/diagnostics', rateLimit(30, 60_000), requireAuth, async (req, res, next) => {
  try {
    const vehicle = repo.getVehicleById(req.params.id);
    if (!vehicle) return res.status(404).json({ error: 'Vehicle not found.' });

    let readingInput;
    if (req.body?.reading) {
      const check = validateSensorReading(req.body.reading);
      if (!check.ok) return res.status(400).json({ error: check.error });
      readingInput = check.value;
    } else {
      const latest = repo.getLatestSensorReading(vehicle.id);
      if (!latest) {
        return res.status(400).json({
          error: 'No sensor reading stored yet for this vehicle. Submit telemetry first.',
        });
      }
      readingInput = {
        temperature_c: latest.temperature_c,
        vibration_mms: latest.vibration_mms,
        rpm: latest.rpm,
        pressure_bar: latest.pressure_bar,
        voltage_v: latest.voltage_v,
        coolant_flow_lpm: latest.coolant_flow_lpm,
      };
    }

    const outcome = await masterAgent.runTelemetryWorkflow({
      vehicleId: vehicle.id,
      readingInput,
      triggerType: 'diagnostics',
    });

    broadcastSnapshot();
    res.json({ ...outcome, snapshot: currentSnapshot() });
  } catch (err) {
    next(err);
  }
});

// --- Faults & Alerts ---
app.post('/api/faults/:id/resolve', requireRole('service', 'oem'), (req, res) => {
  const resolved = repo.resolveFault(req.params.id);
  if (!resolved) return res.status(404).json({ error: 'Fault not found.' });
  broadcastSnapshot();
  res.json({ fault: resolved, snapshot: currentSnapshot() });
});

app.get('/api/alerts', (_req, res) => {
  res.json(currentSnapshot().alerts);
});

app.post('/api/alerts/:id/acknowledge', requireRole('service', 'oem'), (req, res) => {
  const alert = repo.acknowledgeAlert(req.params.id, req.user.id);
  if (!alert) return res.status(404).json({ error: 'Alert not found.' });
  broadcastSnapshot();
  res.json({ alert, snapshot: currentSnapshot() });
});

// --- Technicians ---
app.get('/api/technicians', (_req, res) => {
  res.json(repo.getTechnicians());
});

app.post('/api/technicians/:id/assign', requireRole('service', 'oem'), (req, res) => {
  const tech = repo.assignTechnician(req.params.id, {
    task: req.body?.task ? String(req.body.task).slice(0, 120) : undefined,
    vehicleId: req.body?.vehicleId,
    faultId: req.body?.faultId,
  });
  if (!tech) return res.status(404).json({ error: 'Technician not found.' });
  broadcastSnapshot();
  res.json({ technician: tech, snapshot: currentSnapshot() });
});

app.post('/api/technicians/:id/release', requireRole('service', 'oem'), (req, res) => {
  const tech = repo.releaseTechnician(req.params.id);
  if (!tech) return res.status(404).json({ error: 'Technician not found.' });
  broadcastSnapshot();
  res.json({ technician: tech, snapshot: currentSnapshot() });
});

// --- Appointments ---
app.get('/api/appointments', (_req, res) => {
  res.json(currentSnapshot().appointments);
});

app.post('/api/appointments', requireAuth, (req, res) => {
  const check = validateAppointmentInput(req.body);
  if (!check.ok) return res.status(400).json({ error: check.error });

  const resolvedVehicle = check.value.vehicleId
    ? repo.getVehicleById(check.value.vehicleId)
    : null;

  const appointment = repo.insertAppointment({
    vehicleId: resolvedVehicle?.id || null,
    vehicleName: check.value.vehicle || resolvedVehicle?.name || 'Vehicle',
    ownerUserId: req.user.role === 'owner' ? req.user.id : null,
    serviceType: check.value.serviceType,
    scheduledFor: check.value.scheduledFor,
    timeLabel: check.value.time,
    priority: check.value.priority,
    createdByAgent: false,
  });

  broadcastSnapshot();
  res.status(201).json({ appointment, snapshot: currentSnapshot() });
});

app.patch('/api/appointments/:id/status', requireRole('service', 'oem'), (req, res) => {
  const check = validateAppointmentStatus(req.body?.status);
  if (!check.ok) return res.status(400).json({ error: check.error });

  const updated = repo.updateAppointmentStatus(req.params.id, check.value);
  if (!updated) return res.status(404).json({ error: 'Appointment not found.' });
  broadcastSnapshot();
  res.json({ appointment: updated, snapshot: currentSnapshot() });
});

// --- Customer Feedback (Feedback Agent) ---
app.get('/api/feedback', (_req, res) => {
  res.json(repo.getFeedback(30));
});

app.post('/api/feedback', requireAuth, (req, res) => {
  const check = validateFeedbackInput(req.body);
  if (!check.ok) return res.status(400).json({ error: check.error });

  const analysis = feedbackAgent.analyze({ rating: check.value.rating, comment: check.value.comment });
  const saved = repo.insertFeedback({
    appointmentId: check.value.appointmentId,
    vehicleId: check.value.vehicleId,
    userId: req.user.id,
    rating: check.value.rating,
    comment: check.value.comment,
    sentiment: analysis.sentiment,
    themes: analysis.themes,
    summary: analysis.summary,
  });

  broadcastSnapshot();
  res.status(201).json({ feedback: saved, snapshot: currentSnapshot() });
});

// --- Customer Engagement Agent Q&A / Voice Assistant ---
app.post('/api/assistant/query', (req, res) => {
  const question = String(req.body?.question || '').trim();
  const vehicleId = String(req.body?.vehicleId || 'v1').trim();
  if (!question) return res.status(400).json({ error: 'Question is required.' });

  const vehicle = repo.getVehicleById(vehicleId);
  const latestReading = vehicle ? repo.getLatestSensorReading(vehicle.id) : null;
  const latestPrediction = vehicle ? repo.getLatestPrediction(vehicle.id) : null;
  const openFaults = vehicle
    ? repo.db.prepare(`SELECT * FROM faults WHERE vehicle_id = ? AND status != 'resolved' ORDER BY detected_at DESC`).all(vehicle.id)
    : [];
  const appointments = vehicle
    ? repo.db.prepare(`SELECT * FROM appointments WHERE vehicle_id = ? AND status IN ('scheduled', 'in-progress') ORDER BY created_at DESC`).all(vehicle.id)
    : [];

  const result = customerEngagementAgent.answerQuestion({
    question,
    vehicle,
    latestReading,
    latestPrediction,
    openFaults,
    appointments,
  });
  res.json(result);
});

// --- Notifications ---
app.post('/api/notifications/:id/read', requireAuth, (req, res) => {
  const updated = repo.markNotificationRead(req.params.id);
  if (!updated) return res.status(404).json({ error: 'Notification not found.' });
  broadcastSnapshot();
  res.json({ notification: updated, snapshot: currentSnapshot() });
});

// --- Multi-Agent Runs & Manufacturing Insights ---
app.get('/api/agents/runs', (_req, res) => {
  res.json(repo.getAgentRuns(20));
});

app.get('/api/manufacturing/reports', (_req, res) => {
  res.json(repo.getManufacturingReports(15));
});

app.post('/api/manufacturing/reports/generate', requireRole('oem'), (_req, res) => {
  const report = manufacturingInsightsAgent.generateReport(repo);
  broadcastSnapshot();
  res.status(201).json({ report, snapshot: currentSnapshot() });
});

app.get('/api/activity', (_req, res) => {
  res.json(currentSnapshot().recentActivity);
});

// Serve built React SPA in production / live demo mode
if (fs.existsSync(path.join(DIST_DIR, 'index.html'))) {
  app.use(express.static(DIST_DIR));
  app.get(/^(?!\/api\/|\/ws$).*/, (req, res, next) => {
    if (path.extname(req.path)) return next();
    res.sendFile(path.join(DIST_DIR, 'index.html'));
  });
}

// Centralized error handler (never leaks stack traces)
app.use((err, _req, res, _next) => {
  console.error('[rootnet-server] Error:', err.message);
  if (err.message?.includes('not allowed by CORS')) {
    return res.status(403).json({ error: err.message });
  }
  res.status(500).json({ error: 'Internal server error.' });
});

// Run initial REAL ML baseline telemetry ONLY on first boot when no sensor readings exist
async function seedInitialMLReadings() {
  if (repo.countSensorReadings() > 0) return;

  console.log('[rootnet-server] Running initial Master Agent + ML baseline analysis...');
  const baselines = [
    {
      vehicleId: 'v1', // Tesla Model 3 — elevated battery temperature & voltage sag
      readingInput: {
        temperature_c: 88.4,
        vibration_mms: 2.7,
        rpm: 3350,
        pressure_bar: 3.05,
        voltage_v: 356.2,
        coolant_flow_lpm: 9.2,
      },
    },
    {
      vehicleId: 'v2', // Porsche Taycan — restricted coolant flow warning
      readingInput: {
        temperature_c: 64.8,
        vibration_mms: 2.1,
        rpm: 2980,
        pressure_bar: 2.45,
        voltage_v: 389.5,
        coolant_flow_lpm: 7.1,
      },
    },
    {
      vehicleId: 'v3', // Ford F-150 Lightning — healthy baseline
      readingInput: {
        temperature_c: 37.2,
        vibration_mms: 1.7,
        rpm: 2750,
        pressure_bar: 3.22,
        voltage_v: 399.1,
        coolant_flow_lpm: 12.8,
      },
    },
  ];

  for (const sample of baselines) {
    try {
      await masterAgent.runTelemetryWorkflow({
        vehicleId: sample.vehicleId,
        readingInput: sample.readingInput,
        triggerType: 'baseline',
      });
    } catch (err) {
      console.error(`[rootnet-server] Baseline ML run failed for ${sample.vehicleId}:`, err.message);
    }
  }
  broadcastSnapshot();
}

server.listen(PORT, async () => {
  console.log(`[rootnet-server] HTTP listening on http://localhost:${PORT}`);
  console.log(`[rootnet-server] WebSocket listening on ws://localhost:${PORT}/ws`);
  console.log(`[rootnet-server] SQLite DB ready at ${repo.dbPath}`);

  try {
    await mlClient.waitUntilReady();
    console.log(`[rootnet-server] ML worker ready (${mlClient.getStatus().modelVersion})`);
    await seedInitialMLReadings();
  } catch (err) {
    console.error('[rootnet-server] ML worker unavailable:', err.message);
  }
});

function shutdown() {
  mlClient.stop();
  wss.close(() => {
    server.close(() => process.exit(0));
  });
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
