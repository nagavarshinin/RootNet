import { randomUUID } from 'node:crypto';

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function scoreToStatus(score) {
  if (score < 45) return 'critical';
  if (score < 80) return 'warning';
  return 'healthy';
}

function formatSubtitleTime(isoString) {
  const diffMs = Date.now() - new Date(isoString).getTime();
  const minutes = Math.max(0, Math.floor(diffMs / 60000));
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
}

export class RootNetStore {
  constructor() {
    const now = Date.now();

    this.vehicles = [
      {
        id: 'v1',
        name: 'Tesla Model 3',
        licensePlate: '8XJ-992',
        healthScore: 42,
        status: 'critical',
        bay: '4',
        faults: [
          {
            id: 'f1',
            vehicleId: 'v1',
            title: 'Battery Cell Failure',
            severity: 'critical',
            description: 'Thermal variance detected in module B.',
            detectedAt: new Date(now - 10 * 60000).toISOString(),
          },
        ],
      },
      {
        id: 'v2',
        name: 'Porsche Taycan',
        licensePlate: 'PORS-01',
        healthScore: 68,
        status: 'warning',
        bay: 'Intake',
        faults: [
          {
            id: 'f2',
            vehicleId: 'v2',
            title: 'Thermal Management',
            severity: 'high',
            description: 'Coolant flow restricted.',
            detectedAt: new Date(now - 42 * 60000).toISOString(),
          },
        ],
      },
      {
        id: 'v3',
        name: 'Ford F-150 Lightning',
        licensePlate: 'F150-EV',
        healthScore: 95,
        status: 'healthy',
        faults: [],
      },
    ];

    this.fleetStats = {
      totalVehicles: 12405,
      criticalCount: this.computeCriticalCount(),
      fleetHealthScore: 94,
      aiAccuracy: 99.2,
    };

    this.alerts = [
      {
        id: 'a1',
        vehicleId: 'v1',
        title: 'Powertrain Malfunction',
        target: '8XJ-992',
        severity: 'critical',
        createdAt: new Date(now - 2 * 60000).toISOString(),
        acknowledged: false,
      },
      {
        id: 'a2',
        vehicleId: 'v2',
        title: 'Coolant Flow Restricted',
        target: 'PORS-01',
        severity: 'warning',
        createdAt: new Date(now - 15 * 60000).toISOString(),
        acknowledged: false,
      },
      {
        id: 'a3',
        title: 'OTA Update Pending',
        target: 'Fleet Wide',
        severity: 'info',
        createdAt: new Date(now - 60 * 60000).toISOString(),
        acknowledged: false,
      },
    ];

    this.healthTrend = [
      { day: 'Mon', score: 85 },
      { day: 'Tue', score: 87 },
      { day: 'Wed', score: 89 },
      { day: 'Thu', score: 92 },
      { day: 'Fri', score: 91 },
      { day: 'Sat', score: 93 },
      { day: 'Sun', score: 94 },
    ];

    this.faultCategories = [
      { name: 'Battery', value: 45 },
      { name: 'Powertrain', value: 30 },
      { name: 'Sensors', value: 15 },
      { name: 'Software', value: 10 },
    ];

    this.technicians = [
      {
        id: 't1',
        name: 'Mike R.',
        avatarSeed: 'Mike',
        status: 'busy',
        currentTask: 'Replacing Brake Calipers',
      },
      {
        id: 't2',
        name: 'Sarah L.',
        avatarSeed: 'Sarah',
        status: 'available',
      },
      {
        id: 't3',
        name: 'David K.',
        avatarSeed: 'David',
        status: 'busy',
        currentTask: 'Engine Diagnostics',
      },
    ];

    this.appointments = [
      {
        id: 'ap1',
        time: '10:00 AM',
        vehicle: 'Ford F-150 Lightning',
        vehicleId: 'v3',
        serviceType: 'Regular Maintenance',
        status: 'scheduled',
      },
      {
        id: 'ap2',
        time: '11:30 AM',
        vehicle: 'BMW i3',
        serviceType: 'Sensor Calibration',
        status: 'scheduled',
      },
      {
        id: 'ap3',
        time: '02:00 PM',
        vehicle: 'Rivian R1T',
        serviceType: 'Suspension Check',
        status: 'scheduled',
      },
    ];

    this.recentActivity = [
      {
        id: 'act-1',
        type: 'ota',
        text: 'OTA Update 1.4 deployed successfully',
        timestamp: new Date(now - 10 * 60000).toISOString(),
      },
      {
        id: 'act-2',
        type: 'fault',
        text: 'Critical fault reported on Tesla Model 3 (8XJ-992)',
        timestamp: new Date(now - 45 * 60000).toISOString(),
      },
      {
        id: 'act-3',
        type: 'service',
        text: 'Diagnostics queued for Porsche Taycan (PORS-01)',
        timestamp: new Date(now - 120 * 60000).toISOString(),
      },
      {
        id: 'act-4',
        type: 'report',
        text: 'Fleet health summary updated',
        timestamp: new Date(now - 300 * 60000).toISOString(),
      },
    ];

    this.baysTotal = 6;
    this.partsPending = 12;
  }

