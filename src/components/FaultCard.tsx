import React, { useState } from 'react';
import { Car, CheckCircle2, Search, UserPlus } from 'lucide-react';
import { StatusBadge, type StatusType } from './StatusBadge';

interface FaultCardProps {
  vehicleName: string;
  licensePlate: string;
  bay?: string;
  faultTitle: string;
  rootCause?: string;
  severity: StatusType;
  assignedTechnicianName?: string;
  onAssign?: () => void;
  onRunDiagnostics?: () => Promise<void> | void;
  onResolve?: () => Promise<void> | void;
  showAssign?: boolean;
}

export const FaultCard: React.FC<FaultCardProps> = ({
  vehicleName,
  licensePlate,
  bay,
  faultTitle,
  rootCause,
  severity,
  assignedTechnicianName,
  onAssign,
  onRunDiagnostics,
  onResolve,
  showAssign = true,
}) => {
  const [isRunning, setIsRunning] = useState(false);
  const [isResolving, setIsResolving] = useState(false);

  const handleRun = async () => {
    setIsRunning(true);
    try {
      if (onRunDiagnostics) await onRunDiagnostics();
    } finally {
      setIsRunning(false);
    }
  };

  const handleResolve = async () => {
    setIsResolving(true);
    try {
      if (onResolve) await onResolve();
    } finally {
      setIsResolving(false);
    }
  };

  return (
    <div className="bg-bg-surface p-5 rounded-card border border-border-subtle flex flex-col gap-4">
      <div className="flex items-start gap-4 w-full">
        <div className="w-12 h-12 bg-bg-primary rounded-lg flex items-center justify-center border border-border-subtle flex-shrink-0">
          <Car className="w-6 h-6 text-text-secondary" />
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex justify-between items-start w-full gap-2">
            <h4 className="text-text-primary font-bold truncate">{vehicleName}</h4>
            <StatusBadge status={severity} />
          </div>
          <p className="text-text-secondary text-xs mt-0.5">
            {licensePlate} {bay && `• Bay ${bay}`}
          </p>
          <p className="text-text-primary text-sm font-semibold mt-1.5">{faultTitle}</p>
          {rootCause && (
            <p className="text-text-secondary text-xs mt-0.5 leading-relaxed">{rootCause}</p>
          )}
          {assignedTechnicianName && (
            <p className="text-accent-primary text-xs font-semibold mt-1.5">
              Assigned to: {assignedTechnicianName}
            </p>
          )}
        </div>
      </div>

      <div className="flex flex-wrap gap-2 justify-end pt-1 border-t border-border-subtle/60">
        {showAssign && onAssign && (
          <button
            type="button"
            onClick={onAssign}
            className="flex items-center gap-1.5 bg-accent-primary text-bg-primary px-3.5 py-2 rounded-pill font-bold text-xs hover:bg-opacity-90 transition-opacity"
          >
            <UserPlus className="w-3.5 h-3.5" />
            Assign Tech
          </button>
        )}

        {onRunDiagnostics && (
          <button
            type="button"
            onClick={() => void handleRun()}
            disabled={isRunning}
            className={`flex items-center gap-1.5 px-3.5 py-2 rounded-pill font-bold text-xs transition-all border ${
              isRunning
                ? 'bg-bg-surface-hover text-text-secondary border-border-subtle cursor-not-allowed'
                : 'bg-bg-primary text-text-primary hover:bg-bg-surface-hover border-border-subtle'
            }`}
          >
            <Search className={`w-3.5 h-3.5 ${isRunning ? 'animate-spin' : ''}`} />
            {isRunning ? 'Scanning...' : 'Run ML Check'}
          </button>
        )}

        {onResolve && (
          <button
            type="button"
            onClick={() => void handleResolve()}
            disabled={isResolving}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-pill font-bold text-xs border border-status-healthy/30 text-status-healthy hover:bg-status-healthy/10 transition-colors disabled:opacity-50"
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            {isResolving ? 'Closing...' : 'Resolve'}
          </button>
        )}
      </div>
    </div>
  );
};
