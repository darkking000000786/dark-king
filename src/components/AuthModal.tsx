import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  RecaptchaVerifier,
  signInWithPhoneNumber,
  signInWithPopup,
  type ConfirmationResult,
} from 'firebase/auth';
import { ArrowLeft, CheckCircle2, Mail, Phone, ShieldCheck, X } from 'lucide-react';
import { SITE_DOMAIN } from '../data/siteConfig';
import { auth, googleProvider } from '../lib/firebase';

interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (method: 'gmail' | 'phone') => void;
}

const COUNTRY_CODES = [
  { label: 'US / CA (+1)', code: '+1' },
  { label: 'UK (+44)', code: '+44' },
  { label: 'IN (+91)', code: '+91' },
  { label: 'AU (+61)', code: '+61' },
  { label: 'DE (+49)', code: '+49' },
  { label: 'FR (+33)', code: '+33' },
  { label: 'JP (+81)', code: '+81' },
  { label: 'SG (+65)', code: '+65' },
];

function mapFirebaseAuthError(error: unknown): string {
  const err = error as { code?: string; message?: string };
  const code = err?.code || '';

  switch (code) {
    case 'auth/operation-not-allowed':
    case 'auth/billing-not-enabled':
      return 'Phone OTP sign-in is not yet enabled in Firebase Console for this project. Enable Authentication → Sign-in method → Phone, or sign in with Gmail.';
    case 'auth/unauthorized-domain':
      return `Add ${SITE_DOMAIN} (and this preview host) under Firebase Console → Authentication → Settings → Authorized domains.`;
    case 'auth/invalid-phone-number':
      return 'Please enter a valid phone number including area code.';
    case 'auth/invalid-verification-code':
      return 'That 6-digit code does not match. Check the SMS and try again.';
    case 'auth/code-expired':
      return 'This verification code has expired. Request a new code.';
    case 'auth/too-many-requests':
      return 'Too many verification attempts. Please wait a moment or use Gmail sign-in.';
    case 'auth/captcha-check-failed':
      return 'Verification check could not be completed. Please try again.';
    case 'auth/popup-closed-by-user':
      return 'Google sign-in popup was closed before completion.';
    default:
      return err?.message || 'Authentication failed. Please try again.';
  }
}

