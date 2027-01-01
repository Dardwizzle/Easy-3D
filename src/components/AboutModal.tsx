import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Download,
  ExternalLink,
  Heart,
  RefreshCw,
  X,
  AlertCircle,
} from 'lucide-react';
import { PayPalMark } from './PayPalMark';

declare const __APP_VERSION__: string;

const REPO_OWNER = 'Dardwizzle';
const REPO_NAME = 'Easy-3D';
const RELEASES_URL = `https://github.com/${REPO_OWNER}/${REPO_NAME}/releases`;
const LATEST_API_URL = `https://api.github.com/repos/${REPO_OWNER}/${REPO_NAME}/releases/latest`;
export const PAYPAL_EMAIL = 'jdurchak@live.com';
export const PAYPAL_DONATE_URL =
  'https://www.paypal.com/donate/?business=jdurchak%40live.com&item_name=Support+Easy+3D+Studio&currency_code=USD';

interface AboutModalProps {
  open: boolean;
  onClose: () => void;
}

type UpdateState =
  | { status: 'idle' }
  | { status: 'checking' }
  | { status: 'up-to-date'; latestVersion: string; releaseUrl: string }
  | {
      status: 'update-available';
      latestVersion: string;
      releaseUrl: string;
      downloadUrl: string;
      publishedAt?: string;
    }
  | { status: 'error'; message: string };

function normalizeVersion(v: string): string {
  return v.trim().replace(/^v/i, '');
}

