import { createContext, useContext } from 'react';
import type { ConnectionStatus, RealtimeSnapshot } from '../types/domain';

export interface RealtimeContextValue {
  snapshot: RealtimeSnapshot | null;
  connectionStatus: ConnectionStatus;
  error: string | null;
  isLoading: boolean;
  searchQuery: string;
  setSearchQuery: (query: string) => void;
  refresh: () => Promise<void>;
  runDiagnostics: (vehicleId: string) => Promise<void>;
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
  }) => Promise<void>;
  acknowledgeAlert: (alertId: string) => Promise<void>;
}

export const RealtimeContext = createContext<RealtimeContextValue | undefined>(undefined);

export function useRealtime(): RealtimeContextValue {
  const ctx = useContext(RealtimeContext);
  if (!ctx) {
    throw new Error('useRealtime must be used inside a RealtimeProvider');
  }
  return ctx;
}