  computeCriticalCount() {
    return this.vehicles.filter((v) => v.status === 'critical').length;
  }

  computeAIInsight() {
    const criticalVehicle =
      this.vehicles.find((v) => v.faults.some((f) => f.severity === 'critical')) ||
      this.vehicles.find((v) => v.faults.length > 0) ||
      this.vehicles[0];

    const fault = criticalVehicle?.faults[0];
    if (!criticalVehicle || !fault) {
      return {
        id: 'insight-nominal',
        vehicleId: criticalVehicle?.id ?? '',
        vehicleName: criticalVehicle?.name ?? 'Fleet',
        licensePlate: criticalVehicle?.licensePlate ?? '',
        title: 'Fleet Operating Normally',
        confidence: 99,
        description: 'No active anomalies detected across monitored vehicles.',
        rootCause: 'All subsystems nominal',
        detectedAt: new Date().toISOString(),
      };
    }

    return {
      id: `insight-${fault.id}`,
      vehicleId: criticalVehicle.id,
      vehicleName: criticalVehicle.name,
      licensePlate: criticalVehicle.licensePlate,
      title: fault.title,
      confidence: Math.round(clamp(94 + (100 - criticalVehicle.healthScore) * 0.08, 90, 99.6)),
      description: fault.description,
      rootCause:
        fault.severity === 'critical'
          ? 'Module B voltage variance'
          : 'Restricted thermal coolant circulation',
      detectedAt: fault.detectedAt,
    };
  }

  pushActivity(type, text) {
    this.recentActivity.unshift({
      id: `act-${randomUUID().slice(0, 8)}`,
      type,
      text,
      timestamp: new Date().toISOString(),
    });
    if (this.recentActivity.length > 15) {
      this.recentActivity.length = 15;
    }
  }

  getSnapshot(connectedClients = 0) {
    const busyTechs = this.technicians.filter((t) => t.status === 'busy').length;
    const vehiclesInBay = this.vehicles.filter((v) => Boolean(v.bay)).length;
    const baysOccupied = Math.min(this.baysTotal, Math.max(vehiclesInBay, busyTechs + 1));

    return {
      fleetStats: {
        ...this.fleetStats,
        criticalCount: this.computeCriticalCount(),
      },
      vehicles: this.vehicles.map((v) => ({
        ...v,
        faults: v.faults.map((f) => ({ ...f })),
      })),
      alerts: this.alerts.map((a) => ({
        ...a,
        subtitle: `${a.target} • ${formatSubtitleTime(a.createdAt)}`,
      })),
      healthTrend: this.healthTrend.map((p) => ({ ...p })),
      faultCategories: this.faultCategories.map((c) => ({ ...c })),
      technicians: this.technicians.map((t) => ({ ...t })),
      appointments: this.appointments.map((ap) => ({ ...ap })),
      recentActivity: this.recentActivity.map((act) => ({
        ...act,
        time: formatSubtitleTime(act.timestamp),
      })),
      aiInsight: this.computeAIInsight(),
      serviceHub: {
        baysOccupied,
        baysTotal: this.baysTotal,
        partsPending: this.partsPending,
        aiOnline: true,
      },
      connectedClients,
      updatedAt: new Date().toISOString(),
    };
  }

  simulateTelemetryTick() {
    // Gently fluctuate live vehicle health scores around realistic values
    const target = this.vehicles[Math.floor(Math.random() * this.vehicles.length)];
    if (!target) return;

    const delta = Math.floor(Math.random() * 5) - 2; // -2..+2
    if (delta === 0) return;

    const minFloor = target.faults.some((f) => f.severity === 'critical') ? 34 : target.faults.length > 0 ? 55 : 88;
    const maxCeil = target.faults.some((f) => f.severity === 'critical') ? 52 : target.faults.length > 0 ? 78 : 99;

    target.healthScore = clamp(target.healthScore + delta, minFloor, maxCeil);
    target.status = scoreToStatus(target.healthScore);

    // Update fleet-level aggregate subtly
    const fleetDelta = Math.random() > 0.7 ? (Math.random() > 0.5 ? 1 : -1) : 0;
    this.fleetStats.fleetHealthScore = clamp(this.fleetStats.fleetHealthScore + fleetDelta, 88, 99);
    this.fleetStats.aiAccuracy = Number(
      clamp(this.fleetStats.aiAccuracy + (Math.random() * 0.2 - 0.1), 98.0, 99.8).toFixed(1)
    );
    this.fleetStats.criticalCount = this.computeCriticalCount();

    const lastPoint = this.healthTrend[this.healthTrend.length - 1];
    if (lastPoint) {
      lastPoint.score = this.fleetStats.fleetHealthScore;
    }
  }

