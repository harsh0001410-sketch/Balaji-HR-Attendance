import React from 'react';
import { MonitorDown } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  onOpenInstallTab: () => void;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  onOpenInstallTab,
}) => {
  const { isInstallable, isInstalled, install } = usePWAInstall();

  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      await install();
      return;
    }
    onOpenInstallTab();
  };

  return (
    <button
      type="button"
      onClick={handleClick}
      className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.06] px-3.5 py-2 text-xs font-medium text-slate-200 backdrop-blur-sm transition-colors hover:border-cyan-400/40 hover:bg-white/[0.12] hover:text-white whitespace-nowrap shrink-0"
      title="Install Balaji HR as a Laptop / Desktop App"
    >
      <MonitorDown className="h-3.5 w-3.5 text-cyan-400" />
      <span>Install App</span>
    </button>
  );
};
