import React from 'react';
import { RefreshCw, WifiOff } from 'lucide-react';
import { useRealtime } from '../context/useRealtime';

export const RealtimeFallback: React.FC = () => {
  const { isLoading, error, refresh, connectionStatus } = useRealtime();

  if (isLoading && connectionStatus !== 'offline') {
    return (
      <div className="flex flex-col items-center justify-center py-24 text-center space-y-4">
        <RefreshCw className="w-8 h-8 text-accent-primary animate-spin" />
        <div>
          <h2 className="text-lg font-bold text-text-primary">Connecting to RootNet Server</h2>
          <p className="text-sm text-text-secondary mt-1">Streaming real-time vehicle telemetry...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center justify-center py-24 text-center space-y-4">
      <div className="w-12 h-12 rounded-full bg-status-critical/10 text-status-critical flex items-center justify-center border border-status-critical/20">
        <WifiOff className="w-6 h-6" />
      </div>
      <div className="max-w-md space-y-1">
        <h2 className="text-lg font-bold text-text-primary">Backend Offline</h2>
        <p className="text-sm text-text-secondary">
          {error || 'Start the backend server with npm run server (or npm run dev:all).'}
        </p>
      </div>
      <button
        onClick={() => void refresh()}
        className="inline-flex items-center gap-2 bg-accent-primary text-bg-primary font-bold px-5 py-2.5 rounded-pill hover:bg-opacity-90 transition-opacity text-sm"
      >
        <RefreshCw className="w-4 h-4" />
        Retry Connection
      </button>
    </div>
  );
};
