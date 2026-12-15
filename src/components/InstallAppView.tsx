import React, { useState } from 'react';
import { Check, CheckCircle2, Copy, Laptop, MonitorDown, ShieldCheck, Wifi } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

export const InstallAppView: React.FC = () => {
  const { isInstallable, isInstalled, install } = usePWAInstall();
  const isOnline = useOnlineStatus();
  const [installFeedback, setInstallFeedback] = useState<string | null>(null);
  const [copiedUrl, setCopiedUrl] = useState(false);

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.origin);
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 2500);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleInstallClick = async () => {
    setInstallFeedback(null);
    const accepted = await install();
    if (accepted) {
      setInstallFeedback(
        'Balaji HR & Attendance Desktop App installed! You can now launch it directly from your Desktop or Start Menu.'
      );
    }
  };

  return (
    <div className="space-y-6">
      {/* Desktop Install Hero */}
      <section className="rounded-2xl border border-[#F2D6E0] bg-white p-6">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
            <div className="flex h-36 w-36 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-[#F2D6E0] bg-[#F8F9FB] p-2 shadow-sm">
              <img
                src="/balaji-app-logo.png"
                alt="Balaji HR & Attendance Desktop App Logo"
                className="h-full w-full object-contain"
              />
            </div>

            <div>
              <div className="text-xs font-semibold uppercase tracking-wider text-[#9D174D]">
                Laptop / PC Desktop Application
              </div>
              <h2 className="mt-1 text-xl font-bold text-[#4A192C]">
                Install Balaji HR &amp; Attendance on Your PC
              </h2>
              <p className="mt-1.5 max-w-2xl text-sm text-[#6E3B51]">
                Designed exclusively for Laptop &amp; Desktop HR workstations. Installing adds the{' '}
                <strong>Balaji HR</strong> shortcut to your Desktop / Start Menu and opens the app in its own dedicated window without browser tabs.
              </p>

              <div className="mt-3 flex flex-wrap items-center gap-4 text-xs text-[#6E3B51]">
                <span className="inline-flex items-center gap-1.5">
                  <Laptop className="h-4 w-4 text-[#9D174D]" />
                  <span>Windows &amp; Mac Desktop (Chrome / Edge)</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Wifi className="h-4 w-4 text-emerald-600" />
                  <span>{isOnline ? 'Online · Offline Cache Active' : 'Offline Ready'}</span>
                </span>
              </div>
            </div>
          </div>

          <div className="shrink-0">
            {isInstalled ? (
              <div className="inline-flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-5 py-3 text-sm font-semibold text-emerald-800">
                <CheckCircle2 className="h-5 w-5 text-emerald-600" />
                <span>Installed on This PC</span>
              </div>
            ) : isInstallable ? (
              <button
                type="button"
                onClick={handleInstallClick}
                className="inline-flex items-center gap-2 rounded-xl bg-[#9D174D] px-6 py-3 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-[#831843] whitespace-nowrap"
              >
                <MonitorDown className="h-5 w-5" />
                <span>Install Desktop App</span>
              </button>
            ) : (
              <div className="rounded-xl border border-[#F2D6E0] bg-[#FDF6F8] px-4 py-3 text-xs font-medium text-[#581632]">
                Open in full browser tab to trigger one-click install
              </div>
            )}
          </div>
        </div>

        {installFeedback && (
          <div className="mt-4 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
            <span>{installFeedback}</span>
          </div>
        )}
      </section>

      {/* Desktop Chrome / Edge Step-by-Step Guide */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="rounded-xl border border-[#F2D6E0] bg-white p-6">
          <h3 className="text-base font-semibold text-[#4A192C]">
            How to Install on Laptop / Desktop (Chrome or Edge)
          </h3>
          <ol className="mt-4 space-y-3 text-sm text-[#581632]">
            <li className="flex gap-3">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#FCEBF1] font-mono text-xs font-bold text-[#9D174D]">
                1
              </span>
              <span>
                Open the Shared App URL directly in <strong>Google Chrome</strong> or{' '}
                <strong>Microsoft Edge</strong> on your Laptop/PC (outside preview frames).
              </span>
            </li>
            <li className="flex gap-3">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#FCEBF1] font-mono text-xs font-bold text-[#9D174D]">
                2
              </span>
              <span>
                Click the <strong>Install Desktop App</strong> button above, or click the small{' '}
                <strong>Install (computer + arrow)</strong> icon on the right side of your browser address bar.
              </span>
            </li>
            <li className="flex gap-3">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#FCEBF1] font-mono text-xs font-bold text-[#9D174D]">
                3
              </span>
              <span>
                Confirm <strong>Install</strong> — the app opens immediately in a standalone desktop window with your <strong>Balaji HR &amp; Attendance</strong> icon pinned to Desktop / Taskbar.
              </span>
            </li>
          </ol>
        </section>

        <section className="rounded-xl border border-[#F2D6E0] bg-white p-6">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-[#9D174D]" />
            <h3 className="text-base font-semibold text-[#4A192C]">
              Desktop App Benefits for HR
            </h3>
          </div>
          <ul className="mt-4 space-y-2.5 text-sm text-[#6E3B51]">
            <li>
              • <strong>Dedicated Desktop Window</strong>: Runs cleanly like native Windows/Mac software without browser tab clutter.
            </li>
            <li>
              • <strong>Official App Icon</strong>: Uses your exact crimson <strong>Balaji HR &amp; Attendance</strong> icon on Desktop, Taskbar, and Start Menu.
            </li>
            <li>
              • <strong>Offline Excel Processing</strong>: Employee Master, biometric dump matching, and Excel generation work directly on your PC even if internet drops.
            </li>
          </ul>
        </section>
      </div>

      <section className="rounded-xl border border-[#F2D6E0] bg-white p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="text-base font-semibold text-[#4A192C]">
              Install on 2–3 Authorized HR Team PCs
            </h3>
            <p className="mt-1 text-sm text-[#6E3B51]">
              Add your team&apos;s Gmail IDs under <strong>Settings &amp; Backup → Authorized HR Users</strong>, then share this app link with them to open in Chrome/Edge and install as a Desktop App:
            </p>
            <div className="mt-2 font-mono text-xs text-[#9D174D]">
              {typeof window !== 'undefined' ? window.location.origin : ''}
            </div>
          </div>

          <button
            type="button"
            onClick={handleCopyLink}
            className="inline-flex items-center gap-2 rounded-xl border border-[#EBC8D6] bg-[#FDF6F8] px-4 py-2.5 text-xs font-semibold text-[#581632] hover:bg-[#FCE7F3] shrink-0 whitespace-nowrap"
          >
            {copiedUrl ? (
              <>
                <Check className="h-4 w-4 text-emerald-600" />
                <span>Link Copied</span>
              </>
            ) : (
              <>
                <Copy className="h-4 w-4 text-[#9D174D]" />
                <span>Copy App Link</span>
              </>
            )}
          </button>
        </div>
      </section>
    </div>
  );
};
