import React, { useState } from 'react';
import { Loader2, Send } from 'lucide-react';
import { getAuthHeaders } from '../lib/firebase';
import { SpotifyIcon } from './IntegrationIcons';

export interface SpotifyAccessStatusPayload {
  approved: boolean;
  isOwner: boolean;
  status: 'none' | 'pending' | 'approved' | 'rejected';
  request?: {
    uid: string;
    name: string;
    email: string;
    message?: string;
    status: 'pending' | 'approved' | 'rejected';
    createdAt: string;
  } | null;
}

export function SpotifyAccessGate({
  status,
  defaultName = '',
  defaultEmail = '',
  onSubmitted,
}: {
  status: SpotifyAccessStatusPayload;
  defaultName?: string;
  defaultEmail?: string;
  onSubmitted: (next: SpotifyAccessStatusPayload) => void;
}) {
  const [name, setName] = useState(defaultName);
  const [email, setEmail] = useState(defaultEmail);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;

    const cleanName = name.trim();
    const cleanEmail = email.trim();
    if (!cleanName || !cleanEmail) {
      setError('Please fill in both your name and email.');
      return;
    }

    setSubmitting(true);
    setError('');
    try {
      const headers = await getAuthHeaders();
      const resp = await fetch('/api/spotify/access-request', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          name: cleanName,
          email: cleanEmail,
        }),
      });
      const data = (await resp.json()) as {
        status?: 'pending' | 'approved' | 'rejected';
        request?: SpotifyAccessStatusPayload['request'];
        error?: string;
      };
      if (!resp.ok) {
        if (resp.status === 409 && data.status) {
          onSubmitted({
            approved: data.status === 'approved',
            isOwner: false,
            status: data.status,
            request: data.request || null,
          });
          return;
        }
        throw new Error(data.error || 'Could not send your request right now.');
      }

      onSubmitted({
        approved: data.status === 'approved',
        isOwner: false,
        status: data.status || 'pending',
        request: data.request || null,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong sending your request.');
    } finally {
      setSubmitting(false);
    }
  };

  if (status.status === 'pending') {
    return (
      <section className="mx-auto max-w-lg py-6 sm:py-10">
        <div className="paper-card rounded-3xl p-7 sm:p-10 text-center space-y-5">
          <div className="relative mx-auto flex h-16 w-16 items-center justify-center">
            <span
              className="absolute inset-0 rounded-full border-2 border-[var(--accent-sage)]/30 border-t-[var(--accent-sage)] animate-spin"
              style={{ animationDuration: '3.2s' }}
              aria-hidden="true"
            />
            <SpotifyIcon monochrome className="h-9 w-9" />
          </div>

          <div className="space-y-2.5">
            <h2 className="font-serif text-2xl sm:text-3xl font-medium text-[var(--text-primary)]">
              Your request is in.
            </h2>
            <p className="text-[14px] sm:text-[15px] leading-relaxed text-[var(--text-secondary)]">
              Your request has been received. The owner will review it and unlock Spotify access if a slot is available.
            </p>
          </div>

          {status.request && (
            <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-paper-soft)] px-4 py-3 text-left text-xs text-[var(--text-muted)]">
              <span className="font-medium text-[var(--text-secondary)]">Submitted as:</span>{' '}
              {status.request.name} ({status.request.email})
            </div>
          )}
        </div>
      </section>
    );
  }

  if (status.status === 'rejected') {
    return (
      <section className="mx-auto max-w-lg py-6 sm:py-10">
        <div className="paper-card rounded-3xl p-7 sm:p-10 text-center space-y-4">
          <SpotifyIcon monochrome className="mx-auto h-10 w-10 opacity-75" />
          <h2 className="font-serif text-2xl font-medium text-[var(--text-primary)]">
            Request not approved right now
          </h2>
          <p className="text-[14px] leading-relaxed text-[var(--text-secondary)]">
            Spotify Development Mode has a limited number of slots, so your account couldn&apos;t be added right now. Feel free to reach out anytime via <strong>Contact Us</strong> in Settings.
          </p>
        </div>
      </section>
    );
  }

  return (
    <section className="mx-auto max-w-lg py-4 sm:py-8">
      <div className="paper-card rounded-3xl p-6 sm:p-9 space-y-6">
        <div className="space-y-2.5 text-center sm:text-left">
          <div className="inline-flex items-center gap-2.5 justify-center sm:justify-start">
            <SpotifyIcon monochrome className="h-8 w-8 shrink-0" />
            <span className="font-mono text-[11px] uppercase tracking-[0.16em] text-[var(--accent-sage)]">
              Access required
            </span>
          </div>
          <h2 className="font-serif text-2xl sm:text-3xl font-medium text-[var(--text-primary)] leading-tight">
            Request Spotify Access
          </h2>
          <p className="text-[14px] sm:text-[15px] leading-relaxed text-[var(--text-secondary)]">
            Want to experience Spotify with TheBook? Send a request to the owner.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <label
              htmlFor="spotify-req-name"
              className="block font-mono text-[11px] uppercase tracking-[0.1em] text-[var(--text-muted)]"
            >
              Name
            </label>
            <input
              id="spotify-req-name"
              type="text"
              required
              maxLength={80}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Your name"
              className="min-h-[46px] w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-paper-soft)] px-4 py-2.5 text-[16px] sm:text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-sage)] focus:outline-none"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="spotify-req-email"
              className="block font-mono text-[11px] uppercase tracking-[0.1em] text-[var(--text-muted)]"
            >
              Email
            </label>
            <input
              id="spotify-req-email"
              type="email"
              required
              maxLength={160}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Your Spotify account email"
              className="min-h-[46px] w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-paper-soft)] px-4 py-2.5 text-[16px] sm:text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-sage)] focus:outline-none"
            />
          </div>

          {error && (
            <p
              role="alert"
              className="rounded-xl border border-[#c97a70]/50 bg-[#fdf0ee] px-4 py-2.5 text-xs text-[#8f2d23] dark:border-[#e08b7e]/45 dark:bg-[#2a1514]/88 dark:text-[#f4b9b0]"
            >
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="inline-flex min-h-[46px] w-full sm:w-auto items-center justify-center gap-2 rounded-xl bg-[var(--accent-olive)] px-6 py-2.5 text-sm font-medium text-white dark:text-[#090909] transition-transform hover:-translate-y-0.5 disabled:opacity-55"
          >
            {submitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Sending...
              </>
            ) : (
              <>
                <Send className="h-4 w-4" />
                Send
              </>
            )}
          </button>
        </form>
      </div>
    </section>
  );
}
