export const SENSOR_RANGES = {
  temperature_c: { min: -20, max: 160, label: 'Temperature (°C)' },
  vibration_mms: { min: 0, max: 30, label: 'Vibration (mm/s)' },
  rpm: { min: 0, max: 12000, label: 'RPM' },
  pressure_bar: { min: 0, max: 10, label: 'Pressure (bar)' },
  voltage_v: { min: 200, max: 500, label: 'Voltage (V)' },
  coolant_flow_lpm: { min: 0, max: 30, label: 'Coolant Flow (L/min)' },
};

export function validateEmail(email) {
  const value = String(email || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) || value.length > 160) {
    return { ok: false, error: 'Please enter a valid email address.' };
  }
  return { ok: true, value };
}

export function validatePassword(password) {
  const value = String(password || '');
  if (value.length < 6 || value.length > 128) {
    return { ok: false, error: 'Password must be between 6 and 128 characters.' };
  }
  return { ok: true, value };
}

export function validateSensorReading(input) {
  if (!input || typeof input !== 'object') {
    return { ok: false, error: 'Sensor reading payload is required.' };
  }

  const normalized = {};
  for (const [key, range] of Object.entries(SENSOR_RANGES)) {
    const raw = input[key];
    const num = Number(raw);
    if (raw === undefined || raw === null || raw === '' || !Number.isFinite(num)) {
      return { ok: false, error: `${range.label} must be a valid number.` };
    }
    if (num < range.min || num > range.max) {
      return { ok: false, error: `${range.label} must be between ${range.min} and ${range.max}.` };
    }
    normalized[key] = Number(num.toFixed(2));
  }

  return { ok: true, value: normalized };
}

export function validateAppointmentInput(input) {
  if (!input || typeof input !== 'object') {
    return { ok: false, error: 'Appointment details are required.' };
  }

  const time = String(input.time || '').trim();
  const serviceType = String(input.serviceType || '').trim();
  const vehicle = String(input.vehicle || '').trim();
  const vehicleId = input.vehicleId ? String(input.vehicleId).trim() : undefined;
  const scheduledFor = input.scheduledFor ? String(input.scheduledFor).trim() : undefined;
  const priority = ['normal', 'high', 'urgent'].includes(input.priority) ? input.priority : 'normal';

  if (!time || time.length > 40) {
    return { ok: false, error: 'A valid appointment time is required.' };
  }
  if (!serviceType || serviceType.length > 120) {
    return { ok: false, error: 'Service type is required (max 120 chars).' };
  }
  if (!vehicle && !vehicleId) {
    return { ok: false, error: 'Vehicle or vehicleId is required.' };
  }

  return { ok: true, value: { time, serviceType, vehicle, vehicleId, scheduledFor, priority } };
}

export function validateFeedbackInput(input) {
  if (!input || typeof input !== 'object') {
    return { ok: false, error: 'Feedback payload is required.' };
  }

  const rating = Number(input.rating);
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
    return { ok: false, error: 'Rating must be an integer between 1 and 5.' };
  }

  const comment = String(input.comment || '').trim();
  if (comment.length > 1000) {
    return { ok: false, error: 'Comment must be 1000 characters or fewer.' };
  }

  const vehicleId = input.vehicleId ? String(input.vehicleId).trim() : undefined;
  const appointmentId = input.appointmentId ? String(input.appointmentId).trim() : undefined;

  return { ok: true, value: { rating, comment, vehicleId, appointmentId } };
}

export function validateAppointmentStatus(status) {
  const allowed = ['scheduled', 'in-progress', 'completed', 'cancelled'];
  if (!allowed.includes(status)) {
    return { ok: false, error: `Status must be one of: ${allowed.join(', ')}.` };
  }
  return { ok: true, value: status };
}
