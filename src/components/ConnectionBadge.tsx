import React from 'react';
import type { ConnectionStatus } from '../types/domain';

interface ConnectionBadgeProps {
  status: ConnectionStatus;
  className?: string;
}

const config: Record<ConnectionStatus, { label: string; dot: string; style: string }> = {
  connected: {
    label: 'Live',
    dot: 'bg-status-healthy animate-pulse',
    style: 'bg-status-healthy/10 text-status-healthy border-status-healthy/25',
  },
  connecting: {
    label: 'Connecting',
    dot: 'bg-status-info animate-pulse',
    style: 'bg-status-info/10 text-status-info border-status-info/25',
  },
  reconnecting: {
    label: 'Reconnecting',
    dot: 'bg-status-warning animate-pulse',
    style: 'bg-status-warning/10 text-status-warning border-status-warning/25',
  },
  offline: {
    label: 'Offline',
    dot: 'bg-status-critical',
    style: 'bg-status-critical/10 text-status-critical border-status-critical/25',
  },
};

export const ConnectionBadge: React.FC<ConnectionBadgeProps> = ({ status, className = '' }) => {
  const current = config[status];
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-pill text-[11px] font-bold uppercase tracking-wider border ${current.style} ${className}`}
    >
      <span className={`w-2 h-2 rounded-full ${current.dot}`} />
      {current.label}
    </span>
  );
};
