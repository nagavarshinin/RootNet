import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { hashPassword, hashToken, sanitizeUser } from './auth.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.join(__dirname, 'data');
const DEFAULT_DB_PATH = path.join(DATA_DIR, 'rootnet.db');

export function createDatabase(dbPath = process.env.SQLITE_PATH || DEFAULT_DB_PATH) {
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');

  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('oem', 'service', 'owner')),
      password_hash TEXT NOT NULL,
      salt TEXT NOT NULL,
      vehicle_id TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS vehicles (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      license_plate TEXT UNIQUE NOT NULL,
      owner_user_id TEXT,
      health_score INTEGER NOT NULL DEFAULT 95,
      status TEXT NOT NULL DEFAULT 'healthy' CHECK(status IN ('healthy', 'warning', 'critical')),
      bay TEXT,
      last_reading_at TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sensor_readings (
      id TEXT PRIMARY KEY,
      vehicle_id TEXT NOT NULL,
      temperature_c REAL NOT NULL,
      vibration_mms REAL NOT NULL,
      rpm REAL NOT NULL,
      pressure_bar REAL NOT NULL,
      voltage_v REAL NOT NULL,
      coolant_flow_lpm REAL NOT NULL,
      recorded_at TEXT NOT NULL,
      FOREIGN KEY (vehicle_id) REFERENCES vehicles(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS predictions (
      id TEXT PRIMARY KEY,
      vehicle_id TEXT NOT NULL,
      reading_id TEXT NOT NULL,
      model_version TEXT NOT NULL,
      dataset_source TEXT NOT NULL,
      predicted_status TEXT NOT NULL,
      predicted_fault TEXT NOT NULL,
      health_score INTEGER NOT NULL,
      confidence REAL NOT NULL,
      anomaly_score REAL NOT NULL,
      is_anomaly INTEGER NOT NULL,
      probabilities_json TEXT NOT NULL,
      explanation TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (vehicle_id) REFERENCES vehicles(id) ON DELETE CASCADE,
      FOREIGN KEY (reading_id) REFERENCES sensor_readings(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS faults (
      id TEXT PRIMARY KEY,
      vehicle_id TEXT NOT NULL,
      prediction_id TEXT,
      title TEXT NOT NULL,
      category TEXT NOT NULL,
      severity TEXT NOT NULL CHECK(severity IN ('critical', 'high', 'medium', 'low')),
      description TEXT NOT NULL,
      root_cause TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open', 'assigned', 'resolved')),
      assigned_technician_id TEXT,
      detected_at TEXT NOT NULL,
      resolved_at TEXT,
      FOREIGN KEY (vehicle_id) REFERENCES vehicles(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS alerts (
      id TEXT PRIMARY KEY,
      vehicle_id TEXT,
      fault_id TEXT,
      title TEXT NOT NULL,
      target TEXT NOT NULL,
      severity TEXT NOT NULL CHECK(severity IN ('critical', 'warning', 'info')),
      acknowledged INTEGER NOT NULL DEFAULT 0,
      acknowledged_by TEXT,
      created_at TEXT NOT NULL,
      acknowledged_at TEXT
    );

    CREATE TABLE IF NOT EXISTS technicians (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      avatar_seed TEXT NOT NULL,
      specialty TEXT NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('available', 'busy')),
      current_task TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS appointments (
      id TEXT PRIMARY KEY,
      vehicle_id TEXT,
      vehicle_name TEXT NOT NULL,
      owner_user_id TEXT,
      technician_id TEXT,
      service_type TEXT NOT NULL,
      scheduled_for TEXT,
      time_label TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'scheduled' CHECK(status IN ('scheduled', 'in-progress', 'completed', 'cancelled')),
      priority TEXT NOT NULL DEFAULT 'normal' CHECK(priority IN ('normal', 'high', 'urgent')),
      created_by_agent INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS feedback (
      id TEXT PRIMARY KEY,
      appointment_id TEXT,
      vehicle_id TEXT,
      user_id TEXT,
      rating INTEGER NOT NULL CHECK(rating BETWEEN 1 AND 5),
      comment TEXT NOT NULL,
      sentiment TEXT NOT NULL CHECK(sentiment IN ('positive', 'neutral', 'negative')),
      themes_json TEXT NOT NULL,
      summary TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS agent_runs (
      id TEXT PRIMARY KEY,
      vehicle_id TEXT,
      trigger_type TEXT NOT NULL,
      summary TEXT NOT NULL,
      steps_json TEXT NOT NULL,
      duration_ms INTEGER NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS manufacturing_reports (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      recurring_defect TEXT NOT NULL,
      affected_count INTEGER NOT NULL,
      severity TEXT NOT NULL,
      recommendation TEXT NOT NULL,
      metrics_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS activity_log (
      id TEXT PRIMARY KEY,
      type TEXT NOT NULL,
      agent TEXT,
      text TEXT NOT NULL,
      vehicle_id TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      user_id TEXT,
      vehicle_id TEXT,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      severity TEXT NOT NULL,
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );
  `);

  const repo = new RootNetRepository(db, dbPath);
  repo.seedIfEmpty();
  return repo;
}

function formatRelativeTime(isoString) {
  if (!isoString) return 'just now';
  const diffMs = Date.now() - new Date(isoString).getTime();
  const minutes = Math.max(0, Math.floor(diffMs / 60000));
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
}

export class RootNetRepository {
  constructor(db, dbPath) {
    this.db = db;
    this.dbPath = dbPath;
  }

  seedIfEmpty() {
    const now = new Date().toISOString();
    const demoPass = process.env.DEMO_PASSWORD || 'rootnet123';

    const userCount = this.db.prepare('SELECT COUNT(*) AS count FROM users').get().count;
    if (userCount === 0) {
      const insertUser = this.db.prepare(`
        INSERT INTO users (id, email, name, role, password_hash, salt, vehicle_id, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `);
      const accounts = [
        { id: 'u-oem', email: 'oem@rootnet.local', name: 'OEM Operations', role: 'oem', vehicleId: null },
        { id: 'u-service', email: 'service@rootnet.local', name: 'Service Hub Lead', role: 'service', vehicleId: null },
        { id: 'u-owner', email: 'owner@rootnet.local', name: 'Alex Morgan', role: 'owner', vehicleId: 'v1' },
      ];
      for (const acc of accounts) {
        const { hash, salt } = hashPassword(demoPass);
        insertUser.run(acc.id, acc.email, acc.name, acc.role, hash, salt, acc.vehicleId, now);
      }
    }

    const vehicleCount = this.db.prepare('SELECT COUNT(*) AS count FROM vehicles').get().count;
    if (vehicleCount === 0) {
      const insertVehicle = this.db.prepare(`
        INSERT INTO vehicles (id, name, license_plate, owner_user_id, health_score, status, bay, last_reading_at, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      insertVehicle.run('v1', 'Tesla Model 3', '8XJ-992', 'u-owner', 95, 'healthy', '4', null, now);
      insertVehicle.run('v2', 'Porsche Taycan', 'PORS-01', null, 95, 'healthy', 'Intake', null, now);
      insertVehicle.run('v3', 'Ford F-150 Lightning', 'F150-EV', null, 95, 'healthy', null, null, now);
    }

    const techCount = this.db.prepare('SELECT COUNT(*) AS count FROM technicians').get().count;
    if (techCount === 0) {
      const insertTech = this.db.prepare(`
        INSERT INTO technicians (id, name, avatar_seed, specialty, status, current_task, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `);
      insertTech.run('t1', 'Mike R.', 'Mike', 'powertrain_vibration', 'available', null, now);
      insertTech.run('t2', 'Sarah L.', 'Sarah', 'battery_thermal', 'available', null, now);
      insertTech.run('t3', 'David K.', 'David', 'coolant_restriction', 'available', null, now);
    }

    const aptCount = this.db.prepare('SELECT COUNT(*) AS count FROM appointments').get().count;
    if (aptCount === 0) {
      const insertApt = this.db.prepare(`
        INSERT INTO appointments (id, vehicle_id, vehicle_name, owner_user_id, technician_id, service_type, scheduled_for, time_label, status, priority, created_by_agent, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      insertApt.run('ap1', 'v3', 'Ford F-150 Lightning', null, null, 'Scheduled Inspection', null, '10:00 AM', 'scheduled', 'normal', 0, now);
    }

    const actCount = this.db.prepare('SELECT COUNT(*) AS count FROM activity_log').get().count;
    if (actCount === 0) {
      this.logActivity('report', 'Master Agent', 'SQLite database initialized and ready for real ML telemetry.');
    }
  }

  // --- Users & Sessions ---
  getUserByEmail(email) {
    return this.db.prepare('SELECT * FROM users WHERE email = ?').get(String(email).toLowerCase()) || null;
  }

  getUserById(id) {
    return this.db.prepare('SELECT * FROM users WHERE id = ?').get(id) || null;
  }

  createUser({ email, name, role, password, vehicleId = null }) {
    const id = `u-${randomUUID().slice(0, 8)}`;
    const { hash, salt } = hashPassword(password);
    const createdAt = new Date().toISOString();
    this.db.prepare(`
      INSERT INTO users (id, email, name, role, password_hash, salt, vehicle_id, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(id, email.toLowerCase(), name, role, hash, salt, vehicleId, createdAt);
    return sanitizeUser(this.getUserById(id));
  }

  createSession(userId, tokenHash, expiresAt) {
    this.db.prepare(`
      INSERT INTO sessions (token_hash, user_id, expires_at, created_at)
      VALUES (?, ?, ?, ?)
    `).run(tokenHash, userId, expiresAt, new Date().toISOString());
  }

  getUserBySessionToken(rawToken) {
    if (!rawToken) return null;
    const tokenHash = hashToken(rawToken);
    const row = this.db.prepare(`
      SELECT u.*, s.expires_at
      FROM sessions s
      JOIN users u ON u.id = s.user_id
      WHERE s.token_hash = ?
    `).get(tokenHash);
    if (!row) return null;
    if (new Date(row.expires_at).getTime() <= Date.now()) {
      this.deleteSessionByToken(rawToken);
      return null;
    }
    return sanitizeUser(row);
  }

  deleteSessionByToken(rawToken) {
    if (!rawToken) return;
    this.db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(hashToken(rawToken));
  }

  // --- Vehicles & Sensors ---
  getVehiclesRaw() {
    return this.db.prepare('SELECT * FROM vehicles ORDER BY id ASC').all();
  }

  getVehicleById(id) {
    return this.db.prepare('SELECT * FROM vehicles WHERE id = ?').get(id) || null;
  }

  updateVehicleHealth(vehicleId, healthScore, status, recordedAt) {
    this.db.prepare(`
      UPDATE vehicles SET health_score = ?, status = ?, last_reading_at = ? WHERE id = ?
    `).run(healthScore, status, recordedAt, vehicleId);
  }

  insertSensorReading(vehicleId, reading) {
    const id = `sr-${randomUUID().slice(0, 8)}`;
    const recordedAt = new Date().toISOString();
    this.db.prepare(`
      INSERT INTO sensor_readings (id, vehicle_id, temperature_c, vibration_mms, rpm, pressure_bar, voltage_v, coolant_flow_lpm, recorded_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      vehicleId,
      reading.temperature_c,
      reading.vibration_mms,
      reading.rpm,
      reading.pressure_bar,
      reading.voltage_v,
      reading.coolant_flow_lpm,
      recordedAt
    );
    return { id, vehicleId, ...reading, recordedAt };
  }

  getLatestSensorReading(vehicleId) {
    const row = this.db.prepare(`
      SELECT * FROM sensor_readings WHERE vehicle_id = ? ORDER BY recorded_at DESC LIMIT 1
    `).get(vehicleId);
    if (!row) return null;
    return {
      id: row.id,
      vehicleId: row.vehicle_id,
      temperature_c: row.temperature_c,
      vibration_mms: row.vibration_mms,
      rpm: row.rpm,
      pressure_bar: row.pressure_bar,
      voltage_v: row.voltage_v,
      coolant_flow_lpm: row.coolant_flow_lpm,
      recordedAt: row.recorded_at,
    };
  }

  getRecentSensorReadings(vehicleId, limit = 10) {
    return this.db.prepare(`
      SELECT * FROM sensor_readings WHERE vehicle_id = ? ORDER BY recorded_at DESC LIMIT ?
    `).all(vehicleId, limit);
  }

  countSensorReadings() {
    return this.db.prepare('SELECT COUNT(*) AS count FROM sensor_readings').get().count;
  }

  // --- Predictions ---
  insertPrediction(pred) {
    const id = `pred-${randomUUID().slice(0, 8)}`;
    const createdAt = new Date().toISOString();
    this.db.prepare(`
      INSERT INTO predictions (
        id, vehicle_id, reading_id, model_version, dataset_source,
        predicted_status, predicted_fault, health_score, confidence,
        anomaly_score, is_anomaly, probabilities_json, explanation, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      pred.vehicleId,
      pred.readingId,
      pred.modelVersion,
      pred.datasetSource,
      pred.predictedStatus,
      pred.predictedFault,
      pred.healthScore,
      pred.confidence,
      pred.anomalyScore,
      pred.isAnomaly ? 1 : 0,
      JSON.stringify({ status: pred.statusProbabilities, fault: pred.faultProbabilities }),
      pred.explanation,
      createdAt
    );
    return { id, ...pred, createdAt };
  }

  getLatestPrediction(vehicleId) {
    const row = this.db.prepare(`
      SELECT * FROM predictions WHERE vehicle_id = ? ORDER BY created_at DESC LIMIT 1
    `).get(vehicleId);
    if (!row) return null;
    return {
      id: row.id,
      vehicleId: row.vehicle_id,
      readingId: row.reading_id,
      modelVersion: row.model_version,
      datasetSource: row.dataset_source,
      predictedStatus: row.predicted_status,
      predictedFault: row.predicted_fault,
      healthScore: row.health_score,
      confidence: row.confidence,
      anomalyScore: row.anomaly_score,
      isAnomaly: Boolean(row.is_anomaly),
      probabilities: JSON.parse(row.probabilities_json),
      explanation: row.explanation,
      createdAt: row.created_at,
    };
  }

  // --- Faults ---
  getOpenFaultByVehicleAndCategory(vehicleId, category) {
    return this.db.prepare(`
      SELECT * FROM faults WHERE vehicle_id = ? AND category = ? AND status != 'resolved' ORDER BY detected_at DESC LIMIT 1
    `).get(vehicleId, category) || null;
  }

  insertFault(fault) {
    const id = `f-${randomUUID().slice(0, 8)}`;
    const detectedAt = new Date().toISOString();
    this.db.prepare(`
      INSERT INTO faults (id, vehicle_id, prediction_id, title, category, severity, description, root_cause, status, assigned_technician_id, detected_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'open', ?, ?)
    `).run(
      id,
      fault.vehicleId,
      fault.predictionId || null,
      fault.title,
      fault.category,
      fault.severity,
      fault.description,
      fault.rootCause,
      fault.assignedTechnicianId || null,
      detectedAt
    );
    return this.db.prepare('SELECT * FROM faults WHERE id = ?').get(id);
  }

  resolveFault(faultId) {
    const existing = this.db.prepare('SELECT * FROM faults WHERE id = ?').get(faultId);
    if (!existing) return null;
    const now = new Date().toISOString();
    this.db.prepare(`
      UPDATE faults SET status = 'resolved', resolved_at = ? WHERE id = ?
    `).run(now, faultId);
    if (existing.assigned_technician_id) {
      this.db.prepare(`UPDATE technicians SET status = 'available', current_task = NULL WHERE id = ?`).run(existing.assigned_technician_id);
    }
    this.db.prepare(`UPDATE alerts SET acknowledged = 1, acknowledged_at = ? WHERE fault_id = ?`).run(now, faultId);
    this.logActivity('service', 'Service Hub', `Fault resolved: ${existing.title}`, existing.vehicle_id);
    return this.db.prepare('SELECT * FROM faults WHERE id = ?').get(faultId);
  }

  resolveOpenFaultsForVehicle(vehicleId) {
    const now = new Date().toISOString();
    const openFaults = this.db
      .prepare(`SELECT id, assigned_technician_id FROM faults WHERE vehicle_id = ? AND status != 'resolved'`)
      .all(vehicleId);

    this.db
      .prepare(`UPDATE faults SET status = 'resolved', resolved_at = ? WHERE vehicle_id = ? AND status != 'resolved'`)
      .run(now, vehicleId);

    this.db
      .prepare(`UPDATE alerts SET acknowledged = 1, acknowledged_at = ? WHERE vehicle_id = ? AND acknowledged = 0`)
      .run(now, vehicleId);

    for (const f of openFaults) {
      if (f.assigned_technician_id) {
        const stillBusy = this.db
          .prepare(`SELECT COUNT(*) AS count FROM faults WHERE assigned_technician_id = ? AND status = 'assigned'`)
          .get(f.assigned_technician_id).count;
        if (stillBusy === 0) {
          this.db
            .prepare(`UPDATE technicians SET status = 'available', current_task = NULL WHERE id = ?`)
            .run(f.assigned_technician_id);
        }
      }
    }
  }

  // --- Alerts ---
  insertAlert({ vehicleId, faultId, title, target, severity }) {
    const existing = faultId
      ? this.db.prepare('SELECT * FROM alerts WHERE fault_id = ? AND acknowledged = 0').get(faultId)
      : null;
    if (existing) return existing;

    const id = `a-${randomUUID().slice(0, 8)}`;
    const createdAt = new Date().toISOString();
    this.db.prepare(`
      INSERT INTO alerts (id, vehicle_id, fault_id, title, target, severity, acknowledged, created_at)
      VALUES (?, ?, ?, ?, ?, ?, 0, ?)
    `).run(id, vehicleId || null, faultId || null, title, target, severity, createdAt);
    return this.db.prepare('SELECT * FROM alerts WHERE id = ?').get(id);
  }

  acknowledgeAlert(alertId, userId = null) {
    const existing = this.db.prepare('SELECT * FROM alerts WHERE id = ?').get(alertId);
    if (!existing) return null;
    const now = new Date().toISOString();
    this.db.prepare(`
      UPDATE alerts SET acknowledged = 1, acknowledged_by = ?, acknowledged_at = ? WHERE id = ?
    `).run(userId, now, alertId);
    this.logActivity('report', 'User', `Alert marked done: ${existing.title} (${existing.target})`, existing.vehicle_id);
    return this.db.prepare('SELECT * FROM alerts WHERE id = ?').get(alertId);
  }

  // --- Technicians ---
  getTechnicians() {
    return this.db.prepare('SELECT * FROM technicians ORDER BY id ASC').all().map((t) => ({
      id: t.id,
      name: t.name,
      avatarSeed: t.avatar_seed,
      specialty: t.specialty,
      status: t.status,
      currentTask: t.current_task || undefined,
    }));
  }

  assignTechnician(techId, { task, vehicleId, faultId }) {
    const tech = this.db.prepare('SELECT * FROM technicians WHERE id = ?').get(techId);
    if (!tech) return null;
    const taskLabel = task || 'General Maintenance';
    this.db.prepare(`UPDATE technicians SET status = 'busy', current_task = ? WHERE id = ?`).run(taskLabel, techId);
    if (faultId) {
      this.db.prepare(`UPDATE faults SET status = 'assigned', assigned_technician_id = ? WHERE id = ?`).run(techId, faultId);
    }
    const vehicle = vehicleId ? this.getVehicleById(vehicleId) : null;
    const suffix = vehicle ? ` (${vehicle.name} • ${vehicle.license_plate})` : '';
    this.logActivity('service', 'Scheduling Agent', `${tech.name} assigned to ${taskLabel}${suffix}`, vehicleId || null);
    return this.db.prepare('SELECT * FROM technicians WHERE id = ?').get(techId);
  }

  releaseTechnician(techId) {
    const tech = this.db.prepare('SELECT * FROM technicians WHERE id = ?').get(techId);
    if (!tech) return null;
    const completed = tech.current_task;
    this.db.prepare(`UPDATE technicians SET status = 'available', current_task = NULL WHERE id = ?`).run(techId);
    this.db.prepare(`
      UPDATE faults SET status = 'open', assigned_technician_id = NULL WHERE assigned_technician_id = ? AND status = 'assigned'
    `).run(techId);
    if (completed) {
      this.logActivity('service', 'Service Hub', `${tech.name} completed ${completed}`);
    }
    return this.db.prepare('SELECT * FROM technicians WHERE id = ?').get(techId);
  }

  // --- Appointments ---
  getOpenAppointmentForVehicleService(vehicleId, serviceType) {
    return this.db.prepare(`
      SELECT * FROM appointments
      WHERE vehicle_id = ? AND service_type = ? AND status IN ('scheduled', 'in-progress')
      LIMIT 1
    `).get(vehicleId, serviceType) || null;
  }

  insertAppointment({ vehicleId, vehicleName, ownerUserId, technicianId, serviceType, scheduledFor, timeLabel, priority = 'normal', createdByAgent = false }) {
    const id = `ap-${randomUUID().slice(0, 8)}`;
    const createdAt = new Date().toISOString();
    this.db.prepare(`
      INSERT INTO appointments (
        id, vehicle_id, vehicle_name, owner_user_id, technician_id,
        service_type, scheduled_for, time_label, status, priority, created_by_agent, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'scheduled', ?, ?, ?)
    `).run(
      id,
      vehicleId || null,
      vehicleName,
      ownerUserId || null,
      technicianId || null,
      serviceType,
      scheduledFor || null,
      timeLabel,
      priority,
      createdByAgent ? 1 : 0,
      createdAt
    );
    this.logActivity(
      'service',
      createdByAgent ? 'Scheduling Agent' : 'User',
      `Service scheduled for ${vehicleName} at ${timeLabel} (${serviceType})`,
      vehicleId || null
    );
    return this.db.prepare('SELECT * FROM appointments WHERE id = ?').get(id);
  }

  updateAppointmentStatus(id, status) {
    const existing = this.db.prepare('SELECT * FROM appointments WHERE id = ?').get(id);
    if (!existing) return null;
    this.db.prepare('UPDATE appointments SET status = ? WHERE id = ?').run(status, id);

    // Release assigned technician when appointment finishes or is cancelled (if not busy on another open fault)
    if ((status === 'completed' || status === 'cancelled') && existing.technician_id) {
      const stillAssignedFaults = this.db
        .prepare(`SELECT COUNT(*) AS count FROM faults WHERE assigned_technician_id = ? AND status = 'assigned'`)
        .get(existing.technician_id).count;
      if (stillAssignedFaults === 0) {
        this.db
          .prepare(`UPDATE technicians SET status = 'available', current_task = NULL WHERE id = ?`)
          .run(existing.technician_id);
      }
    }

    this.logActivity('service', 'Service Hub', `Appointment for ${existing.vehicle_name} marked ${status}`, existing.vehicle_id);
    return this.db.prepare('SELECT * FROM appointments WHERE id = ?').get(id);
  }

  // --- Feedback ---
  insertFeedback({ appointmentId, vehicleId, userId, rating, comment, sentiment, themes, summary }) {
    const id = `fb-${randomUUID().slice(0, 8)}`;
    const createdAt = new Date().toISOString();
    this.db.prepare(`
      INSERT INTO feedback (id, appointment_id, vehicle_id, user_id, rating, comment, sentiment, themes_json, summary, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(id, appointmentId || null, vehicleId || null, userId || null, rating, comment, sentiment, JSON.stringify(themes), summary, createdAt);
    this.logActivity('report', 'Feedback Agent', `New ${rating}/5 (${sentiment}) customer feedback received.`, vehicleId || null);
    return {
      id,
      appointmentId: appointmentId || undefined,
      vehicleId: vehicleId || undefined,
      userId: userId || undefined,
      rating,
      comment,
      sentiment,
      themes,
      summary,
      createdAt,
    };
  }

  getFeedback(limit = 20) {
    return this.db.prepare('SELECT * FROM feedback ORDER BY created_at DESC LIMIT ?').all(limit).map((r) => ({
      id: r.id,
      appointmentId: r.appointment_id || undefined,
      vehicleId: r.vehicle_id || undefined,
      userId: r.user_id || undefined,
      rating: r.rating,
      comment: r.comment,
      sentiment: r.sentiment,
      themes: JSON.parse(r.themes_json),
      summary: r.summary,
      createdAt: r.created_at,
    }));
  }

  // --- Agent Runs & Manufacturing Reports ---
  insertAgentRun({ vehicleId, triggerType, summary, steps, durationMs }) {
    const id = `run-${randomUUID().slice(0, 8)}`;
    const createdAt = new Date().toISOString();
    this.db.prepare(`
      INSERT INTO agent_runs (id, vehicle_id, trigger_type, summary, steps_json, duration_ms, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(id, vehicleId || null, triggerType, summary, JSON.stringify(steps), durationMs, createdAt);
    return { id, vehicleId, triggerType, summary, steps, durationMs, createdAt };
  }

  getAgentRuns(limit = 12) {
    return this.db.prepare('SELECT * FROM agent_runs ORDER BY created_at DESC LIMIT ?').all(limit).map((r) => ({
      id: r.id,
      vehicleId: r.vehicle_id || undefined,
      triggerType: r.trigger_type,
      summary: r.summary,
      steps: JSON.parse(r.steps_json),
      durationMs: r.duration_ms,
      createdAt: r.created_at,
    }));
  }

  insertManufacturingReport({ title, recurringDefect, affectedCount, severity, recommendation, metrics }) {
    const id = `mfg-${randomUUID().slice(0, 8)}`;
    const createdAt = new Date().toISOString();
    this.db.prepare(`
      INSERT INTO manufacturing_reports (id, title, recurring_defect, affected_count, severity, recommendation, metrics_json, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(id, title, recurringDefect, affectedCount, severity, recommendation, JSON.stringify(metrics), createdAt);
    this.logActivity('report', 'Manufacturing Insights Agent', `Generated report: ${title}`);
    return {
      id,
      title,
      recurringDefect,
      affectedCount,
      severity,
      recommendation,
      metrics,
      createdAt,
    };
  }

  getManufacturingReports(limit = 10) {
    return this.db.prepare('SELECT * FROM manufacturing_reports ORDER BY created_at DESC LIMIT ?').all(limit).map((r) => ({
      id: r.id,
      title: r.title,
      recurringDefect: r.recurring_defect,
      affectedCount: r.affected_count,
      severity: r.severity,
      recommendation: r.recommendation,
      metrics: JSON.parse(r.metrics_json),
      createdAt: r.created_at,
    }));
  }

  // --- Notifications & Activity ---
  insertNotification({ userId, vehicleId, title, message, severity }) {
    const id = `ntf-${randomUUID().slice(0, 8)}`;
    const createdAt = new Date().toISOString();
    this.db.prepare(`
      INSERT INTO notifications (id, user_id, vehicle_id, title, message, severity, is_read, created_at)
      VALUES (?, ?, ?, ?, ?, ?, 0, ?)
    `).run(id, userId || null, vehicleId || null, title, message, severity, createdAt);
    return { id, userId, vehicleId, title, message, severity, read: false, createdAt };
  }

  markNotificationRead(id) {
    const row = this.db.prepare('SELECT * FROM notifications WHERE id = ?').get(id);
    if (!row) return null;
    this.db.prepare('UPDATE notifications SET is_read = 1 WHERE id = ?').run(id);
    return { ...row, read: true };
  }

  getNotifications(limit = 20) {
    return this.db.prepare('SELECT * FROM notifications ORDER BY created_at DESC LIMIT ?').all(limit).map((n) => ({
      id: n.id,
      userId: n.user_id || undefined,
      vehicleId: n.vehicle_id || undefined,
      title: n.title,
      message: n.message,
      severity: n.severity,
      read: Boolean(n.is_read),
      createdAt: n.created_at,
    }));
  }

  logActivity(type, agent, text, vehicleId = null) {
    const id = `act-${randomUUID().slice(0, 8)}`;
    this.db.prepare(`
      INSERT INTO activity_log (id, type, agent, text, vehicle_id, created_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(id, type, agent || null, text, vehicleId, new Date().toISOString());
  }

  getSnapshot({ connectedClients = 0, mlMetadata = null, mlStatus = null }) {
    const vehiclesRaw = this.getVehiclesRaw();
    const openFaults = this.db.prepare(`SELECT * FROM faults WHERE status != 'resolved' ORDER BY detected_at DESC`).all();
    const allFaults = this.db.prepare(`SELECT * FROM faults ORDER BY detected_at DESC`).all();

    const vehicles = vehiclesRaw.map((v) => ({
      id: v.id,
      name: v.name,
      licensePlate: v.license_plate,
      healthScore: v.health_score,
      status: v.status,
      bay: v.bay || undefined,
      lastReadingAt: v.last_reading_at || undefined,
      latestReading: this.getLatestSensorReading(v.id) || undefined,
      latestPrediction: this.getLatestPrediction(v.id) || undefined,
      faults: openFaults
        .filter((f) => f.vehicle_id === v.id)
        .map((f) => ({
          id: f.id,
          vehicleId: f.vehicle_id,
          title: f.title,
          category: f.category,
          severity: f.severity,
          description: f.description,
          rootCause: f.root_cause,
          status: f.status,
          assignedTechnicianId: f.assigned_technician_id || undefined,
          detectedAt: f.detected_at,
        })),
    }));

    const criticalCount = vehicles.filter((v) => v.status === 'critical').length;
    const avgHealth =
      vehicles.length > 0
        ? Math.round(vehicles.reduce((sum, v) => sum + v.healthScore, 0) / vehicles.length)
        : 0;

    // Real model test-set accuracy from model_metadata.json (never fabricated!)
    const realAccuracy = mlMetadata?.metrics?.statusAccuracy
      ? Number((mlMetadata.metrics.statusAccuracy * 100).toFixed(1))
      : 0;

    const alerts = this.db.prepare('SELECT * FROM alerts ORDER BY created_at DESC LIMIT 25').all().map((a) => ({
      id: a.id,
      vehicleId: a.vehicle_id || undefined,
      faultId: a.fault_id || undefined,
      title: a.title,
      target: a.target,
      subtitle: `${a.target} • ${formatRelativeTime(a.created_at)}`,
      severity: a.severity,
      createdAt: a.created_at,
      acknowledged: Boolean(a.acknowledged),
    }));

    // Health trend derived from real persisted predictions (oldest -> newest)
    const predRows = this.db.prepare(`
      SELECT health_score, created_at FROM predictions ORDER BY created_at DESC LIMIT 20
    `).all().reverse();
    const healthTrend =
      predRows.length > 0
        ? predRows.map((p, idx) => ({
            day: new Date(p.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) || `#${idx + 1}`,
            score: p.health_score,
          }))
        : vehicles.map((v) => ({ day: v.licensePlate, score: v.healthScore }));

    // Fault category breakdown from REAL persisted faults
    const categoryCounts = new Map();
    for (const f of allFaults) {
      const label = f.category.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
      categoryCounts.set(label, (categoryCounts.get(label) || 0) + 1);
    }
    const faultCategories =
      categoryCounts.size > 0
        ? Array.from(categoryCounts.entries()).map(([name, value]) => ({ name, value }))
        : [{ name: 'No Faults Yet', value: 0 }];

    const technicians = this.getTechnicians();
    const busyTechs = technicians.filter((t) => t.status === 'busy').length;
    const baysTotal = 6;
    const activeFaultVehicles = vehicles.filter((v) => v.faults.length > 0).length;
    const baysOccupied = Math.min(baysTotal, Math.max(activeFaultVehicles, busyTechs));

    const appointments = this.db.prepare('SELECT * FROM appointments ORDER BY created_at DESC LIMIT 30').all().map((a) => ({
      id: a.id,
      vehicleId: a.vehicle_id || undefined,
      vehicle: a.vehicle_name,
      technicianId: a.technician_id || undefined,
      serviceType: a.service_type,
      scheduledFor: a.scheduled_for || undefined,
      time: a.time_label,
      status: a.status,
      priority: a.priority,
      createdByAgent: Boolean(a.created_by_agent),
      createdAt: a.created_at,
    }));

    const recentActivity = this.db.prepare('SELECT * FROM activity_log ORDER BY created_at DESC LIMIT 20').all().map((act) => ({
      id: act.id,
      type: act.type,
      agent: act.agent || undefined,
      text: act.text,
      timestamp: act.created_at,
      time: formatRelativeTime(act.created_at),
    }));

    // Highest-priority REAL ML insight from persisted predictions
    const priorityVehicle =
      vehicles.find((v) => v.status === 'critical' && v.latestPrediction) ||
      vehicles.find((v) => v.status === 'warning' && v.latestPrediction) ||
      vehicles.find((v) => v.latestPrediction) ||
      vehicles[0];

    const latestPred = priorityVehicle?.latestPrediction;
    const primaryFault = priorityVehicle?.faults[0];
    const aiInsight = latestPred
      ? {
          id: latestPred.id,
          vehicleId: priorityVehicle.id,
          vehicleName: priorityVehicle.name,
          licensePlate: priorityVehicle.licensePlate,
          title: primaryFault?.title || (latestPred.predictedFault === 'none' ? 'All Systems Nominal' : latestPred.predictedFault.replace(/_/g, ' ')),
          confidence: latestPred.confidence,
          description: latestPred.explanation,
          rootCause: primaryFault?.rootCause || (latestPred.isAnomaly ? 'Unusual sensor reading pattern detected by IsolationForest' : 'Sensors within trained healthy range'),
          detectedAt: latestPred.createdAt,
          modelVersion: latestPred.modelVersion,
          datasetSource: latestPred.datasetSource,
        }
      : {
          id: 'insight-pending',
          vehicleId: priorityVehicle?.id || '',
          vehicleName: priorityVehicle?.name || 'Fleet',
          licensePlate: priorityVehicle?.licensePlate || '',
          title: 'Waiting for First ML Analysis',
          confidence: 0,
          description: 'Send a sensor reading or run a checkup to generate a real ML prediction.',
          rootCause: 'No sensor readings analyzed yet',
          detectedAt: new Date().toISOString(),
          modelVersion: mlMetadata?.modelVersion || 'unavailable',
          datasetSource: mlMetadata?.datasetSource || 'none',
        };

    return {
      fleetStats: {
        totalVehicles: vehicles.length,
        criticalCount,
        fleetHealthScore: avgHealth,
        aiAccuracy: realAccuracy,
        modelVersion: mlMetadata?.modelVersion || 'unavailable',
        datasetSource: mlMetadata?.datasetSource || 'none',
        totalReadings: this.countSensorReadings(),
      },
      mlInfo: mlMetadata
        ? {
            modelVersion: mlMetadata.modelVersion,
            datasetSource: mlMetadata.datasetSource,
            datasetNotice: mlMetadata.datasetNotice,
            trainedAt: mlMetadata.trainedAt,
            totalSamples: mlMetadata.totalSamples,
            statusAccuracy: mlMetadata.metrics?.statusAccuracy,
            statusMacroF1: mlMetadata.metrics?.statusMacroF1,
            faultAccuracy: mlMetadata.metrics?.faultAccuracy,
            faultMacroF1: mlMetadata.metrics?.faultMacroF1,
            featureImportances: mlMetadata.featureImportances,
            workerStatus: mlStatus,
          }
        : null,
      vehicles,
      alerts,
      healthTrend,
      faultCategories,
      technicians,
      appointments,
      recentActivity,
      notifications: this.getNotifications(20),
      feedback: this.getFeedback(15),
      agentRuns: this.getAgentRuns(12),
      manufacturingReports: this.getManufacturingReports(10),
      aiInsight,
      serviceHub: {
        baysOccupied,
        baysTotal,
        partsPending: openFaults.length,
        aiOnline: Boolean(mlStatus?.ready),
      },
      connectedClients,
      updatedAt: new Date().toISOString(),
    };
  }
}
