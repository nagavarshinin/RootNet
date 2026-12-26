import { createContext, useContext } from 'react';
import type { AppointmentStatus, ConnectionStatus, RealtimeSnapshot, SensorReading } from '../types/domain';

export interface RealtimeContextValue {
  snapshot: RealtimeSnapshot | null;
  connectionStatus: ConnectionStatus;
  error: string | null;
  isLoading: boolean;
  searchQuery: string;
  setSearchQuery: (query: string) => void;
  refresh: () => Promise<void>;
  submitTelemetry: (vehicleId: string, reading: SensorReading) => Promise<void>;
  runDiagnostics: (vehicleId: string, reading?: SensorReading) => Promise<void>;
  resolveFault: (faultId: string) => Promise<void>;
  assignTechnician: (
    techId: string,
    payload: { task?: string; vehicleId?: string; faultId?: string }
  ) => Promise<void>;
  releaseTechnician: (techId: string) => Promise<void>;
  createAppointment: (payload: {
    time: string;
    vehicle: string;
    vehicleId?: string;
    serviceType: string;
    scheduledFor?: string;
    priority?: 'normal' | 'high' | 'urgent';
  }) => Promise<void>;
  updateAppointmentStatus: (appointmentId: string, status: AppointmentStatus) => Promise<void>;
  acknowledgeAlert: (alertId: string) => Promise<void>;
  submitFeedback: (payload: {
    rating: number;
    comment: string;
    vehicleId?: string;
    appointmentId?: string;
  }) => Promise<void>;
  markNotificationRead: (id: string) => Promise<void>;
  generateManufacturingReport: () => Promise<void>;
}

export const RealtimeContext = createContext<RealtimeContextValue | undefined>(undefined);

export function useRealtime(): RealtimeContextValue {
  const ctx = useContext(RealtimeContext);
  if (!ctx) {
    throw new Error('useRealtime must be used inside a RealtimeProvider');
  }
  return ctx;
}
