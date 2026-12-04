import { Eye, EyeOff, LogIn, Moon, Sun } from 'lucide-react';
import { useState } from 'react';
import type { ThemeMode } from '../lib/theme';

type LoginScreenProps = {
  onLogin: (username: string, password: string) => Promise<void>;
  loading?: boolean;
  error?: string | null;
  theme?: ThemeMode;
  onToggleTheme?: () => void;
};

export function LoginScreen({ onLogin, loading = false, error, theme = 'dark', onToggleTheme }: LoginScreenProps) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    const normalized = username.trim().toLowerCase().replace(/\s+/g, '');
    if (!normalized || !password) {
      setLocalError('Enter your username and password.');
      return;
    }
    setLocalError(null);
    setSubmitting(true);
    try {
      await onLogin(normalized, password);
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Login failed');
    } finally {
      setSubmitting(false);
    }
  };

  const displayError = localError ?? error;

  return (
    <div className="relative grid min-h-screen place-items-center bg-canvas p-6 text-ink">
      {/* {onToggleTheme && (
        <button
          type="button"
          onClick={onToggleTheme}
          aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
          className="absolute right-6 top-6 flex items-center gap-2 rounded-xl border border-lineStrong bg-surface px-3 py-2 text-xs font-semibold text-ink shadow-card transition hover:border-brand"
        >
          {theme === 'dark' ? <Sun size={16} className="text-amber-400" /> : <Moon size={16} className="text-emerald-600" />}
          {theme === 'dark' ? 'Light mode' : 'Dark mode'}
        </button>
      )} */}
      <div className="w-full max-w-md rounded-2xl border border-line bg-surface p-8 shadow-xl">
        <div className="mb-8 text-center">
          <div className="mx-auto mb-3 grid size-12 place-items-center rounded-2xl bg-brand text-xl font-bold text-white shadow-card">
            S
          </div>
          <h1 className="text-3xl font-bold tracking-tight text-ink">SplitNest</h1>
          <p className="mt-2 text-sm text-inkMuted">Sign in to manage shared expenses</p>
        </div>

        <form className="space-y-5" onSubmit={handleSubmit}>
          <div>
            <label className="mb-2 block text-xs font-semibold uppercase tracking-wide text-inkMuted">
              Username
            </label>
            <input
              type="text"
              className="my-input w-full"
              placeholder="e.g. hariprasath or sivasakthi"
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              autoComplete="username"
              autoCapitalize="off"
              spellCheck={false}
            />
            <p className="mt-2 text-xs text-inkSubtle">
              Use your name without spaces, all lowercase (Hari Prasath → hariprasath).
            </p>
          </div>

          <div>
            <label className="mb-2 block text-xs font-semibold uppercase tracking-wide text-inkMuted">
              Password
            </label>
            <div className="relative">
              <input
                type={showPassword ? 'text' : 'password'}
                className="my-input w-full pr-11"
                placeholder="Enter your password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                autoComplete="current-password"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-inkMuted transition hover:text-ink"
              >
                {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
          </div>

          {displayError && (
            <p className="rounded-xl border border-negative/40 bg-negative/10 px-4 py-3 text-sm text-negative">
              {displayError}
            </p>
          )}

          <button
            type="submit"
            className="my-btn-primary flex w-full items-center justify-center gap-2 py-3.5 text-base"
            disabled={loading || submitting || !username.trim() || !password}
          >
            <LogIn size={20} />
            {submitting ? 'Signing in...' : 'Sign in'}
          </button>
        </form>

        <p className="mt-6 text-center text-xs text-inkSubtle">
          Your session stays active for 30 days. You will be asked to sign in again when it expires.
        </p>
      </div>
    </div>
  );
}
