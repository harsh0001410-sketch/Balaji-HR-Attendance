import React from 'react';
import { useOnlineStatus } from '../hooks/usePWAInstall';

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div className="fixed bottom-4 left-4 z-50 flex items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs font-medium text-amber-900 shadow-lg">
      <span className="h-2 w-2 rounded-full bg-amber-500 animate-pulse" />
      <span>Offline Mode — Local Employee Master &amp; Excel generator still active.</span>
    </div>
  );
};
