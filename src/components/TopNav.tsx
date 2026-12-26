import React from 'react';
import { Bell, Search, Menu, LogIn, LogOut } from 'lucide-react';
import { useRealtime } from '../context/useRealtime';
import { useAuth } from '../context/useAuth';
import { ConnectionBadge } from './ConnectionBadge';

interface TopNavProps {
  onMenuClick?: () => void;
}

export const TopNav: React.FC<TopNavProps> = ({ onMenuClick }) => {
  const { connectionStatus, snapshot, searchQuery, setSearchQuery } = useRealtime();
  const { user, openAuthModal, logout } = useAuth();
  const unreadAlerts = snapshot?.alerts.filter((a) => !a.acknowledged).length ?? 0;

  return (
    <header className="h-20 border-b border-border-subtle bg-bg-primary/80 backdrop-blur-md sticky top-0 z-40 flex items-center justify-between px-6 gap-4">
      <div className="flex items-center gap-4">
        <button
          onClick={onMenuClick}
          aria-label="Open navigation menu"
          className="lg:hidden p-2 text-text-secondary hover:text-text-primary"
        >
          <Menu className="w-6 h-6" />
        </button>
        <div className="hidden md:flex items-center gap-2 bg-bg-surface border border-border-subtle rounded-pill px-4 py-2 w-80 xl:w-96">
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

      <div className="flex items-center gap-3">
        <ConnectionBadge status={connectionStatus} />

        <div className="relative p-2 text-text-secondary">
          <Bell className="w-5 h-5" />
          {unreadAlerts > 0 && (
            <span className="absolute top-0.5 right-0.5 min-w-[18px] h-[18px] px-1 bg-status-critical text-white text-[10px] font-bold rounded-full flex items-center justify-center border-2 border-bg-primary">
              {unreadAlerts > 9 ? '9+' : unreadAlerts}
            </span>
          )}
        </div>

        {user ? (
          <div className="flex items-center gap-2">
            <div className="hidden sm:flex flex-col items-end">
              <span className="text-xs font-bold text-text-primary leading-tight">{user.name}</span>
              <span className="text-[10px] font-bold uppercase tracking-wider text-accent-primary">{user.role}</span>
            </div>
            <button
              type="button"
              onClick={() => void logout()}
              title="Sign out"
              aria-label="Sign out"
              className="p-2 rounded-pill bg-bg-surface border border-border-subtle text-text-secondary hover:text-text-primary hover:border-accent-primary/40 transition-colors"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={openAuthModal}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-pill bg-accent-primary text-bg-primary text-xs font-bold hover:bg-opacity-90 transition-opacity"
          >
            <LogIn className="w-3.5 h-3.5" />
            Sign In
          </button>
        )}
      </div>
    </header>
  );
};
