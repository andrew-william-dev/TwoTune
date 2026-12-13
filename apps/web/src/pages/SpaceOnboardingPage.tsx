import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { Check, Copy, Disc3, KeyRound, LogOut, Share2, Users } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { useToast } from '@/components/ui/toast';
import { AUTH_QUERY_KEY, type AuthMeResponse, useLogout } from '@/hooks/useAuth';
import { apiFetch, ApiClientError } from '@/lib/api';

export function SpaceOnboardingPage({ auth }: { auth: AuthMeResponse }) {
  const { code: urlCode } = useParams<{ code?: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const logout = useLogout();
  const { pushToast } = useToast();

  const [spaceName, setSpaceName] = useState('');
  const [creationSecret, setCreationSecret] = useState('');
  const [inviteCodeInput, setInviteCodeInput] = useState(urlCode ?? '');
  const [generatedInvite, setGeneratedInvite] = useState<{
    code: string;
    inviteUrl: string;
  } | null>(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const handleCreateSpace = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await apiFetch<{
        invite: { code: string; inviteUrl: string };
      }>('/api/spaces', {
        method: 'POST',
        body: JSON.stringify({
          name: spaceName,
          ...(creationSecret ? { creationSecret } : {}),
        }),
      });
      setGeneratedInvite(res.invite);
      await queryClient.invalidateQueries({ queryKey: AUTH_QUERY_KEY });
      pushToast('Private space created! Send the invite to your brother.');
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to create space.');
    } finally {
      setBusy(false);
    }
  };

  const handleJoinSpace = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await apiFetch('/api/spaces/join', {
        method: 'POST',
        body: JSON.stringify({ code: inviteCodeInput }),
      });
      await queryClient.invalidateQueries({ queryKey: AUTH_QUERY_KEY });
      pushToast('Joined your private music space!');
      navigate('/', { replace: true });
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Could not join space.');
    } finally {
      setBusy(false);
    }
  };

  const handleRegenerateInvite = async () => {
    setError(null);
    setBusy(true);
    try {
      const res = await apiFetch<{ code: string; inviteUrl: string }>(
        '/api/spaces/current/invites',
        { method: 'POST' },
      );
      setGeneratedInvite(res);
      pushToast('Generated a fresh invite link.');
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Could not create invite.');
    } finally {
      setBusy(false);
    }
  };

  const handleCopy = async (value: string) => {
    await navigator.clipboard.writeText(value);
    setCopied(true);
    pushToast('Copied invite link!');
    setTimeout(() => setCopied(false), 2000);
  };

  const handleNativeShare = async (inviteUrl: string, code: string) => {
    if (navigator.share) {
      await navigator.share({
        title: 'Join my TwoTune clubhouse',
        text: `Join our private music sharing space on TwoTune (Code: ${code})`,
        url: inviteUrl,
      });
    } else {
      await handleCopy(inviteUrl);
    }
  };

  // User already created a space and is waiting for brother #2
  if (auth.space) {
    return (
      <div className="mx-auto flex min-h-screen max-w-xl flex-col justify-center px-4 py-10">
        <Card>
          <CardHeader>
            <div className="mb-2 flex items-center justify-between">
              <span className="inline-flex items-center gap-2 rounded-full border border-violet-500/30 bg-violet-500/15 px-3 py-1 text-xs font-medium text-violet-300">
                <Users className="h-3.5 w-3.5" />
                {auth.space.members.length} / 2 members joined
              </span>
              <Button variant="ghost" size="sm" onClick={() => navigate('/')}>
                Enter Space →
              </Button>
            </div>
            <CardTitle>{auth.space.name}</CardTitle>
            <CardDescription>
              Invite your brother so you can start trading tracks and unlocking stats together.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {generatedInvite ? (
              <div className="space-y-3 rounded-2xl border border-violet-500/30 bg-[#0F0F17] p-4">
                <div>
                  <span className="text-xs text-[#A1A1B5]">Invite Code</span>
                  <p className="mt-0.5 font-mono text-xl font-bold tracking-widest text-violet-300">
                    {generatedInvite.code}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => void handleCopy(generatedInvite.inviteUrl)}
                  >
                    {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                    Copy Invite Link
                  </Button>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() =>
                      void handleNativeShare(generatedInvite.inviteUrl, generatedInvite.code)
                    }
                  >
                    <Share2 className="h-3.5 w-3.5" />
                    Share
                  </Button>
                </div>
              </div>
            ) : (
              <Button
                type="button"
                onClick={handleRegenerateInvite}
                disabled={busy || auth.space.members.length >= 2}
              >
                <KeyRound className="h-4 w-4" />
                Generate Fresh Invite Link
              </Button>
            )}

            {error && (
              <p className="text-xs text-red-300" role="alert">
                {error}
              </p>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/8 pt-4">
              <Button type="button" variant="secondary" onClick={() => navigate('/')}>
                Go to Clubhouse Feed
              </Button>
              <Button
                type="button"
                variant="spotify"
                onClick={() => {
                  window.location.href = '/api/integrations/spotify/connect?redirectTo=/';
                }}
              >
                Connect Spotify Now
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="mx-auto flex min-h-screen max-w-3xl flex-col justify-center px-4 py-10">
      <div className="mb-8 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-violet-500 to-pink-500">
            <Disc3 className="h-5 w-5 text-white" />
          </span>
          <div>
            <h1 className="font-display text-2xl font-bold">Welcome, {auth.user.displayName}</h1>
            <p className="text-sm text-[#A1A1B5]">
              Create your private two-person space or join using an invite.
            </p>
          </div>
        </div>
        <Button variant="ghost" size="sm" onClick={() => logout.mutate()}>
          <LogOut className="h-4 w-4" />
          Sign out
        </Button>
      </div>

      {error && (
        <div
          role="alert"
          className="mb-5 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-200"
        >
          {error}
        </div>
      )}

      <div className="grid gap-5 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Create a Private Space</CardTitle>
            <CardDescription>
              Start a room for you and your brother and get an instant invite link.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleCreateSpace} className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[#D7D7E5]" htmlFor="spaceName">
                  Space Name
                </label>
                <Input
                  id="spaceName"
                  placeholder="e.g. Andrew & Bro's Vinyl Room"
                  value={spaceName}
                  onChange={(e) => setSpaceName(e.target.value)}
                  required
                  minLength={2}
                  maxLength={60}
                />
              </div>

              {auth.requiresCreationSecret && (
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-[#D7D7E5]" htmlFor="creationSecret">
                    Server Creation Key
                  </label>
                  <Input
                    id="creationSecret"
                    type="password"
                    placeholder="Ask the server owner for the key"
                    value={creationSecret}
                    onChange={(e) => setCreationSecret(e.target.value)}
                    required
                  />
                </div>
              )}

              <Button type="submit" className="w-full" disabled={busy}>
                Create Private Space
              </Button>
            </form>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Join with an Invite</CardTitle>
            <CardDescription>
              Paste the invite link or 12-character code your brother sent you.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleJoinSpace} className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[#D7D7E5]" htmlFor="inviteCode">
                  Invite Code or URL
                </label>
                <Input
                  id="inviteCode"
                  placeholder="e.g. TT7X9K2M4P8Q"
                  value={inviteCodeInput}
                  onChange={(e) => setInviteCodeInput(e.target.value)}
                  required
                />
              </div>

              <Button type="submit" variant="pink" className="w-full" disabled={busy}>
                Join Space
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
