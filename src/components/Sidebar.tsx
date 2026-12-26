import React from 'react';
import { NavLink } from 'react-router-dom';
import { LayoutDashboard, Wrench, Smartphone, Home, Settings, X } from 'lucide-react';

interface SidebarProps {
  className?: string;
  onNavigate?: () => void;
  showClose?: boolean;
  onClose?: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  className = '',
  onNavigate,
  showClose = false,
  onClose,
}) => {
  const linkClass = ({ isActive }: { isActive: boolean }) =>
    `flex items-center gap-3 px-4 py-3 rounded-lg transition-colors font-medium ${
      isActive
        ? 'bg-bg-surface-hover text-accent-primary'
        : 'text-text-secondary hover:text-text-primary hover:bg-bg-surface-hover'
    }`;

  return (
    <aside
      className={`flex flex-col w-64 bg-bg-surface border-r border-border-subtle h-screen sticky top-0 ${
        className || 'hidden lg:flex'
      }`}
    >
      <div className="p-6 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 bg-accent-primary rounded-md flex items-center justify-center">
            <LayoutDashboard className="text-bg-primary w-5 h-5" />
          </div>
          <span className="text-xl font-bold text-text-primary tracking-wide">RootNet</span>
        </div>
        {showClose && (
          <button
            onClick={onClose}
            aria-label="Close navigation menu"
            className="p-1.5 rounded-md text-text-secondary hover:text-text-primary hover:bg-bg-primary transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        )}
      </div>

      <nav className="flex-1 px-4 space-y-2 mt-4">
        <NavLink to="/" end className={linkClass} onClick={onNavigate}>
          <Home className="w-5 h-5" />
          Home
        </NavLink>
        <NavLink to="/oem" className={linkClass} onClick={onNavigate}>
          <LayoutDashboard className="w-5 h-5" />
          OEM Dashboard
        </NavLink>
        <NavLink to="/service" className={linkClass} onClick={onNavigate}>
          <Wrench className="w-5 h-5" />
          Service Center
        </NavLink>
        <NavLink to="/owner" className={linkClass} onClick={onNavigate}>
          <Smartphone className="w-5 h-5" />
          Owner App
        </NavLink>
      </nav>

      <div className="p-4 mt-auto">
        <NavLink
          to="/theme"
          onClick={onNavigate}
          className="flex items-center gap-3 px-4 py-3 rounded-lg text-text-secondary hover:text-text-primary hover:bg-bg-surface-hover transition-colors font-medium w-full text-left"
        >
          <Settings className="w-5 h-5" />
          Appearance
        </NavLink>
      </div>
    </aside>
  );
};