export function AuthModal({ isOpen, onClose, onSuccess }: AuthModalProps) {
  const [method, setMethod] = useState<'gmail' | 'phone'>('gmail');
  const [dialCode, setDialCode] = useState('+1');
  const [localPhone, setLocalPhone] = useState('');
  const [fullPhoneE164, setFullPhoneE164] = useState('');
  const [phoneStep, setPhoneStep] = useState<'enter-phone' | 'verify-otp'>('enter-phone');
  const [otpCode, setOtpCode] = useState('');
  const [resendSeconds, setResendSeconds] = useState(0);
  const [isBusy, setIsBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const recaptchaSlotRef = useRef<HTMLDivElement | null>(null);
  const recaptchaVerifierRef = useRef<RecaptchaVerifier | null>(null);
  const confirmationRef = useRef<ConfirmationResult | null>(null);

  const clearRecaptcha = () => {
    if (recaptchaVerifierRef.current) {
      try {
        recaptchaVerifierRef.current.clear();
      } catch {
        // ignore cleanup error
      }
      recaptchaVerifierRef.current = null;
    }
    if (recaptchaSlotRef.current) {
      recaptchaSlotRef.current.innerHTML = '';
    }
  };

  useEffect(() => {
    if (!isOpen) {
      clearRecaptcha();
      setErrorMsg(null);
      setIsBusy(false);
      setPhoneStep('enter-phone');
      setOtpCode('');
      confirmationRef.current = null;
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  useEffect(() => {
    if (resendSeconds <= 0) return;
    const t = window.setTimeout(() => setResendSeconds((s) => s - 1), 1000);
    return () => window.clearTimeout(t);
  }, [resendSeconds]);

  if (!isOpen) return null;

  const handleGmailSignIn = async () => {
    setErrorMsg(null);
    setIsBusy(true);
    try {
      await signInWithPopup(auth, googleProvider);
      onSuccess('gmail');
      onClose();
    } catch (error) {
      setErrorMsg(mapFirebaseAuthError(error));
    } finally {
      setIsBusy(false);
    }
  };

  const sendOtpCode = async (targetE164: string) => {
    setErrorMsg(null);
    setIsBusy(true);
    try {
      clearRecaptcha();
      const hostEl = recaptchaSlotRef.current;
      if (!hostEl) {
        throw new Error('Verification container unavailable.');
      }
      const mountNode = document.createElement('div');
      hostEl.appendChild(mountNode);

      const verifier = new RecaptchaVerifier(auth, mountNode, {
        size: 'invisible',
      });
      recaptchaVerifierRef.current = verifier;

      const result = await signInWithPhoneNumber(auth, targetE164, verifier);
      confirmationRef.current = result;
      setFullPhoneE164(targetE164);
      setPhoneStep('verify-otp');
      setOtpCode('');
      setResendSeconds(30);
    } catch (error) {
      clearRecaptcha();
      setErrorMsg(mapFirebaseAuthError(error));
    } finally {
      setIsBusy(false);
    }
  };

  const handleSendOtpSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = localPhone.trim();
    const normalized = trimmed.startsWith('+')
      ? `+${trimmed.replace(/\D/g, '')}`
      : `${dialCode}${trimmed.replace(/\D/g, '')}`;

    if (!/^\+[1-9]\d{6,14}$/.test(normalized)) {
      setErrorMsg('Enter a valid mobile number (7 to 15 digits with country code).');
      return;
    }

    await sendOtpCode(normalized);
  };

  const handleVerifyOtpSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const cleanCode = otpCode.replace(/\D/g, '');
    if (cleanCode.length !== 6) {
      setErrorMsg('Enter the 6-digit verification code sent to your phone.');
      return;
    }
    if (!confirmationRef.current) {
      setErrorMsg('Verification session expired. Please request a new code.');
      setPhoneStep('enter-phone');
      return;
    }

    setIsBusy(true);
    try {
      await confirmationRef.current.confirm(cleanCode);
      onSuccess('phone');
      onClose();
    } catch (error) {
      setErrorMsg(mapFirebaseAuthError(error));
    } finally {
      setIsBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
      onClick={onClose}
    >
      <div
        className="bg-white border border-black/10 rounded-2xl max-w-md w-full overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-4 border-b border-black/[0.08] flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold text-[#1E40AF]">Solvik Account</p>
            <h2 id="auth-modal-title" className="font-display text-xl font-bold text-[#141413]">
              Sign in with Gmail or Phone
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close sign-in dialog"
            className="w-10 h-10 rounded-lg flex items-center justify-center text-[#57534E] hover:text-[#141413] hover:bg-[#F2F0EC]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          {/* Segmented Method Switch */}
          <div
            role="tablist"
            aria-label="Sign-in method"
            className="grid grid-cols-2 gap-1 p-1 bg-[#F2F0EC] rounded-lg"
          >
            <button
              type="button"
              role="tab"
              aria-selected={method === 'gmail'}
              onClick={() => {
                setMethod('gmail');
                setErrorMsg(null);
              }}
              className={`py-2 px-3 text-xs font-semibold rounded-md flex items-center justify-center gap-2 transition-colors whitespace-nowrap ${
                method === 'gmail'
                  ? 'bg-white text-[#141413] shadow-sm'
                  : 'text-[#57534E] hover:text-[#141413]'
              }`}
            >
              <Mail className="w-3.5 h-3.5" />
              Gmail Account
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={method === 'phone'}
              onClick={() => {
                setMethod('phone');
                setErrorMsg(null);
              }}
              className={`py-2 px-3 text-xs font-semibold rounded-md flex items-center justify-center gap-2 transition-colors whitespace-nowrap ${
                method === 'phone'
                  ? 'bg-white text-[#141413] shadow-sm'
                  : 'text-[#57534E] hover:text-[#141413]'
              }`}
            >
              <Phone className="w-3.5 h-3.5" />
              Phone OTP
            </button>
          </div>

          {method === 'gmail' ? (
            <div className="space-y-4">
              <p className="text-sm text-[#57534E] leading-relaxed">
                Continue with your Gmail or Google account to sync your cart, personalized recommendations, and live shipment updates across devices.
              </p>

              <button
                type="button"
                onClick={handleGmailSignIn}
                disabled={isBusy}
                className="w-full py-3 px-4 text-sm font-semibold text-white bg-[#141413] hover:bg-[#1E40AF] disabled:opacity-50 rounded-lg transition-colors flex items-center justify-center gap-2"
              >
                <Mail className="w-4 h-4" />
                {isBusy ? 'Connecting to Google...' : 'Continue with Gmail / Google'}
              </button>
            </div>
          ) : phoneStep === 'enter-phone' ? (
            <form onSubmit={handleSendOtpSubmit} className="space-y-4">
              <p className="text-sm text-[#57534E] leading-relaxed">
                Enter your mobile number to receive a one-time 6-digit SMS verification code.
              </p>

              <div className="space-y-2">
                <label htmlFor="otp-phone-input" className="block text-xs font-semibold text-[#141413]">
                  Mobile Number
                </label>
                <div className="flex gap-2">
                  <select
                    aria-label="Country dialing code"
                    value={dialCode}
                    onChange={(e) => setDialCode(e.target.value)}
                    className="bg-[#FAF9F7] border border-black/15 rounded-lg px-2.5 py-2.5 text-xs font-medium text-[#141413] focus:outline-none focus:ring-2 focus:ring-[#1E40AF] shrink-0"
                  >
                    {COUNTRY_CODES.map((c) => (
                      <option key={c.code} value={c.code}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                  <input
                    id="otp-phone-input"
                    type="tel"
                    inputMode="tel"
                    autoComplete="tel"
                    required
                    value={localPhone}
                    onChange={(e) => setLocalPhone(e.target.value)}
                    placeholder="415 555 0194"
                    className="flex-1 min-w-0 px-3 py-2.5 text-sm font-mono tabular-nums border border-black/15 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1E40AF]"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={isBusy}
                className="w-full py-3 px-4 text-sm font-semibold text-white bg-[#141413] hover:bg-[#1E40AF] disabled:opacity-50 rounded-lg transition-colors"
              >
                {isBusy ? 'Sending Verification Code...' : 'Send 6-Digit OTP'}
              </button>
            </form>
          ) : (
            <form onSubmit={handleVerifyOtpSubmit} className="space-y-4">
              <div className="flex items-center justify-between text-xs">
                <span className="text-[#57534E]">
                  Code sent to <strong className="text-[#141413] font-mono tabular-nums">{fullPhoneE164}</strong>
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setPhoneStep('enter-phone');
                    setErrorMsg(null);
                    clearRecaptcha();
                  }}
                  className="inline-flex items-center gap-1 font-medium text-[#1E40AF] hover:underline whitespace-nowrap"
                >
                  <ArrowLeft className="w-3 h-3" />
                  Change
                </button>
              </div>

              <div className="space-y-2">
                <label htmlFor="otp-code-input" className="block text-xs font-semibold text-[#141413]">
                  6-Digit Verification Code
                </label>
                <input
                  id="otp-code-input"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  required
                  value={otpCode}
                  onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="000000"
                  className="w-full px-4 py-3 text-center text-lg font-mono tracking-[0.35em] tabular-nums border border-black/15 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1E40AF]"
                />
              </div>

              <div className="flex items-center justify-between gap-3">
                <button
                  type="button"
                  disabled={resendSeconds > 0 || isBusy}
                  onClick={() => void sendOtpCode(fullPhoneE164)}
                  className="text-xs font-medium text-[#57534E] hover:text-[#141413] disabled:opacity-50 tabular-nums"
                >
                  {resendSeconds > 0 ? `Resend code in ${resendSeconds}s` : 'Resend OTP code'}
                </button>
              </div>

              <button
                type="submit"
                disabled={isBusy || otpCode.length < 6}
                className="w-full py-3 px-4 text-sm font-semibold text-white bg-[#141413] hover:bg-[#1E40AF] disabled:opacity-50 rounded-lg transition-colors flex items-center justify-center gap-2"
              >
                <CheckCircle2 className="w-4 h-4" />
                {isBusy ? 'Verifying OTP...' : 'Verify & Sign In'}
              </button>
            </form>
          )}

          {/* Invisible reCAPTCHA mount point */}
          <div ref={recaptchaSlotRef} className="min-h-0" />

          {errorMsg && (
            <div
              role="alert"
              className="p-3 rounded-lg bg-[#DC2626]/10 border border-[#DC2626]/20 text-xs text-[#991B1B] leading-relaxed"
            >
              {errorMsg}
            </div>
          )}

          <div className="pt-2 border-t border-black/[0.06] flex items-center gap-2 text-[11px] text-[#57534E]">
            <ShieldCheck className="w-4 h-4 text-[#0F766E] shrink-0" />
            <span>Verified via Firebase Authentication · Encrypted order &amp; profile sync</span>
          </div>
        </div>
      </div>
    </div>
  );
}