function compareSemver(a: string, b: string): number {
  const pa = normalizeVersion(a).split('.').map((n) => parseInt(n, 10) || 0);
  const pb = normalizeVersion(b).split('.').map((n) => parseInt(n, 10) || 0);
  const len = Math.max(pa.length, pb.length, 3);
  for (let i = 0; i < len; i++) {
    const diff = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

export const AboutModal: React.FC<AboutModalProps> = ({ open, onClose }) => {
  const currentVersion =
    typeof __APP_VERSION__ === 'string' && __APP_VERSION__.trim()
      ? __APP_VERSION__.trim()
      : '0.1.2';

  const [updateState, setUpdateState] = useState<UpdateState>({ status: 'idle' });

  const checkForUpdates = useCallback(async () => {
    setUpdateState({ status: 'checking' });
    try {
      const resp = await fetch(LATEST_API_URL, {
        headers: { Accept: 'application/vnd.github+json' },
        cache: 'no-store',
      });
      if (!resp.ok) {
        throw new Error(
          resp.status === 404
            ? 'No published releases found on GitHub yet.'
            : `GitHub returned HTTP ${resp.status}.`
        );
      }
      const data = (await resp.json()) as {
        tag_name?: string;
        html_url?: string;
        published_at?: string;
        assets?: Array<{ name?: string; browser_download_url?: string }>;
      };
      const latestVersion = normalizeVersion(data.tag_name || '');
      const releaseUrl = data.html_url || RELEASES_URL;
      if (!latestVersion) {
        throw new Error('Could not read latest release version from GitHub.');
      }

      if (compareSemver(latestVersion, currentVersion) > 0) {
        const exeAsset = data.assets?.find(
          (a) => typeof a.name === 'string' && a.name.toLowerCase().endsWith('.exe')
        );
        setUpdateState({
          status: 'update-available',
          latestVersion,
          releaseUrl,
          downloadUrl: exeAsset?.browser_download_url || releaseUrl,
          publishedAt: data.published_at,
        });
      } else {
        setUpdateState({
          status: 'up-to-date',
          latestVersion,
          releaseUrl,
        });
      }
    } catch (err) {
      setUpdateState({
        status: 'error',
        message:
          err instanceof Error
            ? err.message
            : 'Unable to reach GitHub to check for updates.',
      });
    }
  }, [currentVersion]);

  useEffect(() => {
    if (!open) return;
    void checkForUpdates();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose, checkForUpdates]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ backgroundColor: 'rgba(0,0,0,0.6)' }}
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="about-easy3d-title"
        className="w-full max-w-md rounded-xl border shadow-2xl overflow-hidden"
        style={{
          backgroundColor: 'var(--e3d-surface)',
          borderColor: 'var(--e3d-border)',
          color: 'var(--e3d-text)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          className="flex items-center justify-between px-4 py-3 border-b"
          style={{ borderColor: 'var(--e3d-border)' }}
        >
          <h2 id="about-easy3d-title" className="text-sm font-semibold">
            About Easy 3D Studio
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close About dialog"
            className="p-1 rounded hover:opacity-80 cursor-pointer"
            style={{ color: 'var(--e3d-text-muted)' }}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4">
          <div className="flex items-center gap-3.5">
            <img
              src="/app-icon.png"
              alt="Easy 3D Studio icon"
              className="w-12 h-12 rounded-lg shrink-0"
            />
            <div className="min-w-0">
              <div className="text-base font-bold leading-tight">Easy 3D Studio</div>
              <div
                className="text-xs font-mono mt-0.5"
                style={{ color: 'var(--e3d-accent)' }}
              >
                Version {currentVersion}
              </div>
              <div
                className="text-[11px] mt-0.5"
                style={{ color: 'var(--e3d-text-muted)' }}
              >
                Friendly 3D modeling for makers &amp; 3D printing
              </div>
            </div>
          </div>

          {/* Update check card */}
          <div
            className="rounded-lg border p-3.5 space-y-2.5"
            style={{
              backgroundColor: 'var(--e3d-surface-2)',
              borderColor: 'var(--e3d-border)',
            }}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold">Software Updates</span>
              <button
                type="button"
                onClick={() => void checkForUpdates()}
                disabled={updateState.status === 'checking'}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium rounded border transition-colors disabled:opacity-50 cursor-pointer"
                style={{
                  borderColor: 'var(--e3d-border)',
                  backgroundColor: 'var(--e3d-surface)',
                  color: 'var(--e3d-text)',
                }}
              >
                <RefreshCw
                  className={`w-3 h-3 ${updateState.status === 'checking' ? 'animate-spin' : ''}`}
                />
                {updateState.status === 'checking' ? 'Checking...' : 'Check for Updates'}
              </button>
            </div>

            {updateState.status === 'checking' && (
              <p className="text-xs" style={{ color: 'var(--e3d-text-muted)' }}>
                Checking GitHub ({REPO_OWNER}/{REPO_NAME}) for a newer release...
              </p>
            )}

            {updateState.status === 'up-to-date' && (
              <div className="flex items-start gap-2 text-xs text-emerald-400">
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                <div>
                  <div className="font-medium">You&apos;re up to date!</div>
                  <div
                    className="text-[11px] mt-0.5"
                    style={{ color: 'var(--e3d-text-muted)' }}
                  >
                    Installed: v{currentVersion} · Latest on GitHub: v{updateState.latestVersion}
                  </div>
                </div>
              </div>
            )}

            {updateState.status === 'update-available' && (
              <div className="space-y-2">
                <div className="text-xs">
                  <span className="font-semibold" style={{ color: 'var(--e3d-accent)' }}>
                    Version {updateState.latestVersion} is available!
                  </span>{' '}
                  <span style={{ color: 'var(--e3d-text-muted)' }}>
                    (You have v{currentVersion})
                  </span>
                </div>
                <div className="flex items-center gap-2 pt-0.5">
                  <a
                    href={updateState.downloadUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-opacity hover:opacity-90"
                    style={{
                      backgroundColor: 'var(--e3d-accent)',
                      color: 'var(--e3d-accent-fg)',
                    }}
                  >
                    <Download className="w-3.5 h-3.5" />
                    Download v{updateState.latestVersion}
                  </a>
                  <a
                    href={updateState.releaseUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs rounded-md border hover:opacity-80"
                    style={{
                      borderColor: 'var(--e3d-border)',
                      color: 'var(--e3d-text)',
                    }}
                  >
                    Release Notes
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              </div>
            )}

            {updateState.status === 'error' && (
              <div className="flex items-start gap-2 text-xs text-amber-400">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <div>{updateState.message}</div>
                  <a
                    href={RELEASES_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 underline text-[11px]"
                    style={{ color: 'var(--e3d-accent)' }}
                  >
                    Open GitHub Releases
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              </div>
            )}
          </div>

          {/* Support / Donate card */}
          <div
            className="rounded-lg border p-3.5 flex items-center justify-between gap-3"
            style={{
              backgroundColor: 'var(--e3d-surface-2)',
              borderColor: 'var(--e3d-border)',
            }}
          >
            <div className="min-w-0">
              <div className="text-xs font-semibold flex items-center gap-1.5">
                <Heart className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--e3d-accent)' }} />
                Enjoying Easy 3D Studio?
              </div>
              <div
                className="text-[11px] mt-0.5 truncate"
                style={{ color: 'var(--e3d-text-muted)' }}
              >
                PayPal: {PAYPAL_EMAIL}
              </div>
            </div>
            <a
              href={PAYPAL_DONATE_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md shrink-0 transition-opacity hover:opacity-90"
              style={{
                backgroundColor: 'var(--e3d-accent)',
                color: 'var(--e3d-accent-fg)',
              }}
            >
              <PayPalMark />
              Donate
              <ExternalLink className="w-3 h-3" />
            </a>
          </div>

          {/* Footer links */}
          <div
            className="flex items-center justify-between pt-1 text-[11px]"
            style={{ color: 'var(--e3d-text-muted)' }}
          >
            <span>Eutopian Trader, LLC</span>
            <a
              href={RELEASES_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 hover:underline"
              style={{ color: 'var(--e3d-accent)' }}
            >
              GitHub Repository
              <ExternalLink className="w-3 h-3" />
            </a>
          </div>
        </div>
      </div>
    </div>
  );
};
