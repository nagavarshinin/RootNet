import React, { useState } from 'react';
import { MobileBottomNav, type OwnerTab } from '../components/MobileBottomNav';
import { Sidebar } from '../components/Sidebar';

interface MobileLayoutProps {
  children: React.ReactNode;
  activeTab: OwnerTab;
  onTabChange: (tab: OwnerTab) => void;
  isDrawerOpen?: boolean;
  onCloseDrawer?: () => void;
}

export const MobileLayout: React.FC<MobileLayoutProps> = ({
  children,
  activeTab,
  onTabChange,
  isDrawerOpen = false,
  onCloseDrawer,
}) => {
  const [internalOpen, setInternalOpen] = useState(false);
  const drawerOpen = onCloseDrawer ? isDrawerOpen : internalOpen;
  const closeDrawer = onCloseDrawer || (() => setInternalOpen(false));

  return (
    <div className="flex min-h-screen bg-bg-primary text-text-primary">
      {/* Desktop side navigation for easy switching across all three views */}
      <Sidebar />

      {/* Mobile slide-out drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-black/60 backdrop-blur-sm" onClick={closeDrawer} />
          <div className="relative z-10">
            <Sidebar
              className="flex"
              showClose
              onClose={closeDrawer}
              onNavigate={closeDrawer}
            />
          </div>
        </div>
      )}

      {/* Centered mobile app shell */}
      <div className="flex-1 bg-[#000000] sm:bg-black/60 flex items-center justify-center p-0 sm:p-6 min-w-0">
        <div className="w-full h-[100dvh] sm:h-[844px] max-w-[430px] bg-bg-primary relative sm:rounded-[2rem] sm:border-[8px] sm:border-bg-surface overflow-hidden shadow-2xl flex flex-col">
          <main className="flex-1 overflow-y-auto pb-24 relative scroll-smooth" style={{ scrollbarWidth: 'none' }}>
            {children}
          </main>
          <MobileBottomNav activeTab={activeTab} onTabChange={onTabChange} />
        </div>
      </div>
    </div>
  );
};
