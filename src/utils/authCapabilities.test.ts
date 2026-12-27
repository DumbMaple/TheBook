import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getPasswordStrength,
  mapFirebaseAuthError,
  normalizeEmail,
  validateEmail,
  validateOtpCode,
  validatePassword,
} from '../lib/authCapabilities';

test('email normalization and validation', () => {
  assert.equal(normalizeEmail('  Hello@Example.COM '), 'hello@example.com');
  assert.equal(validateEmail('sunshine@example.com').valid, true);
  assert.equal(validateEmail('').valid, false);
  assert.equal(validateEmail('not-an-email').valid, false);
  assert.equal(validateEmail('name@domain').valid, false);
});

test('password validation and strength scoring', () => {
  assert.equal(validatePassword('short1').valid, false);
  assert.equal(validatePassword('onlyletters').valid, false);
  assert.equal(validatePassword('CalmDay2026').valid, true);
  assert.equal(getPasswordStrength('').level, 'empty');
  assert.equal(getPasswordStrength('abc').level, 'weak');
  assert.equal(getPasswordStrength('CalmDay2026!').level, 'strong');
});

test('otp code validation requires exact 6 digits', () => {
  assert.equal(validateOtpCode('123456').valid, true);
  assert.equal(validateOtpCode('123 456').valid, true);
  assert.equal(validateOtpCode('12345').valid, false);
  assert.equal(validateOtpCode('12ab56').valid, false);
});

test('firebase auth errors map to friendly actionable copy', () => {
  assert.match(mapFirebaseAuthError({ code: 'auth/email-already-in-use' }), /already exists/i);
  assert.match(mapFirebaseAuthError({ code: 'auth/operation-not-allowed' }), /Firebase console/i);
  assert.match(mapFirebaseAuthError({ code: 'auth/expired-action-code' }), /expired/i);
  assert.match(mapFirebaseAuthError({ code: 'auth/account-exists-with-different-credential' }), /link Google/i);
});
