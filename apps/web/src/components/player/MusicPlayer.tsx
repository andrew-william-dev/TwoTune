import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  ListMusic,
  MoveDown,
  MoveUp,
  Play,
  Repeat,
  Shuffle,
  SkipBack,
  SkipForward,
  Trash2,
  X,
} from 'lucide-react';
import type { TrackDto } from '@twotune/shared';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { useToast } from '@/components/ui/toast';

type RepeatMode = 'off' | 'all' | 'one';

interface MusicPlayerPreferences {
  autoplayNext: boolean;
  shuffle: boolean;
  repeat: RepeatMode;
}

interface PlayerState {
  currentTrack: TrackDto | null;
  upcoming: TrackDto[];
  history: TrackDto[];
  preferences: MusicPlayerPreferences;
}

interface SpotifyPlaybackUpdate {
  isPaused: boolean;
  duration: number;
  position: number;
}

interface SpotifyEmbedController {
  loadEntity: (url: string) => void;
  resume: () => void;
  pause: () => void;
  restart: () => void;
  destroy: () => void;
  addListener: (
    event: 'ready' | 'playback_update',
    callback: (event: { data?: SpotifyPlaybackUpdate }) => void,
  ) => void;
}

interface SpotifyIframeApi {
  createController: (
    element: HTMLElement,
    options: { url: string; width: string; height: string },
    callback: (controller: SpotifyEmbedController) => void,
  ) => void;
}

declare global {
  interface Window {
    onSpotifyIframeApiReady?: (api: SpotifyIframeApi) => void;
  }
}

interface MusicPlayerContextValue {
  currentTrack: TrackDto | null;
  upcoming: TrackDto[];
  preferences: MusicPlayerPreferences;
  playNow: (track: TrackDto) => void;
  addToQueue: (track: TrackDto) => void;
  playNext: (track: TrackDto) => void;
}

const DEFAULT_PREFERENCES: MusicPlayerPreferences = {
  autoplayNext: true,
  shuffle: false,
  repeat: 'off',
};

const MusicPlayerContext = createContext<MusicPlayerContextValue | null>(null);

let spotifyIframeApiPromise: Promise<SpotifyIframeApi> | null = null;

function loadSpotifyIframeApi(): Promise<SpotifyIframeApi> {
  if (spotifyIframeApiPromise) return spotifyIframeApiPromise;

  spotifyIframeApiPromise = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://open.spotify.com/embed/iframe-api/v1';
    script.async = true;
    script.onerror = () => {
      spotifyIframeApiPromise = null;
      reject(new Error('Could not load Spotify’s embedded player.'));
    };
    window.onSpotifyIframeApiReady = resolve;
    document.body.appendChild(script);
  });

  return spotifyIframeApiPromise;
}

function isTrack(value: unknown): value is TrackDto {
  if (typeof value !== 'object' || value === null) return false;
  const track = value as Partial<TrackDto>;
  return (
    typeof track.spotifyTrackId === 'string' &&
    typeof track.spotifyUri === 'string' &&
    typeof track.spotifyUrl === 'string' &&
    typeof track.title === 'string' &&
    Array.isArray(track.artists)
  );
}

function loadPlayerState(storageKey: string): PlayerState {
  const fallback: PlayerState = {
    currentTrack: null,
    upcoming: [],
    history: [],
    preferences: DEFAULT_PREFERENCES,
  };

  try {
    const saved = localStorage.getItem(storageKey);
    if (!saved) return fallback;
    const parsed: unknown = JSON.parse(saved);
    if (typeof parsed !== 'object' || parsed === null) return fallback;

    const data = parsed as Partial<PlayerState>;
    const rawPreferences =
      typeof data.preferences === 'object' && data.preferences !== null
        ? data.preferences
        : DEFAULT_PREFERENCES;
    const repeat = rawPreferences.repeat;

    return {
      currentTrack: isTrack(data.currentTrack) ? data.currentTrack : null,
      upcoming: Array.isArray(data.upcoming)
        ? data.upcoming.filter(isTrack)
        : [],
      history: Array.isArray(data.history)
        ? data.history.filter(isTrack).slice(-20)
        : [],
      preferences: {
        autoplayNext:
          typeof rawPreferences.autoplayNext === 'boolean'
            ? rawPreferences.autoplayNext
            : DEFAULT_PREFERENCES.autoplayNext,
        shuffle:
          typeof rawPreferences.shuffle === 'boolean'
            ? rawPreferences.shuffle
            : DEFAULT_PREFERENCES.shuffle,
        repeat: repeat === 'all' || repeat === 'one' ? repeat : 'off',
      },
    };
  } catch (error) {
    console.error('Could not restore the personal music queue.', error);
    return fallback;
  }
}

