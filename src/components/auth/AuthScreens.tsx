import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  MailCheck,
  Moon,
  RefreshCw,
  ShieldCheck,
  Sun,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import type { AuthViewMode } from '../../types';
import {
  getPasswordStrength,
  validateEmail,
  validatePassword,
} from '../../lib/authCapabilities';
import { StarryBackground } from '../StarryBackground';
import {
  CloudDoodle,
  LeafSprigDoodle,
  MoonStarsDoodle,
  StarDoodle,
  TBLogo,
  WashiTape,
  WavyUnderline,
} from '../Doodles';
import { PaperCutoutEnvelope, PaperCutoutNote, ScrapbookStamp } from './AuthDoodles';

interface AuthScreensProps {
  mode: AuthViewMode;
  theme: 'light' | 'dark';
  user: User | null;
  loading: boolean;
  error: string;
  notice: string;
  resetEmail: string;
  hasResetCode: boolean;
  pendingGoogleLink: boolean;
  pendingEmailHint: string;
  onToggleTheme: () => void;
  onNavigate: (mode: AuthViewMode) => void;
  onGoogleSignIn: () => Promise<void>;
  onEmailSignIn: (email: string, password: string) => Promise<boolean>;
  onEmailSignUp: (name: string, email: string, password: string) => Promise<boolean>;
  onResendVerification: () => Promise<boolean>;
  onCheckVerified: () => Promise<boolean>;
  onForgotPassword: (email: string) => Promise<boolean>;
  onConfirmReset: (newPassword: string) => Promise<boolean>;
  onSignOut: () => Promise<void>;
  onContinueAfterVerified: () => void;
}

function GoogleMark() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.5 12.3c0-.8-.1-1.6-.2-2.4H12v4.6h6.5a5.6 5.6 0 0 1-2.4 3.7v3h3.9c2.3-2.1 3.5-5.2 3.5-8.9z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.2 0 6-1.1 8-2.9l-3.9-3a7.2 7.2 0 0 1-10.7-3.8h-4v3.1A12 12 0 0 0 12 24z"
      />
      <path
        fill="#FBBC05"
        d="M5.4 14.3a7.2 7.2 0 0 1 0-4.6V6.6h-4a12 12 0 0 0 0 10.8l4-3.1z"
      />
      <path
        fill="#EA4335"
        d="M12 4.8c1.7 0 3.3.6 4.5 1.8l3.4-3.4A11.9 11.9 0 0 0 1.4 6.6l4 3.1A7.2 7.2 0 0 1 12 4.8z"
      />
    </svg>
  );
}

function PasswordStrengthBar({ password }: { password: string }) {
  const result = getPasswordStrength(password);
  if (!password) return null;

  const tone =
    result.score <= 1
      ? 'bg-red-400'
      : result.score === 2
        ? 'bg-amber-400'
        : result.score === 3
          ? 'bg-emerald-400'
          : 'bg-emerald-500';

  return (
    <div className="mt-2 space-y-1.5">
      <div className="grid grid-cols-4 gap-1.5">
        {[1, 2, 3, 4].map((step) => (
          <span
            key={step}
            className={`h-1.5 rounded-full transition-colors ${
              step <= result.score ? tone : 'bg-[var(--border-hairline)]'
            }`}
          />
        ))}
      </div>
      <div className="flex items-center justify-between text-[11px] text-[var(--text-muted)]">
        <span>{result.label}</span>
        <span>{result.checks.length ? '8+ chars ✓' : '8+ chars needed'}</span>
      </div>
    </div>
  );
}

const INPUT_CLASS =
  'mt-1.5 w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-paper-soft)] px-4 py-2.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-olive)] focus:outline-none transition-colors';

const PRIMARY_BTN_CLASS =
  'flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent-olive)] px-4 py-3 text-sm font-medium text-white dark:text-[#090909] transition-opacity hover:opacity-90 disabled:opacity-60';

