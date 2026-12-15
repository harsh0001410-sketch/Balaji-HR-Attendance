import React, { useState } from 'react';
import { User } from 'firebase/auth';
import {
  AlertCircle,
  CheckCircle2,
  LogOut,
  MailCheck,
  RefreshCw,
} from 'lucide-react';
import {
  formatFirebaseAuthError,
  reloadSignedInUser,
  resendVerificationEmail,
} from '../lib/firebase';
import { BalajiLogo } from './BalajiLogo';

interface VerifyEmailViewProps {
  user: User;
  onVerified: () => void;
  onSignOut: () => void;
}

export const VerifyEmailView: React.FC<VerifyEmailViewProps> = ({
  user,
  onVerified,
  onSignOut,
}) => {
  const [checking, setChecking] = useState(false);
  const [resending, setResending] = useState(false);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleCheckVerified = async () => {
    setErrorMsg(null);
    setInfoMsg(null);
    setChecking(true);
    try {
      const updated = await reloadSignedInUser();
      if (updated?.emailVerified) {
        onVerified();
      } else {
        setErrorMsg(
          'Email is not verified yet. Please click the verification link in your inbox (also check Spam/Junk folder), then click "I\'ve Verified — Continue".'
        );
      }
    } catch (err) {
      setErrorMsg(formatFirebaseAuthError(err));
    } finally {
      setChecking(false);
    }
  };

  const handleResend = async () => {
    setErrorMsg(null);
    setInfoMsg(null);
    setResending(true);
    try {
      await resendVerificationEmail(user);
      setInfoMsg(`Verification email re-sent to ${user.email}.`);
    } catch (err) {
      setErrorMsg(formatFirebaseAuthError(err));
    } finally {
      setResending(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#FDF6F8] p-6 text-[#2A1822]">
      <div className="w-full max-w-md rounded-2xl border border-[#F2D6E0] bg-white p-8 shadow-sm">
        <div className="border-b border-[#F5E1E8] pb-5">
          <BalajiLogo />
          <div className="mt-4 flex items-center gap-2 text-[#9D174D]">
            <MailCheck className="h-5 w-5 shrink-0" />
            <h1 className="text-lg font-bold text-[#4A192C]">
              Verify Your Company Email
            </h1>
          </div>
          <p className="mt-2 text-sm text-[#6E3B51]">
            We sent a verification link to{' '}
            <strong className="font-mono text-[#4A192C]">{user.email}</strong>.
            Open that link in your inbox to activate access.
          </p>
        </div>

        {infoMsg && (
          <div className="mt-4 flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-800">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
            <span>{infoMsg}</span>
          </div>
        )}

        {errorMsg && (
          <div className="mt-4 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
            <span>{errorMsg}</span>
          </div>
        )}

        <div className="mt-6 space-y-2.5">
          <button
            type="button"
            disabled={checking}
            onClick={handleCheckVerified}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#9D174D] px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-[#831843] disabled:opacity-60"
          >
            <RefreshCw className={`h-4 w-4 ${checking ? 'animate-spin' : ''}`} />
            <span>
              {checking ? 'Checking Verification...' : "I've Verified — Continue"}
            </span>
          </button>

          <button
            type="button"
            disabled={resending}
            onClick={handleResend}
            className="flex w-full items-center justify-center gap-2 rounded-xl border border-[#EBC8D6] bg-[#FDF6F8] px-4 py-2 text-xs font-medium text-[#581632] hover:bg-[#FCE7F3] disabled:opacity-60"
          >
            <span>
              {resending ? 'Sending Link...' : 'Resend Verification Email'}
            </span>
          </button>

          <button
            type="button"
            onClick={onSignOut}
            className="flex w-full items-center justify-center gap-2 rounded-xl border border-[#EBC8D6] bg-white px-4 py-2 text-xs font-medium text-[#581632] hover:bg-[#FDF2F6]"
          >
            <LogOut className="h-3.5 w-3.5 text-[#9D174D]" />
            <span>Sign Out / Switch Account</span>
          </button>
        </div>
      </div>
    </div>
  );
};
