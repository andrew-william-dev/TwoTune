import { Link, NavLink, Outlet } from 'react-router-dom';
import {
  BarChart3,
  Disc3,
  FolderHeart,
  Home,
  Plus,
  Radio,
  Search,
  Settings,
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
  const { currentTrack, isExpanded, isJamMode, openQueue } = useMusicPlayer();
  const { canPromptInstall, promptInstall } = usePwaInstall();
  const members = auth.space?.members ?? [];

  return (
    <div className="min-h-screen bg-[#0B0B10] text-[#F4F4F8]">
      {/* Desktop Left Sidebar */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col border-r border-white/8 bg-[#0E0E16] p-5 md:flex">
        <Link to="/" className="flex items-center gap-2.5 px-2 py-1">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-violet-500 to-pink-500 shadow-lg shadow-violet-950/50">
            <Disc3 className="h-5 w-5 text-white" />
          </span>
          <div>
            <span className="block font-display text-lg font-bold leading-none tracking-tight">
              TwoTune
            </span>
            <span className="text-[11px] text-[#A1A1B5]">
              Private Clubhouse
            </span>
          </div>
        </Link>

        {/* Space Pill */}
        {auth.space && (
          <div className="mt-6 rounded-2xl border border-white/8 bg-[#14141F] p-3.5">
            <p className="truncate text-xs font-semibold uppercase tracking-wider text-[#A1A1B5]">
              {auth.space.name}
            </p>
            <div className="mt-2.5 flex items-center gap-2">
              {members.map((m) => (
                <div
                  key={m.id}
                  className="flex items-center gap-1.5 rounded-full border border-white/8 bg-[#1B1B28] py-1 pl-1 pr-2.5"
                >
                  <UserAvatar
                    displayName={m.displayName}
                    avatarColor={m.avatarColor}
                    size="sm"
                  />
                  <span className="max-w-[70px] truncate text-xs font-medium">
                    {m.displayName}
                  </span>
                </div>
              ))}
              {members.length < 2 && (
                <Link
                  to="/onboarding/space"
                  className="text-xs font-medium text-violet-400 hover:text-violet-300"
                >
                  + Invite
                </Link>
              )}
            </div>
          </div>
        )}

        <Button
          onClick={onOpenQuickShare}
          className="mt-5 w-full justify-center bg-gradient-to-r from-violet-600 to-pink-600 text-white hover:from-violet-500 hover:to-pink-500"
          size="lg"
        >
          <Plus className="h-4 w-4" />
          Share a Track
        </Button>

        <nav
          className="mt-6 flex flex-1 flex-col gap-1"
          aria-label="Primary navigation"
        >
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon === User ? Settings : item.icon;
            const label =
              item.label === 'Profile' ? 'Profile & Settings' : item.label;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  cn(
                    'flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors',
                    isActive
                      ? 'bg-violet-500/15 text-violet-200 border border-violet-500/25'
                      : 'text-[#A1A1B5] hover:bg-white/5 hover:text-[#F4F4F8]',
                  )
                }
              >
                <Icon className="h-4 w-4 shrink-0" />
                {label}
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

        <div className="flex items-center gap-2.5 rounded-xl border border-white/8 bg-[#14141F] px-3 py-2.5">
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
                ? 'Spotify connected'
                : 'Spotify disconnected'}
            </p>
          </div>
        </div>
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

      {/* Main Content */}
      <main
        className={cn(
          'min-h-[calc(100vh-3.5rem)] md:min-h-screen md:pl-64',
          currentTrack || isJamMode
            ? isExpanded
              ? 'pb-80 md:pb-64'
              : 'pb-28 md:pb-24'
            : 'pb-24 md:pb-10',
        )}
      >
        <div className="mx-auto w-full max-w-5xl px-4 py-5 sm:px-6 md:py-8">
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
