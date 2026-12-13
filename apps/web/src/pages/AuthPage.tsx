import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { Disc3, Sparkles } from 'lucide-react';
import { AVATAR_COLORS, type AvatarColor } from '@twotune/shared';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { AUTH_QUERY_KEY } from '@/hooks/useAuth';
import { apiFetch, ApiClientError } from '@/lib/api';
import { cn, getAvatarClasses } from '@/lib/utils';

export function AuthPage({ mode }: { mode: 'login' | 'register' }) {
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();

  const searchParams = new URLSearchParams(location.search);
  const redirectTarget = searchParams.get('redirect') || '/';

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [avatarColor, setAvatarColor] = useState<AvatarColor>('purple');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      if (mode === 'register') {
        await apiFetch('/api/auth/register', {
          method: 'POST',
          body: JSON.stringify({
            email,
            password,
            displayName,
            avatarColor,
            timezone,
          }),
        });
      } else {
        await apiFetch('/api/auth/login', {
          method: 'POST',
          body: JSON.stringify({ email, password, timezone }),
        });
      }

      await queryClient.invalidateQueries({ queryKey: AUTH_QUERY_KEY });
      navigate(redirectTarget, { replace: true });
    } catch (err) {
      if (err instanceof ApiClientError) {
        setError(err.message);
      } else {
        setError('Could not connect to TwoTune server.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-[#0B0B10] px-4 py-10">
      <div className="pointer-events-none absolute -top-32 left-1/2 h-96 w-96 -translate-x-1/2 rounded-full bg-violet-600/15 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-32 right-1/4 h-80 w-80 rounded-full bg-pink-600/10 blur-3xl" />

      <div className="relative z-10 w-full max-w-md">
        <div className="mb-7 text-center">
          <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-violet-500 to-pink-500 shadow-xl shadow-violet-950/60">
            <Disc3 className="h-7 w-7 text-white" />
          </div>
          <h1 className="font-display text-3xl font-extrabold tracking-tight">TwoTune</h1>
          <p className="mt-1.5 text-sm text-[#A1A1B5]">
            A private music clubhouse built just for the two of you.
          </p>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>
              {mode === 'login' ? 'Welcome back' : 'Create your account'}
            </CardTitle>
            <CardDescription>
              {mode === 'login'
                ? 'Sign in to jump back into your shared music room.'
                : 'Set up your profile before creating or joining your space.'}
            </CardDescription>
          </CardHeader>

          <CardContent>
            <form onSubmit={handleSubmit} className="space-y-4">
              {mode === 'register' && (
                <>
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-[#D7D7E5]" htmlFor="displayName">
                      Your Name
                    </label>
                    <Input
                      id="displayName"
                      placeholder="e.g. Andrew"
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      required
                      maxLength={50}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <span className="block text-xs font-medium text-[#D7D7E5]">
                      Signature Color
                    </span>
                    <div className="flex flex-wrap gap-2">
                      {AVATAR_COLORS.map((c) => (
                        <button
                          key={c}
                          type="button"
                          onClick={() => setAvatarColor(c)}
                          className={cn(
                            'rounded-full border px-3 py-1 text-xs font-medium capitalize transition-all cursor-pointer',
                            getAvatarClasses(c),
                            avatarColor === c
                              ? 'ring-2 ring-white/70 scale-105'
                              : 'opacity-65 hover:opacity-100',
                          )}
                        >
                          {c}
                        </button>
                      ))}
                    </div>
                  </div>
                </>
              )}

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[#D7D7E5]" htmlFor="email">
                  Email
                </label>
                <Input
                  id="email"
                  type="email"
                  autoComplete="email"
                  placeholder="you@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[#D7D7E5]" htmlFor="password">
                  Password
                </label>
                <Input
                  id="password"
                  type="password"
                  autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                  placeholder={mode === 'register' ? 'At least 8 characters' : 'Your password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  minLength={mode === 'register' ? 8 : 1}
                />
              </div>

              {error && (
                <div
                  role="alert"
                  className="rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-200"
                >
                  {error}
                </div>
              )}

              <Button type="submit" className="w-full" size="lg" disabled={submitting}>
                <Sparkles className="h-4 w-4" />
                {submitting
                  ? 'Please wait...'
                  : mode === 'login'
                    ? 'Sign In'
                    : 'Create Account'}
              </Button>
            </form>

            <div className="mt-5 border-t border-white/8 pt-4 text-center text-xs text-[#A1A1B5]">
              {mode === 'login' ? (
                <>
                  First time here?{' '}
                  <Link
                    to={
                      redirectTarget !== '/'
                        ? `/register?redirect=${encodeURIComponent(redirectTarget)}`
                        : '/register'
                    }
                    className="font-semibold text-violet-400 hover:text-violet-300"
                  >
                    Create an account
                  </Link>
                </>
              ) : (
                <>
                  Already have an account?{' '}
                  <Link
                    to={
                      redirectTarget !== '/'
                        ? `/login?redirect=${encodeURIComponent(redirectTarget)}`
                        : '/login'
                    }
                    className="font-semibold text-violet-400 hover:text-violet-300"
                  >
                    Sign in
                  </Link>
                </>
              )}
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
