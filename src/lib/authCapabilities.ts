export type PasswordStrengthLevel = 'empty' | 'weak' | 'fair' | 'good' | 'strong';

export interface PasswordStrengthResult {
  score: number; // 0..4
  level: PasswordStrengthLevel;
  label: string;
  checks: {
    length: boolean;
    uppercase: boolean;
    lowercase: boolean;
    number: boolean;
    symbol: boolean;
  };
}

export interface AuthValidationResult {
  valid: boolean;
  error: string;
}

export const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function validateEmail(email: string): AuthValidationResult {
  const clean = normalizeEmail(email);
  if (!clean) {
    return { valid: false, error: 'Please enter your email address.' };
  }
  if (clean.length > 254 || !EMAIL_REGEX.test(clean)) {
    return { valid: false, error: 'Please enter a valid email address.' };
  }
  return { valid: true, error: '' };
}

export function getPasswordStrength(password: string): PasswordStrengthResult {
  const checks = {
    length: password.length >= 8,
    uppercase: /[A-Z]/.test(password),
    lowercase: /[a-z]/.test(password),
    number: /\d/.test(password),
    symbol: /[^A-Za-z0-9]/.test(password),
  };

  if (!password) {
    return { score: 0, level: 'empty', label: 'Enter a password', checks };
  }

  let score = 0;
  if (checks.length) score += 1;
  if (checks.uppercase && checks.lowercase) score += 1;
  if (checks.number) score += 1;
  if (checks.symbol || password.length >= 12) score += 1;

  if (score <= 1) return { score, level: 'weak', label: 'Needs more strength', checks };
  if (score === 2) return { score, level: 'fair', label: 'Getting there', checks };
  if (score === 3) return { score, level: 'good', label: 'Strong enough', checks };
  return { score, level: 'strong', label: 'Very strong', checks };
}

export function validatePassword(password: string, requireStrong = true): AuthValidationResult {
  if (!password) {
    return { valid: false, error: 'Please enter a password.' };
  }
  if (requireStrong) {
    if (password.length < 8) {
      return { valid: false, error: 'Use at least 8 characters for your password.' };
    }
    if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) {
      return { valid: false, error: 'Include both letters and at least one number.' };
    }
  }
  if (password.length > 128) {
    return { valid: false, error: 'Password must be 128 characters or fewer.' };
  }
  return { valid: true, error: '' };
}

export function validateOtpCode(code: string): AuthValidationResult {
  const digits = code.replace(/\s+/g, '');
  if (!/^\d{6}$/.test(digits)) {
    return { valid: false, error: 'Enter the 6-digit verification code from your email.' };
  }
  return { valid: true, error: '' };
}

export function mapFirebaseAuthError(error: unknown): string {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code)
      : '';

  switch (code) {
    case 'auth/invalid-email':
      return 'That email address does not look right. Please check and try again.';
    case 'auth/user-disabled':
      return 'This account has been disabled. Contact support if you think this is a mistake.';
    case 'auth/user-not-found':
    case 'auth/wrong-password':
    case 'auth/invalid-credential':
      return 'Email or password did not match. Please double-check and try again.';
    case 'auth/email-already-in-use':
      return 'An account already exists with this email. Sign in instead or reset your password.';
    case 'auth/account-exists-with-different-credential':
      return 'An account already uses this email with another sign-in method. Sign in with your existing method to link Google.';
    case 'auth/weak-password':
      return 'Please choose a stronger password (at least 8 characters with letters and numbers).';
    case 'auth/too-many-requests':
      return 'Too many attempts right now. Please wait a minute and try again.';
    case 'auth/network-request-failed':
      return 'Network hiccup while contacting the sign-in service. Check your connection and retry.';
    case 'auth/popup-closed-by-user':
      return 'Google sign-in window was closed before finishing.';
    case 'auth/popup-blocked':
      return 'Your browser blocked the sign-in popup. Please allow popups for this site and try again.';
    case 'auth/operation-not-allowed':
      return 'Email/password sign-in is not enabled in the Firebase console yet. Enable it under Authentication → Sign-in method.';
    case 'auth/expired-action-code':
      return 'This verification or reset link has expired. Request a fresh one below.';
    case 'auth/invalid-action-code':
      return 'This link is invalid or has already been used. Request a fresh one below.';
    case 'auth/credential-already-in-use':
      return 'This sign-in method is already linked to another account.';
    case 'auth/provider-already-linked':
      return 'This sign-in method is already linked to your account.';
    case 'auth/requires-recent-login':
      return 'For your security, please sign out and sign back in before changing this setting.';
    default: {
      if (error instanceof Error && error.message) {
        return error.message.replace(/^Firebase:\s*/i, '').replace(/\s*\(auth\/[^)]+\)\.?/i, '');
      }
      return 'Unable to complete authentication right now. Please try again.';
    }
  }
}

/**
 * Extensible authentication capability registry.
 * Future WebAuthn / Passkey support can register a real adapter here without changing auth UI layout.
 */
export interface PasskeyAdapter {
  id: 'passkey';
  isSupported: () => boolean;
  register?: (email: string) => Promise<void>;
  authenticate?: () => Promise<void>;
}

export function isPasskeySupported(): boolean {
  if (typeof window === 'undefined') return false;
  return Boolean(
    window.PublicKeyCredential &&
      typeof window.PublicKeyCredential === 'function' &&
      window.isSecureContext,
  );
}

export const defaultPasskeyCapability: PasskeyAdapter = {
  id: 'passkey',
  isSupported: isPasskeySupported,
};
