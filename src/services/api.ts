import type {
  AlertItem,
  Appointment,
  RealtimeSnapshot,
  Technician,
  Vehicle,
} from '../types/domain';

const API_BASE = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '');

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, {
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers || {}),
    },
    ...init,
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
  getSnapshot: () => request<RealtimeSnapshot>('/api/snapshot'),

  runDiagnostics: (vehicleId: string) =>
    request<{ vehicle: Vehicle; snapshot: RealtimeSnapshot }>(
      `/api/vehicles/${encodeURIComponent(vehicleId)}/diagnostics`,
      { method: 'POST' }
    ),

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

  createAppointment: (payload: {
    time: string;
    vehicle: string;
    vehicleId?: string;
    serviceType: string;
  }) =>
    request<{ appointment: Appointment; snapshot: RealtimeSnapshot }>(
      '/api/appointments',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    ),

  acknowledgeAlert: (alertId: string) =>
    request<{ alert: AlertItem; snapshot: RealtimeSnapshot }>(
      `/api/alerts/${encodeURIComponent(alertId)}/acknowledge`,
      { method: 'POST' }
    ),
};
