import React from 'react';
import { LogOut, RefreshCw, ShieldAlert } from 'lucide-react';
import { BalajiLogo } from './BalajiLogo';

interface AccessDeniedViewProps {
  userEmail: string;
  checking: boolean;
  errorMessage?: string | null;
  onRecheck: () => void;
  onSignOut: () => void;
}

export const AccessDeniedView: React.FC<AccessDeniedViewProps> = ({
  userEmail,
  checking,
  errorMessage,
  onRecheck,
  onSignOut,
}) => {
  return (
    <div className="flex min-h-screen items-center justify-center bg-[#FDF6F8] p-6 text-[#2A1822]">
      <div className="w-full max-w-md rounded-2xl border border-[#F2D6E0] bg-white p-8 shadow-sm">
        <div className="border-b border-[#F5E1E8] pb-5">
          <BalajiLogo />
          <div className="mt-4 flex items-center gap-2 text-red-700">
            <ShieldAlert className="h-5 w-5 shrink-0" />
            <h1 className="text-lg font-bold text-[#4A192C]">
              Access Not Authorized
            </h1>
          </div>
          <p className="mt-2 text-sm text-[#6E3B51]">
            You are signed in as{' '}
            <strong className="font-mono text-[#4A192C]">{userEmail}</strong>, which is not currently on the authorized Balaji HR team list.
          </p>
        </div>

        <div className="mt-5 rounded-xl border border-[#F5E1E8] bg-[#FDF6F8] p-4 text-xs text-[#581632]">
          <p>
            This private workspace is restricted to approved HR team PCs only. Ask your Balaji HR Workspace Admin to approve{' '}
            <strong className="font-mono">{userEmail}</strong> under{' '}
            <strong>Settings &amp; Backup → Authorized HR Users</strong>.
          </p>
        </div>

        {errorMessage && (
          <div className="mt-4 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800">
            {errorMessage}
          </div>
        )}

        <div className="mt-6 flex flex-col gap-2.5 sm:flex-row">
          <button
            type="button"
            disabled={checking}
            onClick={onRecheck}
            className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-[#9D174D] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#831843] disabled:opacity-60"
          >
            <RefreshCw className={`h-4 w-4 ${checking ? 'animate-spin' : ''}`} />
            <span>{checking ? 'Checking...' : 'Check Access Again'}</span>
          </button>
          <button
            type="button"
            onClick={onSignOut}
            className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl border border-[#EBC8D6] bg-white px-4 py-2.5 text-sm font-medium text-[#581632] hover:bg-[#FCE7F3]"
          >
            <LogOut className="h-4 w-4 text-[#9D174D]" />
            <span>Switch Account</span>
          </button>
        </div>
      </div>
    </div>
  );
};
