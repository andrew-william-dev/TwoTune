import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Bell,
  Check,
  Copy,
  Download,
  ExternalLink,
  LogOut,
  Music2,
  RefreshCw,
  Unlink,
  Users,
} from 'lucide-react';
import { AVATAR_COLORS, type AvatarColor } from '@twotune/shared';
import { UserAvatar } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { useToast } from '@/components/ui/toast';
import { AUTH_QUERY_KEY, type AuthMeResponse, useLogout } from '@/hooks/useAuth';
import { usePwaInstall } from '@/hooks/usePwa';
import { apiFetch, ApiClientError } from '@/lib/api';
import { cn, getAvatarClasses } from '@/lib/utils';

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export function SettingsPage({ auth }: { auth: AuthMeResponse }) {
  const location = useLocation();
  const queryClient = useQueryClient();
  const logout = useLogout();
  const { pushToast } = useToast();
  const { canPromptInstall, isStandalone, isIos, promptInstall } = usePwaInstall();

  const [displayName, setDisplayName] = useState(auth.user.displayName);
  const [avatarColor, setAvatarColor] = useState<AvatarColor>(auth.user.avatarColor);
  const [savingProfile, setSavingProfile] = useState(false);
  const [pushSubscribed, setPushSubscribed] = useState(false);
  const [pushBusy, setPushBusy] = useState(false);
  const [inviteInfo, setInviteInfo] = useState<{ code: string; inviteUrl: string } | null>(null);
  const [copied, setCopied] = useState(false);

  const vapidQuery = useQuery({
    queryKey: ['notifications', 'vapid'],
    queryFn: () =>
      apiFetch<{ enabled: boolean; publicKey: string | null }>(
        '/api/notifications/vapid-public-key',
      ),
  });

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const spotifyResult = params.get('spotify');
    if (spotifyResult === 'connected') {
      pushToast('Spotify account connected!');
      void queryClient.invalidateQueries({ queryKey: AUTH_QUERY_KEY });
    } else if (spotifyResult === 'denied' || spotifyResult === 'error' || spotifyResult === 'expired') {
      pushToast('Spotify authorization was cancelled or expired.', 'error');
    }
  }, [location.search, pushToast, queryClient]);

  useEffect(() => {
    if (!('serviceWorker' in navigator) || !('PushManager' in window)) return;
    void navigator.serviceWorker.ready.then(async (reg) => {
      const sub = await reg.pushManager.getSubscription();
      setPushSubscribed(Boolean(sub));
    });
  }, []);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      await apiFetch('/api/profile', {
        method: 'PATCH',
        body: JSON.stringify({ displayName, avatarColor }),
      });
      await queryClient.invalidateQueries({ queryKey: AUTH_QUERY_KEY });
      pushToast('Profile updated');
    } catch (err) {
      pushToast(err instanceof ApiClientError ? err.message : 'Failed to update profile', 'error');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleDisconnectSpotify = async () => {
    try {
      await apiFetch('/api/integrations/spotify', { method: 'DELETE' });
      await queryClient.invalidateQueries({ queryKey: AUTH_QUERY_KEY });
      pushToast('Disconnected Spotify account');
    } catch {
      pushToast('Could not disconnect Spotify', 'error');
    }
  };

  const handleRegenerateInvite = async () => {
    try {
      const res = await apiFetch<{ code: string; inviteUrl: string }>(
        '/api/spaces/current/invites',
        { method: 'POST' },
      );
      setInviteInfo(res);
      pushToast('New invite link generated');
    } catch (err) {
      pushToast(err instanceof ApiClientError ? err.message : 'Could not generate invite', 'error');
    }
  };

  const handleTogglePush = async () => {
    if (!('serviceWorker' in navigator) || !('PushManager' in window)) {
      pushToast('Web Push is not supported in this browser.', 'error');
      return;
    }

    setPushBusy(true);
    try {
      const reg = await navigator.serviceWorker.ready;
      const existing = await reg.pushManager.getSubscription();

      if (existing) {
        await apiFetch('/api/notifications/subscriptions', {
          method: 'DELETE',
          body: JSON.stringify({ endpoint: existing.endpoint }),
        });
        await existing.unsubscribe();
        setPushSubscribed(false);
        pushToast('Push notifications turned off');
        return;
      }

      const key = vapidQuery.data?.publicKey;
      if (!key) {
        pushToast('Server VAPID keys are not configured yet.', 'error');
        return;
      }

      const permission = await Notification.requestPermission();
      if (permission !== 'granted') {
        pushToast('Notification permission was declined.', 'error');
        return;
      }

      const subscription = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(key),
      });

      const json = subscription.toJSON();
      await apiFetch('/api/notifications/subscriptions', {
        method: 'POST',
        body: JSON.stringify({
          endpoint: json.endpoint,
          keys: json.keys,
        }),
      });
      setPushSubscribed(true);
      pushToast('Push notifications enabled for this device!');
    } catch {
      pushToast('Could not update push notification settings.', 'error');
    } finally {
      setPushBusy(false);
    }
  };

  const pushSupported =
    typeof window !== 'undefined' &&
    'Notification' in window &&
    'serviceWorker' in navigator &&
    'PushManager' in window;

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold sm:text-3xl">Profile & Settings</h1>
        <p className="mt-1 text-sm text-[#A1A1B5]">
          Manage your identity, Spotify connection, private space, and app preferences.
        </p>
      </div>

      {/* Spotify Integration Card */}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-300">
                <Music2 className="h-5 w-5" />
              </span>
              <div>
                <CardTitle>Spotify Connection</CardTitle>
                <CardDescription>
                  Used to search tracks, load artwork, and resolve Spotify links.
                </CardDescription>
              </div>
            </div>
            <Badge
              variant={
                auth.spotify.connected
                  ? 'green'
                  : auth.spotify.status === 'revoked'
                    ? 'pink'
                    : 'default'
              }
            >
              {auth.spotify.connected
                ? 'Connected'
                : auth.spotify.status === 'revoked'
                  ? 'Reconnect Needed'
                  : 'Disconnected'}
            </Badge>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          {auth.spotify.connected ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/8 bg-[#0F0F17] p-3.5">
              <div className="flex items-center gap-3">
                {auth.spotify.avatarUrl ? (
                  <img
                    src={auth.spotify.avatarUrl}
                    alt={auth.spotify.displayName ?? 'Spotify'}
                    className="h-10 w-10 rounded-full object-cover"
                  />
                ) : (
                  <div className="flex h-10 w-10 items-center justify-center rounded-full bg-emerald-500/20 text-emerald-300">
                    <Music2 className="h-5 w-5" />
                  </div>
                )}
                <div>
                  <p className="text-sm font-semibold">
                    {auth.spotify.displayName ?? 'Spotify Account'}
                  </p>
                  <p className="text-xs text-[#A1A1B5]">
                    Only minimal profile scope (`user-read-private`) is requested.
                  </p>
                </div>
              </div>
              <div className="flex gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    window.location.href = '/api/integrations/spotify/connect?redirectTo=/settings';
                  }}
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Reconnect
                </Button>
                <Button variant="destructive" size="sm" onClick={handleDisconnectSpotify}>
                  <Unlink className="h-3.5 w-3.5" />
                  Disconnect
                </Button>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/8 bg-[#0F0F17] p-4">
              <p className="max-w-md text-xs leading-relaxed text-[#A1A1B5]">
                Connect your own Spotify account so you can search Spotify and paste track links.
                Your tokens are encrypted on the server and never exposed to the browser.
              </p>
              <Button
                variant="spotify"
                onClick={() => {
                  window.location.href = '/api/integrations/spotify/connect?redirectTo=/settings';
                }}
              >
                <ExternalLink className="h-4 w-4" />
                Connect Spotify
              </Button>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Space & Members Card */}
      {auth.space && (
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Users className="h-4 w-4 text-violet-400" />
                <CardTitle>{auth.space.name}</CardTitle>
              </div>
              <Badge variant="purple">{auth.space.members.length} / 2 members</Badge>
            </div>
            <CardDescription>Private two-person clubhouse membership.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              {auth.space.members.map((m) => (
                <div
                  key={m.id}
                  className="flex items-center gap-3 rounded-xl border border-white/8 bg-[#0F0F17] p-3"
                >
                  <UserAvatar displayName={m.displayName} avatarColor={m.avatarColor} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold">{m.displayName}</p>
                    <p className="text-xs text-[#A1A1B5]">
                      {m.role === 'owner' ? 'Creator' : 'Brother'} ·{' '}
                      {m.spotifyConnected ? 'Spotify ready' : 'Spotify not linked'}
                    </p>
                  </div>
                </div>
              ))}
            </div>

            {auth.space.members.length < 2 && (
              <div className="rounded-xl border border-violet-500/25 bg-violet-500/8 p-4">
                <p className="text-xs text-[#D7D7E5]">
                  Your brother hasn’t joined yet. Generate a single-use invite link:
                </p>
                {inviteInfo ? (
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <code className="rounded-lg bg-black/40 px-3 py-1.5 font-mono text-sm text-violet-300">
                      {inviteInfo.code}
                    </code>
                    <Button
                      size="sm"
                      onClick={async () => {
                        await navigator.clipboard.writeText(inviteInfo.inviteUrl);
                        setCopied(true);
                        pushToast('Invite link copied');
                        setTimeout(() => setCopied(false), 2000);
                      }}
                    >
                      {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                      Copy Link
                    </Button>
                  </div>
                ) : (
                  <Button size="sm" className="mt-3" onClick={handleRegenerateInvite}>
                    Generate Invite Link
                  </Button>
                )}
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Profile Editor */}
      <Card>
        <CardHeader>
          <CardTitle>Your Profile</CardTitle>
          <CardDescription>Customize how you appear in the feed and stats.</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSaveProfile} className="space-y-4">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[#D7D7E5]" htmlFor="profileName">
                Display Name
              </label>
              <Input
                id="profileName"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                required
                maxLength={50}
              />
            </div>

            <div className="space-y-1.5">
              <span className="block text-xs font-medium text-[#D7D7E5]">Accent Color</span>
              <div className="flex flex-wrap gap-2">
                {AVATAR_COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setAvatarColor(c)}
                    className={cn(
                      'rounded-full border px-3 py-1 text-xs font-medium capitalize cursor-pointer',
                      getAvatarClasses(c),
                      avatarColor === c ? 'ring-2 ring-white/70' : 'opacity-65 hover:opacity-100',
                    )}
                  >
                    {c}
                  </button>
                ))}
              </div>
            </div>

            <Button type="submit" disabled={savingProfile}>
              {savingProfile ? 'Saving...' : 'Save Changes'}
            </Button>
          </form>
        </CardContent>
      </Card>

      {/* PWA & Notifications */}
      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <Bell className="h-4 w-4 text-pink-400" />
            <CardTitle>App & Notifications</CardTitle>
          </div>
          <CardDescription>
            Install TwoTune as an app and get notified when your brother drops a track.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/8 bg-[#0F0F17] p-3.5">
            <div className="max-w-md">
              <p className="text-sm font-medium">Web Push Notifications</p>
              <p className="mt-0.5 text-xs text-[#A1A1B5]">
                {isIos && !isStandalone
                  ? 'On iOS, add TwoTune to your Home Screen first (Share → Add to Home Screen) to enable push alerts.'
                  : !pushSupported
                    ? 'This browser does not support Web Push notifications.'
                    : vapidQuery.data?.enabled
                      ? 'Get notified when your brother shares a song or replies.'
                      : 'Push notifications require VAPID keys configured on the server.'}
              </p>
            </div>
            <Button
              variant={pushSubscribed ? 'secondary' : 'default'}
              size="sm"
              disabled={
                pushBusy ||
                !pushSupported ||
                !vapidQuery.data?.enabled ||
                (isIos && !isStandalone)
              }
              onClick={() => void handleTogglePush()}
            >
              {pushSubscribed ? 'Disable Alerts' : 'Enable Alerts'}
            </Button>
          </div>

          {canPromptInstall && (
            <Button variant="secondary" onClick={() => void promptInstall()}>
              <Download className="h-4 w-4" />
              Install TwoTune to Device
            </Button>
          )}
        </CardContent>
      </Card>

      <div className="flex justify-end pb-4">
        <Button variant="destructive" onClick={() => logout.mutate()}>
          <LogOut className="h-4 w-4" />
          Sign Out
        </Button>
      </div>
    </div>
  );
}
