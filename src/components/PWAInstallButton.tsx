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
      className="inline-flex items-center gap-1.5 rounded-lg border border-[#EBC8D6] bg-[#FDF6F8] px-3.5 py-2 text-xs font-medium text-[#581632] transition-colors hover:bg-[#FCE7F3] whitespace-nowrap shrink-0"
      title="Install Balaji HR as a Laptop / Desktop App"
    >
      <MonitorDown className="h-3.5 w-3.5 text-[#9D174D]" />
      <span>Install App</span>
    </button>
  );
};