  ingestTelemetry({ vehicleId, healthScore, fault }) {
    const vehicle = this.vehicles.find((v) => v.id === vehicleId);
    if (!vehicle) return null;

    if (typeof healthScore === 'number' && !Number.isNaN(healthScore)) {
      vehicle.healthScore = Math.round(clamp(healthScore, 0, 100));
      vehicle.status = scoreToStatus(vehicle.healthScore);
    }

    if (fault && fault.title) {
      const severity = ['critical', 'high', 'medium', 'low'].includes(fault.severity)
        ? fault.severity
        : 'medium';
      const newFault = {
        id: `f-${randomUUID().slice(0, 8)}`,
        vehicleId: vehicle.id,
        title: String(fault.title).trim(),
        severity,
        description: String(fault.description || 'Telemetry anomaly reported.').trim(),
        detectedAt: new Date().toISOString(),
      };
      vehicle.faults.unshift(newFault);

      this.alerts.unshift({
        id: `a-${randomUUID().slice(0, 8)}`,
        vehicleId: vehicle.id,
        title: newFault.title,
        target: vehicle.licensePlate,
        severity: severity === 'critical' ? 'critical' : severity === 'low' ? 'info' : 'warning',
        createdAt: new Date().toISOString(),
        acknowledged: false,
      });
      if (this.alerts.length > 20) this.alerts.length = 20;

      const category = this.faultCategories.find((c) =>
        newFault.title.toLowerCase().includes(c.name.toLowerCase())
      );
      if (category) category.value += 1;

      this.pushActivity('fault', `${newFault.title} detected on ${vehicle.name} (${vehicle.licensePlate})`);
    }

    this.fleetStats.criticalCount = this.computeCriticalCount();
    return vehicle;
  }

  runDiagnostics(vehicleId) {
    const vehicle = this.vehicles.find((v) => v.id === vehicleId);
    if (!vehicle) return null;

    // Simulate diagnostic recalibration improving score slightly
    const improvement = vehicle.faults.length > 0 ? 4 : 1;
    vehicle.healthScore = clamp(vehicle.healthScore + improvement, 0, 100);
    vehicle.status = scoreToStatus(vehicle.healthScore);
    this.fleetStats.criticalCount = this.computeCriticalCount();

    this.pushActivity(
      'service',
      `Diagnostics completed for ${vehicle.name} (${vehicle.licensePlate}) — health ${vehicle.healthScore}%`
    );
    return vehicle;
  }

  assignTechnician(techId, { task, vehicleId, faultId }) {
    const tech = this.technicians.find((t) => t.id === techId);
    if (!tech) return null;

    const vehicle = vehicleId ? this.vehicles.find((v) => v.id === vehicleId) : undefined;
    const fault = vehicle && faultId ? vehicle.faults.find((f) => f.id === faultId) : undefined;

    tech.status = 'busy';
    tech.currentTask = task || fault?.title || 'General Maintenance';

    if (fault) {
      fault.assignedTechnicianId = tech.id;
    }

    const context = vehicle ? ` (${vehicle.name} • ${vehicle.licensePlate})` : '';
    this.pushActivity('service', `${tech.name} assigned to ${tech.currentTask}${context}`);
    return tech;
  }

  releaseTechnician(techId) {
    const tech = this.technicians.find((t) => t.id === techId);
    if (!tech) return null;

    const completedTask = tech.currentTask;
    tech.status = 'available';
    delete tech.currentTask;

    for (const vehicle of this.vehicles) {
      for (const fault of vehicle.faults) {
        if (fault.assignedTechnicianId === tech.id) {
          delete fault.assignedTechnicianId;
        }
      }
    }

    if (completedTask) {
      this.pushActivity('service', `${tech.name} completed ${completedTask}`);
    }
    return tech;
  }

  createAppointment({ time, vehicle, vehicleId, serviceType }) {
    const resolvedVehicle = vehicleId
      ? this.vehicles.find((v) => v.id === vehicleId)
      : undefined;

    const appointment = {
      id: `ap-${randomUUID().slice(0, 8)}`,
      time: String(time).trim(),
      vehicle: String(vehicle || resolvedVehicle?.name || 'Vehicle').trim(),
      vehicleId: resolvedVehicle?.id,
      serviceType: String(serviceType).trim(),
      status: 'scheduled',
    };

    this.appointments.push(appointment);
    this.appointments.sort((a, b) => a.time.localeCompare(b.time));
    this.pushActivity('service', `Service scheduled for ${appointment.vehicle} at ${appointment.time}`);
    return appointment;
  }

  acknowledgeAlert(alertId) {
    const alert = this.alerts.find((a) => a.id === alertId);
    if (!alert) return null;

    alert.acknowledged = true;
    this.pushActivity('report', `Alert acknowledged: ${alert.title} (${alert.target})`);
    return alert;
  }
}