export function AuthScreens(props: AuthScreensProps) {
  const {
    mode,
    theme,
    user,
    loading,
    error,
    notice,
    resetEmail,
    hasResetCode,
    pendingGoogleLink,
    pendingEmailHint,
    onToggleTheme,
    onNavigate,
    onGoogleSignIn,
    onEmailSignIn,
    onEmailSignUp,
    onResendVerification,
    onCheckVerified,
    onForgotPassword,
    onConfirmReset,
    onSignOut,
    onContinueAfterVerified,
  } = props;

  // Shared form states
  const [name, setName] = useState('');
  const [email, setEmail] = useState(pendingEmailHint || '');
  const [password, setPassword] = useState('');
  const [confirmPw, setConfirmPw] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [localError, setLocalError] = useState('');

  useEffect(() => {
    if (pendingEmailHint && !email) setEmail(pendingEmailHint);
  }, [pendingEmailHint, email]);

  useEffect(() => {
    setLocalError('');
  }, [mode]);

  const displayedError = localError || error;

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError('');
    const check = validateEmail(email);
    if (!check.valid) return setLocalError(check.error);
    if (!password) return setLocalError('Please enter your password.');
    await onEmailSignIn(email, password);
  };

  const handleSignupSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError('');
    if (!name.trim()) return setLocalError('Please tell us your name.');
    const emailCheck = validateEmail(email);
    if (!emailCheck.valid) return setLocalError(emailCheck.error);
    const pwCheck = validatePassword(password, true);
    if (!pwCheck.valid) return setLocalError(pwCheck.error);
    if (password !== confirmPw) return setLocalError('Passwords do not match.');
    await onEmailSignUp(name.trim(), email, password);
  };

  const handleForgotSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError('');
    const check = validateEmail(email);
    if (!check.valid) return setLocalError(check.error);
    await onForgotPassword(email);
  };

  const handleResetSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError('');
    const pwCheck = validatePassword(password, true);
    if (!pwCheck.valid) return setLocalError(pwCheck.error);
    if (password !== confirmPw) return setLocalError('New passwords do not match.');
    await onConfirmReset(password);
  };

  return (
    <div className="min-h-screen w-full text-[var(--text-primary)] relative overflow-hidden">
      <StarryBackground />

      {/* Hand-drawn starry ambient doodles matching the main app */}
      <MoonStarsDoodle className="pointer-events-none fixed top-20 right-12 h-14 w-14 text-[var(--accent-sage)]/55 hidden lg:block z-10" />
      <LeafSprigDoodle className="pointer-events-none fixed bottom-8 left-8 h-12 w-12 text-[var(--accent-sage)]/45 hidden lg:block z-10 animate-doodle-sway" />

      {/* Quick Light / Black theme toggle in corner */}
      <div className="fixed top-4 right-4 sm:top-6 sm:right-6 z-20">
        <button
          type="button"
          onClick={onToggleTheme}
          aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to black dark theme'}
          className="paper-card flex h-10 w-10 items-center justify-center rounded-xl text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors"
        >
          {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
        </button>
      </div>

      <div className="relative z-10 mx-auto flex min-h-screen max-w-5xl flex-col lg:flex-row lg:items-center lg:gap-14 px-5 py-8 sm:px-8 sm:py-12">
        {/* Left editorial column */}
        <div className="mb-8 lg:mb-0 lg:w-[44%] flex flex-col items-start">
          <div className="inline-flex items-center gap-3">
            <TBLogo className="h-10 w-10 text-[var(--text-primary)]" />
            <div>
              <p className="font-serif text-2xl italic font-medium tracking-tight text-[var(--text-primary)] leading-none">
                The Book
              </p>
              <p className="mt-1 font-mono text-[10px] uppercase tracking-[0.2em] text-[var(--accent-sage)]">
                Personal sanctuary
              </p>
            </div>
          </div>

          <h1 className="mt-7 font-serif text-4xl sm:text-[46px] font-medium leading-[1.12] tracking-tight text-[var(--text-primary)]">
            A little more organised,{' '}
            <span className="italic font-normal text-[var(--accent-sage)]">
              a little more you.
            </span>
          </h1>

          <div className="mt-4 flex items-center gap-3 text-[var(--accent-sage)]">
            <WavyUnderline className="w-28 h-3" />
            <CloudDoodle className="h-4 w-6 opacity-75" />
            <StarDoodle className="h-3.5 w-3.5 animate-doodle-float" />
          </div>

          <p className="mt-4 max-w-md text-sm sm:text-[15px] leading-relaxed text-[var(--text-secondary)]">
            Your calm daily planner, private diary, yearly mood pixels, and gentle AI companion—protected behind your own verified account.
          </p>

          <div className="mt-7 hidden lg:block w-full max-w-xs">
            <PaperCutoutNote />
            <div className="mt-4 flex items-center gap-3">
              <ScrapbookStamp label="Private & verified" />
              <PaperCutoutEnvelope className="h-12 w-16 -rotate-3" />
            </div>
          </div>
        </div>

        {/* Right authentication card */}
        <div className="w-full lg:w-[56%] max-w-md mx-auto lg:mx-0">
          <div className="paper-card relative rounded-3xl p-6 sm:p-9">
            <WashiTape variant="cream" rotate={-2} className="absolute -top-2 left-10" />
            <WashiTape variant="blush" rotate={2.5} className="absolute -top-2 right-10" />

            <AnimatePresence mode="wait">
              <motion.div
                key={mode}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.22 }}
              >
                {/* Feedback banners */}
                {displayedError && (
                  <div
                    role="alert"
                    className="mb-5 rounded-xl border border-[#c97a70]/50 bg-[#fdf0ee] px-4 py-3 text-xs leading-relaxed text-[#8f2d23] dark:border-[#e08b7e]/45 dark:bg-[#2a1514]/88 dark:text-[#f4b9b0]"
                  >
                    {displayedError}
                  </div>
                )}
                {notice && (
                  <div
                    role="status"
                    className="mb-5 rounded-xl border border-[var(--accent-sage)]/45 bg-[var(--accent-olive-soft)] px-4 py-3 text-xs leading-relaxed text-[var(--accent-sage)]"
                  >
                    {notice}
                  </div>
                )}
                {pendingGoogleLink && mode === 'login' && (
                  <div className="mb-5 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-paper-soft)] px-4 py-3 text-xs text-[var(--text-secondary)]">
                    Sign in with your existing password once and we will link Google to this same account automatically.
                  </div>
                )}

                {/* 1. LOGIN */}
                {mode === 'login' && (
                  <div>
                    <h2 className="font-serif text-3xl font-medium text-[var(--text-primary)]">
                      Welcome back
                    </h2>
                    <p className="mt-1.5 text-sm text-[var(--text-secondary)]">
                      Sign in to open your tasks, diary, and moods.
                    </p>

                    <button
                      type="button"
                      disabled={loading}
                      onClick={() => void onGoogleSignIn()}
                      className="mt-6 flex w-full items-center justify-center gap-2.5 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-paper-solid)] px-4 py-3 text-sm font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-paper-soft)] disabled:opacity-60"
                    >
                      {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <GoogleMark />}
                      <span>Continue with Google</span>
                    </button>

                    <div className="my-5 flex items-center gap-3">
                      <span className="h-px flex-1 bg-[var(--border-hairline)]" />
                      <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-[var(--text-muted)]">
                        or email
                      </span>
                      <span className="h-px flex-1 bg-[var(--border-hairline)]" />
                    </div>

                    <form onSubmit={handleLoginSubmit} className="space-y-4" noValidate>
                      <div>
                        <label htmlFor="login-email" className="block text-xs font-medium text-[var(--text-secondary)]">
                          Email address
                        </label>
                        <input
                          id="login-email"
                          type="email"
                          autoComplete="email"
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          placeholder="you@example.com"
                          className={INPUT_CLASS}
                        />
                      </div>

                      <div>
                        <div className="flex items-center justify-between">
                          <label htmlFor="login-password" className="block text-xs font-medium text-[var(--text-secondary)]">
                            Password
                          </label>
                          <button
                            type="button"
                            onClick={() => onNavigate('forgot')}
                            className="text-xs font-medium text-[var(--accent-sage)] hover:underline"
                          >
                            Forgot password?
                          </button>
                        </div>
                        <div className="relative mt-1.5">
                          <input
                            id="login-password"
                            type={showPw ? 'text' : 'password'}
                            autoComplete="current-password"
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            placeholder="Enter your password"
                            className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-paper-soft)] px-4 py-2.5 pr-10 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-olive)] focus:outline-none transition-colors"
                          />
                          <button
                            type="button"
                            aria-label={showPw ? 'Hide password' : 'Show password'}
                            onClick={() => setShowPw((s) => !s)}
                            className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                          >
                            {showPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                          </button>
                        </div>
                      </div>

                      <button type="submit" disabled={loading} className={PRIMARY_BTN_CLASS}>
                        {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                        <span>{pendingGoogleLink ? 'Sign in & link Google' : 'Sign in'}</span>
                      </button>
                    </form>

                    <div className="mt-6 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-hairline)] pt-5 text-xs text-[var(--text-secondary)]">
                      <button
                        type="button"
                        onClick={() => onNavigate('signup')}
                        className="font-medium text-[var(--accent-sage)] hover:underline"
                      >
                        Create an account
                      </button>
                      <button
                        type="button"
                        onClick={() => onNavigate('verify')}
                        className="text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:underline"
                      >
                        Verify email
                      </button>
                    </div>
                  </div>
                )}

                {/* 2. CREATE ACCOUNT */}
                {mode === 'signup' && (
                  <div>
                    <h2 className="font-serif text-3xl font-medium text-[var(--text-primary)]">
                      Create account
                    </h2>
                    <p className="mt-1.5 text-sm text-[var(--text-secondary)]">
                      Start your calm private journal and daily planner.
                    </p>

                    <button
                      type="button"
                      disabled={loading}
                      onClick={() => void onGoogleSignIn()}
                      className="mt-6 flex w-full items-center justify-center gap-2.5 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-paper-solid)] px-4 py-3 text-sm font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-paper-soft)] disabled:opacity-60"
                    >
                      {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <GoogleMark />}
                      <span>Continue with Google</span>
                    </button>

                    <div className="my-5 flex items-center gap-3">
                      <span className="h-px flex-1 bg-[var(--border-hairline)]" />
                      <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-[var(--text-muted)]">
                        or register with email
                      </span>
                      <span className="h-px flex-1 bg-[var(--border-hairline)]" />
                    </div>

                    <form onSubmit={handleSignupSubmit} className="space-y-3.5" noValidate>
                      <div>
                        <label htmlFor="signup-name" className="block text-xs font-medium text-[var(--text-secondary)]">
                          Full Name
                        </label>
                        <input
                          id="signup-name"
                          type="text"
                          autoComplete="name"
                          value={name}
                          onChange={(e) => setName(e.target.value)}
                          placeholder="What should we call you?"
                          className={INPUT_CLASS}
                        />
                      </div>

                      <div>
                        <label htmlFor="signup-email" className="block text-xs font-medium text-[var(--text-secondary)]">
                          Email Address
                        </label>
                        <input
                          id="signup-email"
                          type="email"
                          autoComplete="email"
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          placeholder="you@example.com"
                          className={INPUT_CLASS}
                        />
                      </div>

                      <div>
                        <label htmlFor="signup-password" className="block text-xs font-medium text-[var(--text-secondary)]">
                          Password
                        </label>
                        <div className="relative mt-1.5">
                          <input
                            id="signup-password"
                            type={showPw ? 'text' : 'password'}
                            autoComplete="new-password"
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            placeholder="At least 8 characters & a number"
                            className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-paper-soft)] px-4 py-2.5 pr-10 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-olive)] focus:outline-none transition-colors"
                          />
                          <button
                            type="button"
                            aria-label={showPw ? 'Hide password' : 'Show password'}
                            onClick={() => setShowPw((s) => !s)}
                            className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                          >
                            {showPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                          </button>
                        </div>
                        <PasswordStrengthBar password={password} />
                      </div>

                      <div>
                        <label htmlFor="signup-confirm" className="block text-xs font-medium text-[var(--text-secondary)]">
                          Confirm password
                        </label>
                        <input
                          id="signup-confirm"
                          type={showPw ? 'text' : 'password'}
                          autoComplete="new-password"
                          value={confirmPw}
                          onChange={(e) => setConfirmPw(e.target.value)}
                          placeholder="Repeat your password"
                          className={INPUT_CLASS}
                        />
                      </div>

                      <button type="submit" disabled={loading} className={`${PRIMARY_BTN_CLASS} mt-1`}>
                        {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                        <span>Create account</span>
                      </button>
                    </form>

                    <div className="mt-6 border-t border-[var(--border-hairline)] pt-5 text-center text-xs text-[var(--text-secondary)]">
                      Already have an account?{' '}
                      <button
                        type="button"
                        onClick={() => onNavigate('login')}
                        className="font-medium text-[var(--accent-sage)] hover:underline"
                      >
                        Sign in
                      </button>
                    </div>
                  </div>
                )}

                {/* 3. EMAIL VERIFICATION */}
                {mode === 'verify' && (
                  <div className="space-y-5">
                    <div className="flex items-start gap-3">
                      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[var(--accent-olive-soft)] text-[var(--accent-sage)]">
                        <MailCheck className="h-5 w-5" />
                      </span>
                      <div>
                        <h2 className="font-serif text-3xl font-medium text-[var(--text-primary)]">
                          Verify your email
                        </h2>
                        <p className="mt-1 text-sm text-[var(--text-secondary)]">
                          {user?.email
                            ? `We sent a verification link to ${user.email}. Open it to activate your account.`
                            : 'Sign in with your email and password to resend your Firebase verification link.'}
                        </p>
                      </div>
                    </div>

                    {user && (
                      <div className="rounded-2xl border border-[var(--accent-sage)]/35 bg-[var(--accent-olive-soft)] p-4 space-y-3">
                        <p className="text-xs font-medium text-[var(--text-primary)]">
                          Open the verification link in your inbox, then tap below.
                        </p>
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            disabled={loading}
                            onClick={() => void onCheckVerified()}
                            className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent-olive)] px-4 py-2 text-xs font-medium text-white dark:text-[#090909] hover:opacity-90 disabled:opacity-60"
                          >
                            {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CheckCircle2 className="h-3.5 w-3.5" />}
                            I&apos;ve verified my email
                          </button>
                          <button
                            type="button"
                            disabled={loading}
                            onClick={() => void onResendVerification()}
                            className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-paper-solid)] px-3.5 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-paper-soft)] disabled:opacity-60"
                          >
                            <RefreshCw className="h-3.5 w-3.5" />
                            Resend link
                          </button>
                        </div>
                      </div>
                    )}

                    <div className="flex items-center justify-between border-t border-[var(--border-hairline)] pt-4 text-xs">
                      <button
                        type="button"
                        onClick={() => (user ? void onSignOut() : onNavigate('login'))}
                        className="inline-flex items-center gap-1 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                      >
                        <ArrowLeft className="h-3.5 w-3.5" />
                        {user ? 'Sign out' : 'Back to login'}
                      </button>
                      <button
                        type="button"
                        onClick={() => onNavigate('forgot')}
                        className="text-[var(--accent-sage)] hover:underline"
                      >
                        Reset password
                      </button>
                    </div>
                  </div>
                )}

                {/* 4. FORGOT PASSWORD */}
                {mode === 'forgot' && (
                  <div>
                    <div className="flex items-start gap-3">
                      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[var(--accent-olive-soft)] text-[var(--accent-sage)]">
                        <KeyRound className="h-5 w-5" />
                      </span>
                      <div>
                        <h2 className="font-serif text-3xl font-medium text-[var(--text-primary)]">
                          Recover account
                        </h2>
                        <p className="mt-1 text-sm text-[var(--text-secondary)]">
                          Enter your email and we will send a secure password reset link.
                        </p>
                      </div>
                    </div>

                    <form onSubmit={handleForgotSubmit} className="mt-6 space-y-4" noValidate>
                      <div>
                        <label htmlFor="forgot-email" className="block text-xs font-medium text-[var(--text-secondary)]">
                          Account email
                        </label>
                        <input
                          id="forgot-email"
                          type="email"
                          autoComplete="email"
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          placeholder="you@example.com"
                          className={INPUT_CLASS}
                        />
                      </div>

                      <button type="submit" disabled={loading} className={PRIMARY_BTN_CLASS}>
                        {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                        <span>Send reset link</span>
                      </button>
                    </form>

                    <div className="mt-6 flex items-center justify-between border-t border-[var(--border-hairline)] pt-5 text-xs">
                      <button
                        type="button"
                        onClick={() => onNavigate('login')}
                        className="inline-flex items-center gap-1 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                      >
                        <ArrowLeft className="h-3.5 w-3.5" />
                        Back to login
                      </button>
                      <button
                        type="button"
                        onClick={() => onNavigate('reset')}
                        className="text-[var(--accent-sage)] hover:underline"
                      >
                        Have a reset link?
                      </button>
                    </div>
                  </div>
                )}

                {/* 5. PASSWORD RESET */}
                {mode === 'reset' && (
                  <div>
                    <div className="flex items-start gap-3">
                      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[var(--accent-olive-soft)] text-[var(--accent-sage)]">
                        <ShieldCheck className="h-5 w-5" />
                      </span>
                      <div>
                        <h2 className="font-serif text-3xl font-medium text-[var(--text-primary)]">
                          Set new password
                        </h2>
                        <p className="mt-1 text-sm text-[var(--text-secondary)]">
                          {resetEmail
                            ? `Choose a strong password for ${resetEmail}.`
                            : 'Open the password reset link sent to your email to verify your request.'}
                        </p>
                      </div>
                    </div>

                    {hasResetCode ? (
                      <form onSubmit={handleResetSubmit} className="mt-6 space-y-4" noValidate>
                        <div>
                          <label htmlFor="reset-password" className="block text-xs font-medium text-[var(--text-secondary)]">
                            New password
                          </label>
                          <input
                            id="reset-password"
                            type={showPw ? 'text' : 'password'}
                            autoComplete="new-password"
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            placeholder="At least 8 characters & a number"
                            className={INPUT_CLASS}
                          />
                          <PasswordStrengthBar password={password} />
                        </div>

                        <div>
                          <label htmlFor="reset-confirm" className="block text-xs font-medium text-[var(--text-secondary)]">
                            Confirm new password
                          </label>
                          <input
                            id="reset-confirm"
                            type={showPw ? 'text' : 'password'}
                            autoComplete="new-password"
                            value={confirmPw}
                            onChange={(e) => setConfirmPw(e.target.value)}
                            placeholder="Repeat your new password"
                            className={INPUT_CLASS}
                          />
                        </div>

                        <button type="submit" disabled={loading} className={PRIMARY_BTN_CLASS}>
                          {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                          <span>Update password</span>
                        </button>
                      </form>
                    ) : (
                      <div className="mt-6 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-paper-soft)]/70 p-4 space-y-3 text-xs leading-relaxed text-[var(--text-secondary)]">
                        <p>
                          For your security, password resets must be opened directly from the unique link in your recovery email.
                        </p>
                        <button
                          type="button"
                          onClick={() => onNavigate('forgot')}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent-olive)] px-4 py-2 text-xs font-medium text-white dark:text-[#090909] hover:opacity-90"
                        >
                          Request a reset email
                          <ArrowRight className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    )}

                    <div className="mt-6 border-t border-[var(--border-hairline)] pt-5 text-xs">
                      <button
                        type="button"
                        onClick={() => onNavigate('login')}
                        className="inline-flex items-center gap-1 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                      >
                        <ArrowLeft className="h-3.5 w-3.5" />
                        Back to login
                      </button>
                    </div>
                  </div>
                )}

                {/* 6. EMAIL VERIFICATION SUCCESS */}
                {mode === 'verified' && (
                  <div className="text-center py-4 space-y-5">
                    <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-[var(--accent-olive-soft)] text-[var(--accent-sage)]">
                      <CheckCircle2 className="h-8 w-8" />
                    </div>
                    <div>
                      <h2 className="font-serif text-3xl font-medium text-[var(--text-primary)]">
                        Email verified
                      </h2>
                      <p className="mt-2 text-sm text-[var(--text-secondary)]">
                        Your account is confirmed and your private sanctuary is ready to open.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={onContinueAfterVerified}
                      className="inline-flex items-center justify-center gap-2 rounded-xl bg-[var(--accent-olive)] px-6 py-3 text-sm font-medium text-white dark:text-[#090909] hover:opacity-90"
                    >
                      <span>Continue to setup</span>
                      <ArrowRight className="h-4 w-4" />
                    </button>
                  </div>
                )}
              </motion.div>
            </AnimatePresence>
          </div>
        </div>
      </div>
    </div>
  );
}
