import React, { useCallback, useEffect, useRef, useState } from 'react';
import { api, getWebSocketUrl } from '../services/api';
import type {
  AppointmentStatus,
  ConnectionStatus,
  RealtimeSnapshot,
  SensorReading,
  WebSocketMessage,
} from '../types/domain';
import { RealtimeContext } from './useRealtime';

export const RealtimeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [snapshot, setSnapshot] = useState<RealtimeSnapshot | null>(null);
  const [connectionStatus, setConnectionStatus] = useState<ConnectionStatus>('connecting');
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');

  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const retryCountRef = useRef(0);
  const disposedRef = useRef(false);

  const refresh = useCallback(async () => {
    try {
      const data = await api.getSnapshot();
      if (!disposedRef.current) {
        setSnapshot(data);
        setError(null);
      }
    } catch (err) {
      if (!disposedRef.current) {
        setError(err instanceof Error ? err.message : 'Unable to reach backend server');
      }
    } finally {
      if (!disposedRef.current) {
        setIsLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    disposedRef.current = false;
    let activeSocket: WebSocket | null = null;

    const clearReconnectTimer = () => {
      if (reconnectTimerRef.current) {
        clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = null;
      }
    };

    const connect = () => {
      if (disposedRef.current) return;
      clearReconnectTimer();

      const socket = new WebSocket(getWebSocketUrl());
      activeSocket = socket;

      socket.onopen = () => {
        if (disposedRef.current || activeSocket !== socket) return;
        retryCountRef.current = 0;
        setConnectionStatus('connected');
        setError(null);
        setIsLoading(false);
      };

      socket.onmessage = (event) => {
        if (disposedRef.current || activeSocket !== socket) return;
        try {
          const message = JSON.parse(event.data) as WebSocketMessage;
          if (message.type === 'snapshot') {
            setSnapshot(message.payload);
            setIsLoading(false);
            setError(null);
          }
        } catch {
          // Ignore invalid payloads
        }
      };

      socket.onerror = () => {
        if (disposedRef.current || activeSocket !== socket) return;
        setError('Real-time stream disconnected. Retrying...');
      };

      socket.onclose = () => {
        if (disposedRef.current || activeSocket !== socket) return;
        retryCountRef.current += 1;
        const delay = Math.min(1000 * 2 ** Math.min(retryCountRef.current - 1, 3), 5000);
        setConnectionStatus(retryCountRef.current >= 3 ? 'offline' : 'reconnecting');
        reconnectTimerRef.current = setTimeout(connect, delay);
      };
    };

    api
      .getSnapshot()
      .then((data) => {
        if (!disposedRef.current) {
          setSnapshot(data);
          setError(null);
          setIsLoading(false);
        }
      })
      .catch((err) => {
        if (!disposedRef.current) {
          setError(err instanceof Error ? err.message : 'Unable to reach backend server');
          setIsLoading(false);
        }
      });

    connect();

    return () => {
      disposedRef.current = true;
      clearReconnectTimer();
      if (activeSocket) {
        activeSocket.close();
        activeSocket = null;
      }
    };
  }, []);

  const submitTelemetry = useCallback(async (vehicleId: string, reading: SensorReading) => {
    const res = await api.submitTelemetry(vehicleId, reading);
    setSnapshot(res.snapshot);
  }, []);

  const runDiagnostics = useCallback(async (vehicleId: string, reading?: SensorReading) => {
    const res = await api.runDiagnostics(vehicleId, reading);
    setSnapshot(res.snapshot);
  }, []);

  const resolveFault = useCallback(async (faultId: string) => {
    const res = await api.resolveFault(faultId);
    setSnapshot(res.snapshot);
  }, []);

  const assignTechnician = useCallback(
    async (techId: string, payload: { task?: string; vehicleId?: string; faultId?: string }) => {
      const res = await api.assignTechnician(techId, payload);
      setSnapshot(res.snapshot);
    },
    []
  );

  const releaseTechnician = useCallback(async (techId: string) => {
    const res = await api.releaseTechnician(techId);
    setSnapshot(res.snapshot);
  }, []);

  const createAppointment = useCallback(
    async (payload: {
      time: string;
      vehicle: string;
      vehicleId?: string;
      serviceType: string;
      scheduledFor?: string;
      priority?: 'normal' | 'high' | 'urgent';
    }) => {
      const res = await api.createAppointment(payload);
      setSnapshot(res.snapshot);
    },
    []
  );

  const updateAppointmentStatus = useCallback(async (appointmentId: string, status: AppointmentStatus) => {
    const res = await api.updateAppointmentStatus(appointmentId, status);
    setSnapshot(res.snapshot);
  }, []);

  const acknowledgeAlert = useCallback(async (alertId: string) => {
    const res = await api.acknowledgeAlert(alertId);
    setSnapshot(res.snapshot);
  }, []);

  const submitFeedback = useCallback(
    async (payload: {
      rating: number;
      comment: string;
      vehicleId?: string;
      appointmentId?: string;
    }) => {
      const res = await api.submitFeedback(payload);
      setSnapshot(res.snapshot);
    },
    []
  );

  const markNotificationRead = useCallback(async (id: string) => {
    const res = await api.markNotificationRead(id);
    setSnapshot(res.snapshot);
  }, []);

  const generateManufacturingReport = useCallback(async () => {
    const res = await api.generateManufacturingReport();
    setSnapshot(res.snapshot);
  }, []);

  return (
    <RealtimeContext.Provider
      value={{
        snapshot,
        connectionStatus,
        error,
        isLoading,
        searchQuery,
        setSearchQuery,
        refresh,
        submitTelemetry,
        runDiagnostics,
        resolveFault,
        assignTechnician,
        releaseTechnician,
        createAppointment,
        updateAppointmentStatus,
        acknowledgeAlert,
        submitFeedback,
        markNotificationRead,
        generateManufacturingReport,
      }}
    >
      {children}
    </RealtimeContext.Provider>
  );
};
