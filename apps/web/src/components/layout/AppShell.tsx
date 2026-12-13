import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import {
  BarChart3,
  ChevronRight,
  Disc3,
  FolderHeart,
  Home,
  Plus,
  Radio,
  Search,
  User,
  WifiOff,
} from 'lucide-react';
import { UserAvatar } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import type { AuthMeResponse } from '@/hooks/useAuth';
import { useOnlineStatus, usePwaInstall } from '@/hooks/usePwa';
import { useMusicPlayer } from '@/components/player/MusicPlayer';
import { cn } from '@/lib/utils';

const NAV_ITEMS = [
  { to: '/', label: 'Home', icon: Home, end: true },
  { to: '/discover', label: 'Discover', icon: Search, end: false },
  { to: '/collections', label: 'Collections', icon: FolderHeart, end: false },
  { to: '/stats', label: 'Stats', icon: BarChart3, end: false },
  { to: '/settings', label: 'Profile', icon: User, end: false },
];

export function AppShell({
  auth,
  onOpenQuickShare,
}: {
  auth: AuthMeResponse;
  onOpenQuickShare: () => void;
}) {
  const isOnline = useOnlineStatus();
  const { currentTrack, isJamMode, openQueue } = useMusicPlayer();
  const { canPromptInstall, promptInstall } = usePwaInstall();
  const members = auth.space?.members ?? [];
  const location = useLocation();
  const activeSection =
    NAV_ITEMS.find(
      (item) =>
        (item.end && location.pathname === item.to) ||
        (!item.end && location.pathname.startsWith(item.to)),
    )?.label ?? 'Home';

  return (
    <div
      className="min-h-screen bg-[#0B0B10] text-[#F4F4F8]"
      style={{
        backgroundImage:
          'radial-gradient(ellipse at 75% -10%, rgba(124, 58, 237, 0.12), transparent 40%)',
      }}
    >
      {/* Desktop Left Sidebar */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col border-r border-white/8 bg-[#0E0E16]/95 p-5 backdrop-blur-xl md:flex">
        <Link to="/" className="flex items-center gap-2.5 px-2 py-1">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-violet-500 to-pink-500 shadow-lg shadow-violet-950/50">
            <Disc3 className="h-5 w-5 text-white" />
          </span>
          <div>
            <span className="block font-display text-lg font-bold leading-none tracking-tight">
              TwoTune
            </span>
            <span className="text-[11px] text-[#A1A1B5]">
              Music, shared privately
            </span>
          </div>
        </Link>

        {/* Space Pill */}
        {auth.space && (
          <div className="mt-7 rounded-2xl border border-white/8 bg-gradient-to-br from-[#171723] to-[#11111A] p-3.5 shadow-inner shadow-white/[0.02]">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[#85859B]">
                Your clubhouse
              </p>
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.7)]" />
            </div>
            <p className="mt-1 truncate text-sm font-semibold text-white">{auth.space.name}</p>
            <div className="mt-3 flex items-center gap-2">
              <div className="flex -space-x-2">
                {members.map((m) => (
                  <UserAvatar
                    key={m.id}
                    displayName={m.displayName}
                    avatarColor={m.avatarColor}
                    size="sm"
                    className="ring-2 ring-[#14141F]"
                  />
                ))}
              </div>
              <span className="text-[11px] text-[#A1A1B5]">
                {members.length === 2 ? 'Just you two' : 'Invite your person'}
              </span>
              {members.length < 2 && (
                <Link
                  to="/onboarding/space"
                  aria-label="Invite a member"
                  className="ml-auto flex h-7 w-7 items-center justify-center rounded-full border border-white/10 text-violet-300 transition hover:border-violet-400/40 hover:bg-violet-400/10"
                >
                  <Plus className="h-3.5 w-3.5" />
                </Link>
              )}
            </div>
          </div>
        )}

        <Button
          onClick={onOpenQuickShare}
          className="mt-5 w-full justify-center rounded-xl bg-gradient-to-r from-violet-600 to-pink-600 text-white shadow-lg shadow-violet-950/25 hover:from-violet-500 hover:to-pink-500"
          size="lg"
        >
          <Plus className="h-4 w-4" />
          Share a Track
        </Button>

        <p className="mb-2 mt-8 px-3 text-[10px] font-semibold uppercase tracking-[0.16em] text-[#77778C]">
          Your space
        </p>
        <nav className="flex flex-1 flex-col gap-1" aria-label="Primary navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  cn(
                    'group flex items-center gap-3 rounded-xl border border-transparent px-3.5 py-2.5 text-sm font-medium transition-all',
                    isActive
                      ? 'border-violet-400/15 bg-gradient-to-r from-violet-500/15 to-pink-500/[0.06] text-violet-100 shadow-inner shadow-white/[0.02]'
                      : 'text-[#A1A1B5] hover:border-white/[0.04] hover:bg-white/[0.04] hover:text-[#F4F4F8]',
                  )
                }
              >
                <span
                  className={cn(
                    'flex h-8 w-8 items-center justify-center rounded-lg transition-colors',
                    'bg-white/[0.03] group-hover:bg-white/5',
                  )}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                </span>
                <span className="flex-1">{item.label}</span>
                <ChevronRight className="h-3.5 w-3.5 text-white/0 transition group-hover:text-white/40" />
              </NavLink>
            );
          })}
        </nav>

        {canPromptInstall && (
          <Button
            variant="secondary"
            size="sm"
            onClick={() => void promptInstall()}
            className="mb-3 w-full"
          >
            Install TwoTune App
          </Button>
        )}

        <Link
          to="/settings"
          className="group flex items-center gap-2.5 rounded-xl border border-white/8 bg-[#14141F] px-3 py-2.5 transition hover:border-violet-400/20 hover:bg-[#191925]"
        >
          <UserAvatar
            displayName={auth.user.displayName}
            avatarColor={auth.user.avatarColor}
            size="sm"
          />
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-semibold">
              {auth.user.displayName}
            </p>
            <p className="truncate text-[11px] text-[#A1A1B5]">
              {auth.spotify.connected
                ? 'Spotify ready'
                : 'Connect Spotify'}
            </p>
          </div>
          <ChevronRight className="h-4 w-4 text-[#77778C] transition group-hover:text-violet-300" />
        </Link>
      </aside>

      {/* Mobile Top Header */}
      <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-white/8 bg-[#0B0B10]/90 px-4 backdrop-blur-md md:hidden">
        <Link to="/" className="flex items-center gap-2">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-violet-500 to-pink-500">
            <Disc3 className="h-4 w-4 text-white" />
          </span>
          <div className="min-w-0">
            <span className="block font-display text-sm font-bold leading-tight">
              {auth.space?.name ?? 'TwoTune'}
            </span>
            <span className="block text-[10px] text-[#A1A1B5]">
              {members.map((m) => m.displayName).join(' & ') || 'Private space'}
            </span>
          </div>
        </Link>

        <div className="flex items-center gap-2">
          <Button
            type="button"
            size="sm"
            variant={isJamMode ? 'default' : 'secondary'}
            onClick={openQueue}
            className="h-9 rounded-full px-3 text-xs"
          >
            <Radio className="h-3.5 w-3.5" />
            {isJamMode ? 'Jam live' : 'Jam'}
          </Button>
          {!auth.spotify.connected && (
            <Link
              to="/settings"
              className="rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-1 text-[11px] font-medium text-amber-300"
            >
              Connect Spotify
            </Link>
          )}
          <Button
            size="sm"
            onClick={onOpenQuickShare}
            className="h-9 rounded-full bg-gradient-to-r from-violet-600 to-pink-600 px-3.5 text-xs"
          >
            <Plus className="h-3.5 w-3.5" />
            Share
          </Button>
        </div>
      </header>

      {/* Offline Banner */}
      {!isOnline && (
        <div className="border-b border-amber-500/30 bg-amber-500/10 px-4 py-2 text-center text-xs font-medium text-amber-200 md:pl-64">
          <WifiOff className="mr-1.5 inline h-3.5 w-3.5" />
          You’re offline — reconnect to load new tracks or share with your
          brother.
        </div>
      )}

      <header className="sticky top-0 z-20 hidden border-b border-white/[0.06] bg-[#0B0B10]/75 backdrop-blur-xl md:block md:pl-64">
        <div className="mx-auto flex h-[4.25rem] max-w-6xl items-center justify-between gap-4 px-6">
          <div className="min-w-0">
            <p className="truncate text-[10px] font-semibold uppercase tracking-[0.16em] text-[#85859B]">
              {auth.space?.name ?? 'TwoTune'} <span className="px-1 text-white/20">/</span>{' '}
              {activeSection}
            </p>
            <p className="mt-0.5 truncate text-sm font-semibold">
              Good to see you, {auth.user.displayName}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-3">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-white/8 bg-white/[0.03] px-3 py-1.5 text-[11px] text-[#B9B9C9]">
              <span
                className={cn(
                  'h-1.5 w-1.5 rounded-full',
                  auth.spotify.connected ? 'bg-emerald-400' : 'bg-amber-400',
                )}
              />
              {auth.spotify.connected ? 'Spotify connected' : 'Spotify not connected'}
            </span>
            <Button
              onClick={onOpenQuickShare}
              size="sm"
              className="rounded-full bg-gradient-to-r from-violet-600 to-pink-600 px-4 text-white hover:from-violet-500 hover:to-pink-500"
            >
              <Plus className="h-3.5 w-3.5" />
              Share a track
            </Button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main
        className={cn(
          'min-h-[calc(100vh-3.5rem)] md:min-h-[calc(100vh-4.25rem)] md:pl-64',
          currentTrack
            ? 'pb-72 md:pb-56'
            : isJamMode
              ? 'pb-32 md:pb-24'
              : 'pb-24 md:pb-10',
        )}
      >
        <div className="mx-auto w-full max-w-6xl px-4 py-5 sm:px-6 md:py-8">
          <Outlet />
        </div>
      </main>

      {/* Mobile Bottom Navigation */}
      <nav
        className="fixed inset-x-0 bottom-0 z-30 border-t border-white/10 bg-[#0E0E16]/95 px-2 pb-[env(safe-area-inset-bottom)] backdrop-blur-md md:hidden"
        aria-label="Mobile navigation"
      >
        <div className="grid h-16 grid-cols-5 items-center">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  cn(
                    'flex min-h-[44px] flex-col items-center justify-center gap-0.5 rounded-xl text-[11px] font-medium transition-colors',
                    isActive ? 'text-violet-300' : 'text-[#8C8CA3]',
                  )
                }
              >
                {({ isActive }) => (
                  <>
                    <Icon
                      className={cn(
                        'h-5 w-5',
                        isActive &&
                          'text-violet-400 drop-shadow-[0_0_8px_rgba(139,92,246,0.5)]',
                      )}
                    />
                    <span>{item.label}</span>
                  </>
                )}
              </NavLink>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
