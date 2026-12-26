import React from 'react';
import { Bell, Search, Menu } from 'lucide-react';
import { useRealtime } from '../context/useRealtime';
import { ConnectionBadge } from './ConnectionBadge';

interface TopNavProps {
  onMenuClick?: () => void;
}

export const TopNav: React.FC<TopNavProps> = ({ onMenuClick }) => {
  const { connectionStatus, snapshot, searchQuery, setSearchQuery } = useRealtime();
  const unreadAlerts = snapshot?.alerts.filter((a) => !a.acknowledged).length ?? 0;

  return (
    <header className="h-20 border-b border-border-subtle bg-bg-primary/80 backdrop-blur-md sticky top-0 z-40 flex items-center justify-between px-6">
      <div className="flex items-center gap-4">
        <button
          onClick={onMenuClick}
          aria-label="Open navigation menu"
          className="lg:hidden p-2 text-text-secondary hover:text-text-primary"
        >
          <Menu className="w-6 h-6" />
        </button>
        <div className="hidden md:flex items-center gap-2 bg-bg-surface border border-border-subtle rounded-pill px-4 py-2 w-96">
          <Search className="w-4 h-4 text-text-secondary" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search vehicles, issues, or technicians..."
            className="bg-transparent border-none outline-none text-sm text-text-primary w-full placeholder:text-text-secondary"
          />
        </div>
      </div>

      <div className="flex items-center gap-4">
        <ConnectionBadge status={connectionStatus} />
        <button className="relative p-2 text-text-secondary hover:text-text-primary transition-colors">
          <Bell className="w-6 h-6" />
          {unreadAlerts > 0 && (
            <span className="absolute top-0.5 right-0.5 min-w-[18px] h-[18px] px-1 bg-status-critical text-white text-[10px] font-bold rounded-full flex items-center justify-center border-2 border-bg-primary">
              {unreadAlerts > 9 ? '9+' : unreadAlerts}
            </span>
          )}
        </button>
        <div className="w-10 h-10 rounded-full bg-bg-surface border border-border-subtle overflow-hidden flex items-center justify-center cursor-pointer hover:border-accent-primary transition-colors">
          <img src="https://api.dicebear.com/7.x/avataaars/svg?seed=Alex" alt="Profile" className="w-full h-full object-cover" />
        </div>
      </div>
    </header>
  );
};