function createEmbedUrl(track: TrackDto): string {
  return `https://open.spotify.com/track/${encodeURIComponent(track.spotifyTrackId)}`;
}

function formatDuration(ms: number): string {
  const seconds = Math.floor(ms / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

export function useMusicPlayer(): MusicPlayerContextValue {
  const context = useContext(MusicPlayerContext);
  if (!context) {
    throw new Error('useMusicPlayer must be used within MusicPlayerProvider.');
  }
  return context;
}

export function MusicPlayerProvider({
  userId,
  children,
}: {
  userId: string;
  children: ReactNode;
}) {
  const storageKey = `twotune:music-player:${userId}`;
  const [state, setState] = useState<PlayerState>(() =>
    loadPlayerState(storageKey),
  );
  const stateRef = useRef(state);
  const controllerRef = useRef<SpotifyEmbedController | null>(null);
  const playerElementRef = useRef<HTMLDivElement>(null);
  const endHandledForTrackRef = useRef<string | null>(null);
  const [apiError, setApiError] = useState<string | null>(null);
  const [embedReady, setEmbedReady] = useState(false);
  const [queueOpen, setQueueOpen] = useState(false);
  const { pushToast } = useToast();

  const updateState = useCallback(
    (update: (previous: PlayerState) => PlayerState) => {
      setState((previous) => {
        const next = update(previous);
        stateRef.current = next;
        return next;
      });
    },
    [],
  );

  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(state));
    } catch (error) {
      console.error('Could not save the personal music queue.', error);
    }
  }, [state, storageKey]);

  const selectTrack = useCallback(
    (track: TrackDto, resume: boolean) => {
      const controller = controllerRef.current;
      if (controller) {
        controller.loadEntity(createEmbedUrl(track));
        if (resume) controller.resume();
      }
      endHandledForTrackRef.current = null;
      updateState((previous) => ({
        ...previous,
        currentTrack: track,
        upcoming: previous.upcoming.filter(
          (queued) => queued.spotifyTrackId !== track.spotifyTrackId,
        ),
        history:
          previous.currentTrack &&
          previous.currentTrack.spotifyTrackId !== track.spotifyTrackId
            ? [...previous.history, previous.currentTrack].slice(-20)
            : previous.history,
      }));
      setApiError(null);
    },
    [updateState],
  );

  const advance = useCallback(
    (fromPlaybackEnd: boolean) => {
      const current = stateRef.current;
      if (fromPlaybackEnd && current.preferences.repeat === 'one') {
        controllerRef.current?.restart();
        return;
      }

      if (current.upcoming.length === 0) {
        if (current.preferences.repeat === 'all' && current.currentTrack) {
          controllerRef.current?.restart();
          return;
        }
        if (fromPlaybackEnd) {
          updateState((previous) => ({ ...previous, currentTrack: null }));
        } else {
          pushToast('There are no more songs in your queue.');
        }
        return;
      }

      const index = current.preferences.shuffle
        ? Math.floor(Math.random() * current.upcoming.length)
        : 0;
      const nextTrack = current.upcoming[index];
      if (!nextTrack) return;

      const remaining = current.upcoming.filter(
        (_, itemIndex) => itemIndex !== index,
      );
      const nextQueue =
        current.preferences.repeat === 'all' && current.currentTrack
          ? [...remaining, current.currentTrack]
          : remaining;

      if (controllerRef.current) {
        controllerRef.current.loadEntity(createEmbedUrl(nextTrack));
        controllerRef.current.resume();
      }
      endHandledForTrackRef.current = null;
      updateState((previous) => ({
        ...previous,
        currentTrack: nextTrack,
        upcoming: nextQueue,
        history: previous.currentTrack
          ? [...previous.history, previous.currentTrack].slice(-20)
          : previous.history,
      }));
    },
    [pushToast, updateState],
  );

  useEffect(() => {
    const track = state.currentTrack;
    const element = playerElementRef.current;
    if (!track && controllerRef.current) {
      controllerRef.current.destroy();
      controllerRef.current = null;
      setEmbedReady(false);
      return;
    }
    if (!track || !element || controllerRef.current) return;

    let active = true;
    void loadSpotifyIframeApi()
      .then((api) => {
        if (!active || !playerElementRef.current || controllerRef.current)
          return;
        api.createController(
          playerElementRef.current,
          { url: createEmbedUrl(track), width: '100%', height: '152' },
          (controller) => {
            if (!active) {
              controller.destroy();
              return;
            }
            controllerRef.current = controller;
            controller.addListener('ready', () => setEmbedReady(true));
            controller.addListener('playback_update', (event) => {
              const playback = event.data;
              const current = stateRef.current;
              if (
                !playback ||
                playback.isPaused !== true ||
                playback.duration <= 0 ||
                playback.position < playback.duration - 1200 ||
                !current.currentTrack ||
                endHandledForTrackRef.current ===
                  current.currentTrack.spotifyTrackId
              ) {
                return;
              }

              endHandledForTrackRef.current =
                current.currentTrack.spotifyTrackId;
              if (current.preferences.autoplayNext) advance(true);
            });
          },
        );
      })
      .catch((error: unknown) => {
        if (active) {
          const message =
            error instanceof Error
              ? error.message
              : 'Could not load the Spotify player.';
          setApiError(message);
        }
      });

    return () => {
      active = false;
    };
  }, [advance, state.currentTrack]);

  useEffect(
    () => () => {
      controllerRef.current?.destroy();
      controllerRef.current = null;
    },
    [],
  );

  const playNow = useCallback(
    (track: TrackDto) => selectTrack(track, true),
    [selectTrack],
  );

  const addToQueue = useCallback(
    (track: TrackDto) => {
      const current = stateRef.current;
      if (
        current.currentTrack?.spotifyTrackId === track.spotifyTrackId ||
        current.upcoming.some(
          (queued) => queued.spotifyTrackId === track.spotifyTrackId,
        )
      ) {
        pushToast('That song is already in your queue.');
        return;
      }
      if (!current.currentTrack) {
        selectTrack(track, false);
      } else {
        updateState((previous) => ({
          ...previous,
          upcoming: [...previous.upcoming, track],
        }));
      }
      pushToast('Added to your queue.');
    },
    [pushToast, selectTrack, updateState],
  );

  const playNext = useCallback(
    (track: TrackDto) => {
      const current = stateRef.current;
      if (!current.currentTrack) {
        selectTrack(track, false);
        pushToast('Added as the first song in your queue.');
        return;
      }
      if (current.currentTrack?.spotifyTrackId === track.spotifyTrackId) {
        pushToast('That song is already playing.');
        return;
      }
      updateState((previous) => ({
        ...previous,
        upcoming: [
          track,
          ...previous.upcoming.filter(
            (queued) => queued.spotifyTrackId !== track.spotifyTrackId,
          ),
        ],
      }));
      pushToast('Queued to play next.');
    },
    [pushToast, selectTrack, updateState],
  );

  const setPreference = useCallback(
    <K extends keyof MusicPlayerPreferences>(
      key: K,
      value: MusicPlayerPreferences[K],
    ) => {
      updateState((previous) => ({
        ...previous,
        preferences: { ...previous.preferences, [key]: value },
      }));
    },
    [updateState],
  );

  const playPrevious = () => {
    const previousTrack = stateRef.current.history.at(-1);
    if (!previousTrack) {
      controllerRef.current?.restart();
      return;
    }
    controllerRef.current?.loadEntity(createEmbedUrl(previousTrack));
    controllerRef.current?.resume();
    endHandledForTrackRef.current = null;
    updateState((previous) => ({
      ...previous,
      currentTrack: previousTrack,
      history: previous.history.slice(0, -1),
      upcoming: previous.currentTrack
        ? [previous.currentTrack, ...previous.upcoming]
        : previous.upcoming,
    }));
  };

  const moveQueuedTrack = (index: number, offset: -1 | 1) => {
    const destination = index + offset;
    updateState((previous) => {
      if (destination < 0 || destination >= previous.upcoming.length)
        return previous;
      const upcoming = [...previous.upcoming];
      const [track] = upcoming.splice(index, 1);
      if (track) upcoming.splice(destination, 0, track);
      return { ...previous, upcoming };
    });
  };

  const removeQueuedTrack = (index: number) => {
    updateState((previous) => ({
      ...previous,
      upcoming: previous.upcoming.filter((_, itemIndex) => itemIndex !== index),
    }));
  };

  const contextValue = useMemo<MusicPlayerContextValue>(
    () => ({
      currentTrack: state.currentTrack,
      upcoming: state.upcoming,
      preferences: state.preferences,
      playNow,
      addToQueue,
      playNext,
    }),
    [addToQueue, playNext, playNow, state],
  );

  return (
    <MusicPlayerContext.Provider value={contextValue}>
      {children}
      {state.currentTrack && (
        <aside
          className="fixed inset-x-0 bottom-[calc(4rem+env(safe-area-inset-bottom))] z-40 md:bottom-4 md:left-64 md:right-4"
          aria-label="Music player"
        >
          <Card className="mx-auto max-w-3xl overflow-hidden border-violet-500/25 bg-[#11111B] p-2 shadow-2xl shadow-black/50 md:mx-0 md:ml-auto">
            <div className="flex items-center gap-2 px-1 pb-2">
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-semibold">
                  {state.currentTrack.title}
                </p>
                <p className="truncate text-[11px] text-[#A1A1B5]">
                  {state.currentTrack.artists
                    .map((artist) => artist.name)
                    .join(', ')}
                  {!embedReady && !apiError && ' · Loading player…'}
                </p>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-9 w-9"
                onClick={playPrevious}
                aria-label="Play previous song"
              >
                <SkipBack className="h-4 w-4" />
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="icon"
                className="h-9 w-9"
                onClick={() => advance(false)}
                aria-label="Play next song"
              >
                <SkipForward className="h-4 w-4" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-9 w-9"
                onClick={() => setQueueOpen(true)}
                aria-label={`Open queue with ${state.upcoming.length} upcoming songs`}
              >
                <span className="relative">
                  <ListMusic className="h-4 w-4" />
                  <span className="absolute -right-2 -top-2 min-w-4 rounded-full bg-violet-500 px-1 text-[9px] leading-4 text-white">
                    {state.upcoming.length}
                  </span>
                </span>
              </Button>
            </div>
            {apiError ? (
              <div className="rounded-xl border border-amber-500/25 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
                <span role="alert">{apiError}</span>{' '}
                <a
                  href={state.currentTrack.spotifyUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline"
                >
                  Open in Spotify
                </a>
              </div>
            ) : (
              <div
                ref={playerElementRef}
                className="min-h-[80px] overflow-hidden rounded-xl"
              />
            )}
          </Card>
        </aside>
      )}

      <Dialog open={queueOpen} onOpenChange={setQueueOpen}>
        <DialogContent
          title="Your Queue"
          description="Your queue and playback preferences are private to your account on this device."
          className="sm:max-w-xl"
        >
          <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Button
              type="button"
              variant={state.preferences.shuffle ? 'default' : 'secondary'}
              size="sm"
              onClick={() =>
                setPreference('shuffle', !state.preferences.shuffle)
              }
            >
              <Shuffle className="h-3.5 w-3.5" />
              Shuffle
            </Button>
            <Button
              type="button"
              variant={state.preferences.autoplayNext ? 'default' : 'secondary'}
              size="sm"
              onClick={() =>
                setPreference('autoplayNext', !state.preferences.autoplayNext)
              }
            >
              <Play className="h-3.5 w-3.5" />
              Auto-next
            </Button>
            <label className="col-span-2 flex items-center gap-2 rounded-lg border border-white/10 bg-[#0F0F17] px-3 text-xs text-[#D7D7E5]">
              <Repeat className="h-3.5 w-3.5 shrink-0" />
              Repeat
              <select
                value={state.preferences.repeat}
                onChange={(event) =>
                  setPreference('repeat', event.target.value as RepeatMode)
                }
                className="ml-auto bg-transparent py-2 text-xs text-white outline-none"
                aria-label="Repeat mode"
              >
                <option value="off">Off</option>
                <option value="all">Queue</option>
                <option value="one">Current song</option>
              </select>
            </label>
          </div>

          <div className="max-h-[45vh] space-y-2 overflow-y-auto">
            {state.currentTrack && (
              <div className="rounded-xl border border-violet-500/25 bg-violet-500/10 p-3">
                <p className="text-[10px] font-semibold uppercase tracking-wide text-violet-300">
                  Now playing
                </p>
                <p className="mt-1 truncate text-sm font-semibold">
                  {state.currentTrack.title}
                </p>
                <p className="truncate text-xs text-[#A1A1B5]">
                  {state.currentTrack.artists
                    .map((artist) => artist.name)
                    .join(', ')}
                </p>
              </div>
            )}
            {state.upcoming.map((track, index) => (
              <div
                key={`${track.spotifyTrackId}-${index}`}
                className="flex items-center gap-2 rounded-xl border border-white/8 bg-[#0F0F17] p-2.5"
              >
                <span className="w-5 shrink-0 text-center text-xs tabular-nums text-[#7D7D94]">
                  {index + 1}
                </span>
                {track.artworkUrl && (
                  <img
                    src={track.artworkUrl}
                    alt=""
                    className="h-10 w-10 shrink-0 rounded-lg object-cover"
                  />
                )}
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-semibold">
                    {track.title}
                  </p>
                  <p className="truncate text-[11px] text-[#A1A1B5]">
                    {track.artists.map((artist) => artist.name).join(', ')} ·{' '}
                    {formatDuration(track.durationMs)}
                  </p>
                </div>
                <div className="flex shrink-0">
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8"
                    disabled={index === 0}
                    onClick={() => moveQueuedTrack(index, -1)}
                    aria-label={`Move ${track.title} up in queue`}
                  >
                    <MoveUp className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8"
                    disabled={index === state.upcoming.length - 1}
                    onClick={() => moveQueuedTrack(index, 1)}
                    aria-label={`Move ${track.title} down in queue`}
                  >
                    <MoveDown className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8 text-red-300 hover:text-red-200"
                    onClick={() => removeQueuedTrack(index)}
                    aria-label={`Remove ${track.title} from queue`}
                  >
                    <X className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
            ))}
            {state.upcoming.length === 0 && (
              <p className="rounded-xl border border-dashed border-white/10 px-4 py-8 text-center text-xs text-[#A1A1B5]">
                Your queue is empty. Add tracks from the feed, Discover, or a
                collection.
              </p>
            )}
          </div>

          <div className="mt-4 flex justify-between gap-2">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={state.upcoming.length === 0}
              onClick={() =>
                updateState((previous) => ({ ...previous, upcoming: [] }))
              }
            >
              <Trash2 className="h-3.5 w-3.5" />
              Clear queue
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setQueueOpen(false)}
            >
              Done
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </MusicPlayerContext.Provider>
  );
}
