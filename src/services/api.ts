import type {
  AlertItem,
  Appointment,
  AppointmentStatus,
  AuthUser,
  Fault,
  FeedbackItem,
  ManufacturingReport,
  RealtimeSnapshot,
  SensorReading,
  Technician,
  UserRole,
} from '../types/domain';

const API_BASE = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '');
const TOKEN_KEY = 'rootnet_auth_token';

export function getStoredToken(): string | null {
  try {
    return window.localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setStoredToken(token: string | null): void {
  try {
    if (token) {
      window.localStorage.setItem(TOKEN_KEY, token);
    } else {
      window.localStorage.removeItem(TOKEN_KEY);
    }
  } catch {
    // Ignore storage quota issues
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const token = getStoredToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((init?.headers as Record<string, string>) || {}),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const response = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers,
  });

  if (!response.ok) {
    let message = `Request failed (${response.status})`;
    try {
      const body = await response.json();
      if (body?.error) message = body.error;
    } catch {
      // Keep default status message
    }
    throw new Error(message);
  }

  return response.json() as Promise<T>;
}

export function getWebSocketUrl(): string {
  const explicit = import.meta.env.VITE_WS_URL;
  if (explicit) return explicit;

  if (API_BASE) {
    const parsed = new URL(API_BASE);
    parsed.protocol = parsed.protocol === 'https:' ? 'wss:' : 'ws:';
    parsed.pathname = '/ws';
    return parsed.toString();
  }

  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}/ws`;
}

export const api = {
  // Auth
  login: (email: string, password: string) =>
    request<{ token: string; expiresAt: string; user: AuthUser }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),

  register: (payload: { email: string; password: string; name: string; role: UserRole }) =>
    request<{ token: string; expiresAt: string; user: AuthUser }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  logout: () => request<{ ok: boolean }>('/api/auth/logout', { method: 'POST' }),

  me: () => request<{ user: AuthUser }>('/api/auth/me'),

  // Snapshot
  getSnapshot: () => request<RealtimeSnapshot>('/api/snapshot'),

  // Real ML Telemetry & Diagnostics
  submitTelemetry: (vehicleId: string, reading: SensorReading) =>
    request<{ snapshot: RealtimeSnapshot }>('/api/telemetry', {
      method: 'POST',
      body: JSON.stringify({ vehicleId, reading }),
    }),

  runDiagnostics: (vehicleId: string, reading?: SensorReading) =>
    request<{ snapshot: RealtimeSnapshot }>(
      `/api/vehicles/${encodeURIComponent(vehicleId)}/diagnostics`,
      {
        method: 'POST',
        body: reading ? JSON.stringify({ reading }) : undefined,
      }
    ),

  // Faults & Alerts
  resolveFault: (faultId: string) =>
    request<{ fault: Fault; snapshot: RealtimeSnapshot }>(
      `/api/faults/${encodeURIComponent(faultId)}/resolve`,
      { method: 'POST' }
    ),

  acknowledgeAlert: (alertId: string) =>
    request<{ alert: AlertItem; snapshot: RealtimeSnapshot }>(
      `/api/alerts/${encodeURIComponent(alertId)}/acknowledge`,
      { method: 'POST' }
    ),

  // Technicians
  assignTechnician: (
    techId: string,
    payload: { task?: string; vehicleId?: string; faultId?: string }
  ) =>
    request<{ technician: Technician; snapshot: RealtimeSnapshot }>(
      `/api/technicians/${encodeURIComponent(techId)}/assign`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    ),

  releaseTechnician: (techId: string) =>
    request<{ technician: Technician; snapshot: RealtimeSnapshot }>(
      `/api/technicians/${encodeURIComponent(techId)}/release`,
      { method: 'POST' }
    ),

  // Appointments
  createAppointment: (payload: {
    time: string;
    vehicle: string;
    vehicleId?: string;
    serviceType: string;
    scheduledFor?: string;
    priority?: 'normal' | 'high' | 'urgent';
  }) =>
    request<{ appointment: Appointment; snapshot: RealtimeSnapshot }>(
      '/api/appointments',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    ),

  updateAppointmentStatus: (appointmentId: string, status: AppointmentStatus) =>
    request<{ appointment: Appointment; snapshot: RealtimeSnapshot }>(
      `/api/appointments/${encodeURIComponent(appointmentId)}/status`,
      {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      }
    ),

  // Feedback Agent
  submitFeedback: (payload: {
    rating: number;
    comment: string;
    vehicleId?: string;
    appointmentId?: string;
  }) =>
    request<{ feedback: FeedbackItem; snapshot: RealtimeSnapshot }>('/api/feedback', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  // Customer Engagement Agent
  askAssistant: (question: string, vehicleId: string) =>
    request<{ reply: string; suggestedAction: string | null }>('/api/assistant/query', {
      method: 'POST',
      body: JSON.stringify({ question, vehicleId }),
    }),

  // Notifications
  markNotificationRead: (id: string) =>
    request<{ snapshot: RealtimeSnapshot }>(
      `/api/notifications/${encodeURIComponent(id)}/read`,
      { method: 'POST' }
    ),

  // Manufacturing Insights Agent
  generateManufacturingReport: () =>
    request<{ report: ManufacturingReport; snapshot: RealtimeSnapshot }>(
      '/api/manufacturing/reports/generate',
      { method: 'POST' }
    ),
};
