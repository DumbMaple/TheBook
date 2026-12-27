import React, { useCallback, useEffect, useState } from 'react';
import { Check, Loader2, RefreshCw, X } from 'lucide-react';
import { getAuthHeaders } from '../lib/firebase';

export interface OwnerSpotifyRequestItem {
  uid: string;
  name: string;
  email: string;
  message?: string;
  status: 'pending' | 'approved' | 'rejected';
  reviewedBy?: string;
  reviewedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export function SpotifyOwnerRequestsPanel({
  onPendingCountChange,
}: {
  onPendingCountChange?: (count: number) => void;
}) {
  const [requests, setRequests] = useState<OwnerSpotifyRequestItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyUid, setBusyUid] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const loadRequests = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const headers = await getAuthHeaders();
      const resp = await fetch('/api/spotify/access-requests', { headers });
      const data = (await resp.json()) as {
        requests?: OwnerSpotifyRequestItem[];
        error?: string;
      };
      if (!resp.ok) throw new Error(data.error || 'Could not load access requests.');
      const list = Array.isArray(data.requests) ? data.requests : [];
      setRequests(list);
      onPendingCountChange?.(list.filter((r) => r.status === 'pending').length);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load requests.');
    } finally {
      setLoading(false);
    }
  }, [onPendingCountChange]);

  useEffect(() => {
    void loadRequests();
  }, [loadRequests]);

  const handleReview = async (targetUid: string, decision: 'approved' | 'rejected') => {
    setBusyUid(targetUid);
    setError('');
    setNotice('');
    try {
      const headers = await getAuthHeaders();
      const resp = await fetch(
        `/api/spotify/access-requests/${encodeURIComponent(targetUid)}/review`,
        {
          method: 'POST',
          headers,
          body: JSON.stringify({ decision }),
        },
      );
      const data = (await resp.json()) as {
        request?: OwnerSpotifyRequestItem;
        error?: string;
      };
      if (!resp.ok) throw new Error(data.error || 'Could not update request.');

      setRequests((prev) => {
        const next = prev.map((r) =>
          r.uid === targetUid ? data.request || { ...r, status: decision } : r,
        );
        onPendingCountChange?.(next.filter((r) => r.status === 'pending').length);
        return next;
      });

      setNotice(
        decision === 'approved'
          ? 'Marked approved. Remember to also add their Spotify email in your Spotify Developer Dashboard.'
          : 'Marked rejected.',
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update request.');
    } finally {
      setBusyUid(null);
    }
  };

  const pending = requests.filter((r) => r.status === 'pending');
  const processed = requests.filter((r) => r.status !== 'pending');

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-serif text-xl sm:text-2xl font-medium text-[var(--text-primary)]">
            Access Requests
          </h2>
          <p className="mt-0.5 text-xs text-[var(--text-muted)]">
            Owner-only review queue. Approving unlocks Spotify inside TheBook; adding users to Spotify Developer Dashboard remains manual.
          </p>
        </div>
        <button
          type="button"
          disabled={loading}
          onClick={() => void loadRequests()}
          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-paper-solid)] px-3.5 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-paper-soft)] disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {error && (
        <p role="alert" className="rounded-xl border border-[#c97a70]/50 bg-[#fdf0ee] px-4 py-3 text-xs text-[#8f2d23] dark:border-[#e08b7e]/45 dark:bg-[#2a1514]/88 dark:text-[#f4b9b0]">
          {error}
        </p>
      )}

      {notice && (
        <p className="rounded-xl border border-[var(--accent-sage)]/40 bg-[var(--accent-olive-soft)] px-4 py-2.5 text-xs text-[var(--accent-sage)]">
          {notice}
        </p>
      )}

      {loading ? (
        <div className="paper-card rounded-2xl p-8 flex items-center justify-center gap-2 text-sm text-[var(--text-muted)]">
          <Loader2 className="h-4 w-4 animate-spin" />
          Loading requests...
        </div>
      ) : (
        <>
          <section className="space-y-3">
            <h3 className="font-mono text-[11px] uppercase tracking-[0.14em] text-[var(--accent-sage)]">
              Pending ({pending.length})
            </h3>
            {pending.length === 0 ? (
              <p className="paper-card rounded-2xl p-6 text-sm text-[var(--text-muted)]">
                No pending Spotify access requests right now.
              </p>
            ) : (
              <div className="space-y-3">
                {pending.map((item) => {
                  const busy = busyUid === item.uid;
                  return (
                    <article key={item.uid} className="paper-card rounded-2xl p-5 space-y-3">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-[15px] font-medium text-[var(--text-primary)]">{item.name}</p>
                          <p className="font-mono text-[12px] text-[var(--text-muted)] break-all">{item.email}</p>
                        </div>
                        <span className="rounded-full bg-[var(--accent-olive-soft)] px-2.5 py-0.5 font-mono text-[11px] text-[var(--accent-sage)]">
                          Pending
                        </span>
                      </div>

                      {item.message && (
                        <p className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-paper-soft)] px-3.5 py-2.5 text-[13px] leading-relaxed text-[var(--text-secondary)] whitespace-pre-wrap">
                          {item.message}
                        </p>
                      )}

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                        <span className="font-mono text-[11px] text-[var(--text-muted)]">
                          {new Date(item.createdAt).toLocaleDateString('en-US', {
                            month: 'short',
                            day: 'numeric',
                            year: 'numeric',
                          })}
                        </span>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleReview(item.uid, 'approved')}
                            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[var(--accent-olive)] px-4 py-1.5 text-xs font-medium text-white dark:text-[#090909] disabled:opacity-50"
                          >
                            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
                            Approve
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleReview(item.uid, 'rejected')}
                            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[#c97a70]/45 px-3.5 py-1.5 text-xs font-medium text-[#8f2d23] hover:bg-[#c45c52]/10 dark:border-[#e08b7e]/40 dark:text-[#f4b9b0] disabled:opacity-50"
                          >
                            <X className="h-3.5 w-3.5" />
                            Reject
                          </button>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>

          {processed.length > 0 && (
            <section className="space-y-3">
              <h3 className="font-mono text-[11px] uppercase tracking-[0.14em] text-[var(--text-muted)]">
                Processed ({processed.length})
              </h3>
              <div className="space-y-2.5">
                {processed.map((item) => {
                  const busy = busyUid === item.uid;
                  return (
                    <article
                      key={item.uid}
                      className="paper-card rounded-2xl p-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-[14px] font-medium text-[var(--text-primary)]">{item.name}</p>
                          <span
                            className={`rounded-full px-2 py-0.5 font-mono text-[11px] capitalize ${
                              item.status === 'approved'
                                ? 'bg-[var(--accent-olive-soft)] text-[var(--accent-sage)]'
                                : 'bg-[#c45c52]/12 text-[#8f2d23] dark:text-[#f4b9b0]'
                            }`}
                          >
                            {item.status}
                          </span>
                        </div>
                        <p className="font-mono text-[12px] text-[var(--text-muted)] break-all">{item.email}</p>
                        {item.message && (
                          <p className="text-[12px] text-[var(--text-secondary)] truncate">{item.message}</p>
                        )}
                      </div>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          void handleReview(
                            item.uid,
                            item.status === 'approved' ? 'rejected' : 'approved',
                          )
                        }
                        className="min-h-[36px] shrink-0 rounded-xl border border-[var(--border-hairline)] px-3 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-paper-soft)] disabled:opacity-50"
                      >
                        {item.status === 'approved' ? 'Revoke' : 'Approve'}
                      </button>
                    </article>
                  );
                })}
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
}
