import { useState } from 'react';
import {
  BrowserRouter,
  Navigate,
  Route,
  Routes,
  useLocation,
} from 'react-router-dom';
import type { TrackDto } from '@twotune/shared';
import { AppShell } from '@/components/layout/AppShell';
import { MusicPlayerProvider } from '@/components/player/MusicPlayer';
import { ShareComposerDialog } from '@/components/share/ShareComposerDialog';
import { Skeleton } from '@/components/ui/skeleton';
import { ToastProvider } from '@/components/ui/toast';
import { useAuthMe } from '@/hooks/useAuth';
import { useSpaceEvents } from '@/hooks/useSpaceEvents';
import { AuthPage } from '@/pages/AuthPage';
import { CollectionDetailPage } from '@/pages/CollectionDetailPage';
import { CollectionsPage } from '@/pages/CollectionsPage';
import { DiscoverPage } from '@/pages/DiscoverPage';
import { FeedPage } from '@/pages/FeedPage';
import { SettingsPage } from '@/pages/SettingsPage';
import { ShareDetailPage } from '@/pages/ShareDetailPage';
import { SpaceOnboardingPage } from '@/pages/SpaceOnboardingPage';
import { StatsPage } from '@/pages/StatsPage';

function AppRoutes() {
  const location = useLocation();
  const authQuery = useAuthMe();
  const auth = authQuery.data ?? null;

  const [shareModalOpen, setShareModalOpen] = useState(false);
  const [composerTrack, setComposerTrack] = useState<TrackDto | null>(null);

  useSpaceEvents(Boolean(auth?.space));

  const openQuickShare = (track: TrackDto | null = null) => {
    setComposerTrack(track);
    setShareModalOpen(true);
  };

  if (authQuery.isLoading) {
    return (
      <div className="mx-auto flex min-h-screen max-w-2xl flex-col justify-center gap-4 px-4">
        <Skeleton className="h-14 w-48" />
        <Skeleton className="h-56 w-full" />
        <Skeleton className="h-56 w-full" />
      </div>
    );
  }

  if (authQuery.isError) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 px-4 text-center">
        <p className="text-sm text-red-200">
          Could not reach the TwoTune backend. Check that the API server is
          running.
        </p>
        <button
          type="button"
          onClick={() => void authQuery.refetch()}
          className="rounded-xl bg-violet-600 px-4 py-2 text-sm font-medium text-white cursor-pointer"
        >
          Retry
        </button>
      </div>
    );
  }

  if (!auth) {
    const returnTo = `${location.pathname}${location.search}`;
    const isAuthRoute =
      location.pathname === '/login' || location.pathname === '/register';

    return (
      <Routes>
        <Route path="/login" element={<AuthPage mode="login" />} />
        <Route path="/register" element={<AuthPage mode="register" />} />
        <Route
          path="*"
          element={
            <Navigate
              to={
                isAuthRoute
                  ? '/login'
                  : location.pathname.startsWith('/invite/')
                    ? `/register?redirect=${encodeURIComponent(returnTo)}`
                    : `/login?redirect=${encodeURIComponent(returnTo)}`
              }
              replace
            />
          }
        />
      </Routes>
    );
  }

  if (!auth.space) {
    return (
      <Routes>
        <Route
          path="/invite/:code"
          element={<SpaceOnboardingPage auth={auth} />}
        />
        <Route
          path="/onboarding/space"
          element={<SpaceOnboardingPage auth={auth} />}
        />
        <Route path="*" element={<Navigate to="/onboarding/space" replace />} />
      </Routes>
    );
  }

  return (
    <MusicPlayerProvider
      key={auth.user.id}
      userId={auth.user.id}
      spaceId={auth.space.id}
      spotifyConnected={auth.spotify.connected}
    >
      <>
        <Routes>
          <Route
            path="/onboarding/space"
            element={<SpaceOnboardingPage auth={auth} />}
          />
          <Route path="/invite/:code" element={<Navigate to="/" replace />} />
          <Route path="/login" element={<Navigate to="/" replace />} />
          <Route path="/register" element={<Navigate to="/" replace />} />

          <Route
            element={
              <AppShell
                auth={auth}
                onOpenQuickShare={() => openQuickShare(null)}
              />
            }
          >
            <Route
              path="/"
              element={
                <FeedPage onOpenQuickShare={() => openQuickShare(null)} />
              }
            />
            <Route
              path="/discover"
              element={
                <DiscoverPage
                  spotifyConnected={auth.spotify.connected}
                  onSelectTrackToShare={(track) => openQuickShare(track)}
                />
              }
            />
            <Route
              path="/shares/:shareId"
              element={<ShareDetailPage currentUserId={auth.user.id} />}
            />
            <Route path="/collections" element={<CollectionsPage />} />
            <Route
              path="/collections/:collectionId"
              element={<CollectionDetailPage />}
            />
            <Route path="/stats" element={<StatsPage />} />
            <Route path="/settings" element={<SettingsPage auth={auth} />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        </Routes>

        <ShareComposerDialog
          open={shareModalOpen}
          onOpenChange={(open) => {
            setShareModalOpen(open);
            if (!open) setComposerTrack(null);
          }}
          initialTrack={composerTrack}
          spotifyConnected={auth.spotify.connected}
        />
      </>
    </MusicPlayerProvider>
  );
}

export function App() {
  return (
    <ToastProvider>
      <BrowserRouter>
        <AppRoutes />
      </BrowserRouter>
    </ToastProvider>
  );
}
