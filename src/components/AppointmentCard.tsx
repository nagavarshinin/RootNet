import React from 'react';
import { Bot, Clock, User } from 'lucide-react';
import type { AppointmentStatus } from '../types/domain';

interface AppointmentCardProps {
  time: string;
  vehicle: string;
  serviceType: string;
  status: AppointmentStatus;
  priority?: 'normal' | 'high' | 'urgent';
  createdByAgent?: boolean;
  technicianName?: string;
  onStatusChange?: (status: AppointmentStatus) => void;
}

export const AppointmentCard: React.FC<AppointmentCardProps> = ({
  time,
  vehicle,
  serviceType,
  status,
  priority = 'normal',
  createdByAgent = false,
  technicianName,
  onStatusChange,
}) => {
  return (
    <div className="relative pl-6 pb-4 border-l-2 border-border-subtle last:pb-0">
      <div
        className={`absolute -left-[5px] top-1.5 w-2 h-2 rounded-full ${
          status === 'completed'
            ? 'bg-status-healthy'
            : status === 'cancelled'
            ? 'bg-text-secondary'
            : status === 'in-progress'
            ? 'bg-status-info'
            : priority === 'urgent'
            ? 'bg-status-critical'
            : 'bg-border-subtle'
        }`}
      />

      <div className="bg-bg-primary p-4 rounded-card border border-border-subtle hover:bg-bg-surface-hover transition-colors space-y-2.5">
        <div className="flex justify-between items-start gap-2">
          <div className="min-w-0">
            <h4 className="text-text-primary font-bold text-sm truncate">{vehicle}</h4>
            <p className="text-text-secondary text-xs mt-0.5">{serviceType}</p>
            {technicianName && (
              <p className="text-accent-primary text-[11px] font-semibold mt-1 inline-flex items-center gap-1">
                <User className="w-3 h-3" />
                {technicianName}
              </p>
            )}
          </div>
          <div className="flex items-center gap-1 text-text-secondary text-xs font-semibold flex-shrink-0">
            <Clock className="w-3 h-3" />
            {time.toUpperCase()}
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 flex-wrap pt-1">
          <div className="flex items-center gap-1.5 flex-wrap">
            {createdByAgent && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-pill text-[10px] font-bold bg-accent-primary/10 text-accent-primary border border-accent-primary/25">
                <Bot className="w-3 h-3" />
                Agent
              </span>
            )}
            {priority === 'urgent' && status !== 'completed' && status !== 'cancelled' && (
              <span className="px-2 py-0.5 rounded-pill text-[10px] font-bold uppercase bg-status-critical/10 text-status-critical border border-status-critical/25">
                Urgent
              </span>
            )}
            <span
              className={`text-[10px] font-bold uppercase tracking-wider ${
                status === 'completed'
                  ? 'text-status-healthy'
                  : status === 'in-progress'
                  ? 'text-status-info'
                  : 'text-text-secondary'
              }`}
            >
              {status}
            </span>
          </div>

          {onStatusChange && status !== 'completed' && status !== 'cancelled' && (
            <div className="flex gap-1.5">
              {status === 'scheduled' && (
                <button
                  type="button"
                  onClick={() => onStatusChange('in-progress')}
                  className="px-2.5 py-1 rounded-pill text-[10px] font-bold bg-bg-surface border border-border-subtle text-text-primary hover:border-accent-primary transition-colors"
                >
                  Start
                </button>
              )}
              <button
                type="button"
                onClick={() => onStatusChange('completed')}
                className="px-2.5 py-1 rounded-pill text-[10px] font-bold bg-status-healthy/10 border border-status-healthy/30 text-status-healthy hover:bg-status-healthy/20 transition-colors"
              >
                Complete
              </button>
              <button
                type="button"
                onClick={() => onStatusChange('cancelled')}
                className="px-2.5 py-1 rounded-pill text-[10px] font-bold bg-status-critical/10 border border-status-critical/25 text-status-critical hover:bg-status-critical/20 transition-colors"
              >
                Cancel
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
