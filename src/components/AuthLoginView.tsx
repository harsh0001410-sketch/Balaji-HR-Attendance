import React, { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Cloud,
  KeyRound,
  Lock,
  LogIn,
  Mail,
  ShieldCheck,
} from 'lucide-react';
import {
  formatFirebaseAuthError,
  registerCompanyEmail,
  sendCompanyPasswordReset,
  signInWithCompanyEmail,
  signInWithGooglePopup,
} from '../lib/firebase';
import { BalajiLogo } from './BalajiLogo';

interface AuthLoginViewProps {
  externalError?: string | null;
}

type EmailMode = 'signin' | 'setup' | 'reset';

export const AuthLoginView: React.FC<AuthLoginViewProps> = ({ externalError }) => {
  const [googleLoading, setGoogleLoading] = useState(false);
  const [emailLoading, setEmailLoading] = useState(false);

  const [mode, setMode] = useState<EmailMode>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const displayError = errorMsg || externalError || null;
  const busy = googleLoading || emailLoading;

  const handleGoogleLogin = async () => {
    setErrorMsg(null);
    setInfoMsg(null);
    setGoogleLoading(true);
    try {
      await signInWithGooglePopup();
    } catch (err) {
      setErrorMsg(formatFirebaseAuthError(err));
    } finally {
      setGoogleLoading(false);
    }
  };

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);

    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setErrorMsg('Please enter your work or Gmail address.');
      return;
    }

    setEmailLoading(true);
    try {
      if (mode === 'signin') {
        await signInWithCompanyEmail(trimmedEmail, password);
      } else if (mode === 'setup') {
        if (password.length < 6) {
          setErrorMsg('Password must be at least 6 characters long.');
          setEmailLoading(false);
          return;
        }
        if (password !== confirmPassword) {
          setErrorMsg('Passwords do not match.');
          setEmailLoading(false);
          return;
        }
        await registerCompanyEmail(trimmedEmail, password);
      } else {
        await sendCompanyPasswordReset(trimmedEmail);
        setInfoMsg(
          `Password reset link sent to ${trimmedEmail}. Check your inbox and spam folder.`
        );
        setMode('signin');
      }
    } catch (err) {
      setErrorMsg(formatFirebaseAuthError(err));
    } finally {
      setEmailLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#FDF6F8] p-6 text-[#2A1822]">
      <div className="w-full max-w-md rounded-2xl border border-[#F2D6E0] bg-white p-8 shadow-sm">
        <div className="border-b border-[#F5E1E8] pb-5">
          <BalajiLogo />
          <div className="mt-3 text-xs font-semibold uppercase tracking-wider text-[#9D174D]">
            Balaji HR Desktop Workspace
          </div>
          <h1 className="mt-1 text-xl font-bold text-[#4A192C]">
            Sign in to HR &amp; Attendance Portal
          </h1>
          <p className="mt-1 text-xs text-[#7D4B60]">
            Use your authorized Google account or Company Email to access Balaji HR &amp; Attendance.
          </p>
        </div>

        {infoMsg && (
          <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-800">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
            <span>{infoMsg}</span>
          </div>
        )}

        {displayError && (
          <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
            <span>{displayError}</span>
          </div>
        )}

        {/* Option 1: Google Sign-In */}
        <div className="mt-5">
          <button
            type="button"
            disabled={busy}
            onClick={handleGoogleLogin}
            className="flex w-full items-center justify-center gap-2.5 rounded-xl bg-[#9D174D] px-5 py-3 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-[#831843] disabled:cursor-not-allowed disabled:opacity-60"
          >
            <LogIn className="h-4 w-4" />
            <span>
              {googleLoading
                ? 'Opening Google Sign-In...'
                : 'Sign in with Google'}
            </span>
          </button>
        </div>

        {/* Divider */}
        <div className="my-5 flex items-center gap-3 text-[11px] font-medium text-[#8C5B70]">
          <div className="h-px flex-1 bg-[#F2D6E0]" />
          <span>or sign in with Company / Work Email</span>
          <div className="h-px flex-1 bg-[#F2D6E0]" />
        </div>

        {/* Option 2: Company Email + Password */}
        <div className="mb-4 grid grid-cols-2 rounded-lg border border-[#EBC8D6] bg-[#FDF6F8] p-1 text-xs font-medium">
          <button
            type="button"
            onClick={() => {
              setMode('signin');
              setErrorMsg(null);
              setInfoMsg(null);
            }}
            className={`rounded-md py-1.5 transition-colors ${
              mode === 'signin'
                ? 'bg-white font-semibold text-[#9D174D] shadow-xs'
                : 'text-[#6E3B51] hover:text-[#4A192C]'
            }`}
          >
            Email Sign In
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('setup');
              setErrorMsg(null);
              setInfoMsg(null);
            }}
            className={`rounded-md py-1.5 transition-colors ${
              mode === 'setup'
                ? 'bg-white font-semibold text-[#9D174D] shadow-xs'
                : 'text-[#6E3B51] hover:text-[#4A192C]'
            }`}
          >
            First-Time Set Password
          </button>
        </div>

        <form onSubmit={handleEmailSubmit} className="space-y-3">
          <div>
            <label className="block text-xs font-medium text-[#581632]">
              Company or Gmail Address
            </label>
            <div className="relative mt-1">
              <Mail className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#9D174D]" />
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="e.g. sourcing@balajisecurityservices.com"
                className="w-full rounded-lg border border-[#EBC8D6] py-2 pl-9 pr-3 text-sm text-[#2A1822] focus:border-[#9D174D] focus:outline-none"
              />
            </div>
          </div>

          {mode !== 'reset' && (
            <div>
              <div className="flex items-center justify-between">
                <label className="block text-xs font-medium text-[#581632]">
                  {mode === 'setup' ? 'Create Password (min 6 chars)' : 'Password'}
                </label>
                {mode === 'signin' && (
                  <button
                    type="button"
                    onClick={() => {
                      setMode('reset');
                      setErrorMsg(null);
                      setInfoMsg(null);
                    }}
                    className="text-[11px] font-medium text-[#9D174D] hover:underline"
                  >
                    Forgot password?
                  </button>
                )}
              </div>
              <div className="relative mt-1">
                <KeyRound className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#9D174D]" />
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full rounded-lg border border-[#EBC8D6] py-2 pl-9 pr-3 text-sm text-[#2A1822] focus:border-[#9D174D] focus:outline-none"
                />
              </div>
            </div>
          )}

          {mode === 'setup' && (
            <div>
              <label className="block text-xs font-medium text-[#581632]">
                Confirm Password
              </label>
              <div className="relative mt-1">
                <KeyRound className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#9D174D]" />
                <input
                  type="password"
                  required
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full rounded-lg border border-[#EBC8D6] py-2 pl-9 pr-3 text-sm text-[#2A1822] focus:border-[#9D174D] focus:outline-none"
                />
              </div>
            </div>
          )}

          <button
            type="submit"
            disabled={busy}
            className="flex w-full items-center justify-center gap-2 rounded-xl border border-[#9D174D] bg-[#FDF6F8] px-4 py-2.5 text-sm font-semibold text-[#9D174D] transition-colors hover:bg-[#FCE7F3] disabled:cursor-not-allowed disabled:opacity-60"
          >
            <span>
              {emailLoading
                ? 'Please wait...'
                : mode === 'signin'
                ? 'Sign in with Company Email'
                : mode === 'setup'
                ? 'Set Password & Verify Email'
                : 'Send Password Reset Link'}
            </span>
          </button>

          {mode === 'reset' && (
            <button
              type="button"
              onClick={() => {
                setMode('signin');
                setErrorMsg(null);
              }}
              className="w-full text-center text-xs font-medium text-[#6E3B51] hover:text-[#4A192C]"
            >
              Back to Email Sign In
            </button>
          )}
        </form>

        <div className="mt-5 space-y-2 rounded-xl border border-[#F5E1E8] bg-[#FDF6F8] p-3.5 text-xs text-[#6E3B51]">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 shrink-0 text-[#9D174D]" />
            <span>Private to approved Admin &amp; Company/Gmail HR users</span>
          </div>
          <div className="flex items-center gap-2">
            <Cloud className="h-4 w-4 shrink-0 text-[#9D174D]" />
            <span>Batch-synced Cloud Firestore + offline browser cache</span>
          </div>
          <div className="flex items-center gap-2">
            <Lock className="h-4 w-4 shrink-0 text-[#9D174D]" />
            <span>Excel biometric parsing stays 100% on-device</span>
          </div>
        </div>
      </div>
    </div>
  );
};
