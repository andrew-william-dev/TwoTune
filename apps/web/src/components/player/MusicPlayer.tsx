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
  Maximize2,
  Minimize2,
  MoveDown,
  MoveUp,
  Pause,
  Play,
  Radio,
  Repeat,
  Shuffle,
  SkipBack,
  SkipForward,
  Trash2,
  X,
} from 'lucide-react';
import type { JamSessionDto, TrackDto } from '@twotune/shared';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { apiFetch, ApiClientError } from '@/lib/api';
import { useToast } from '@/components/ui/toast';

type RepeatMode = 'off' | 'all' | 'one';

interface MusicPlayerPreferences {
  autoplayNext: boolean;
  autoFillQueue: boolean;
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
  isExpanded: boolean;
  isJamMode: boolean;
  isJamHost: boolean;
  jamSession: JamSessionDto | null;
  openQueue: () => void;
  startOrJoinJam: () => Promise<void>;
  leaveJam: () => Promise<void>;
  playNow: (track: TrackDto) => void;
  addToQueue: (track: TrackDto) => void;
  playNext: (track: TrackDto) => void;
}

const DEFAULT_PREFERENCES: MusicPlayerPreferences = {
  autoplayNext: true,
  autoFillQueue: true,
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
      upcoming: Array.isArray(data.upcoming) ? data.upcoming.filter(isTrack) : [],
      history: Array.isArray(data.history) ? data.history.filter(isTrack).slice(-20) : [],
      preferences: {
        autoplayNext:
          typeof rawPreferences.autoplayNext === 'boolean'
            ? rawPreferences.autoplayNext
            : DEFAULT_PREFERENCES.autoplayNext,
        autoFillQueue:
          typeof rawPreferences.autoFillQueue === 'boolean'
            ? rawPreferences.autoFillQueue
            : DEFAULT_PREFERENCES.autoFillQueue,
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
  spaceId,
  spotifyConnected = false,
  children,
}: {
  userId: string;
  spaceId?: string;
  spotifyConnected?: boolean;
  children: ReactNode;
}) {
  const storageKey = `twotune:music-player:${userId}`;
  const [state, setState] = useState<PlayerState>(() => loadPlayerState(storageKey));
  const stateRef = useRef(state);
  const controllerRef = useRef<SpotifyEmbedController | null>(null);
  const playerContainerRef = useRef<HTMLDivElement>(null);
  const endHandledForTrackRef = useRef<string | null>(null);
  const lastPlaybackUpdateRef = useRef<{
    trackId: string;
    duration: number;
    position: number;
  } | null>(null);
  const radioPrefillPromiseRef = useRef<{
    trackId: string;
    promise: Promise<TrackDto[]>;
  } | null>(null);
  const pendingResumeRef = useRef(false);
  const jamModeRef = useRef(false);
  const jamSessionRef = useRef<JamSessionDto | null>(null);
  const jamPlaybackSyncRef = useRef<{ target: boolean } | null>(null);
  const personalStateRef = useRef<PlayerState | null>(null);
  const personalWasPlayingRef = useRef(false);
  const jamPollErrorRef = useRef(false);
  const [apiError, setApiError] = useState<string | null>(null);
  const [embedReady, setEmbedReady] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [previewOnly, setPreviewOnly] = useState(false);
  const [playbackProgress, setPlaybackProgress] = useState({
    position: 0,
    duration: 0,
  });
  const [isExpanded, setIsExpanded] = useState(() => Boolean(state.currentTrack));
  const [isGenerating, setIsGenerating] = useState(false);
  const [queueOpen, setQueueOpen] = useState(false);
  const [jamMode, setJamModeState] = useState(false);
  const [jamSession, setJamSession] = useState<JamSessionDto | null>(null);
  const { pushToast } = useToast();

  const setJamMode = useCallback((enabled: boolean) => {
    jamModeRef.current = enabled;
    setJamModeState(enabled);
  }, []);

  const updateState = useCallback((update: (previous: PlayerState) => PlayerState) => {
    setState((previous) => {
      const next = update(previous);
      stateRef.current = next;
      return next;
    });
  }, []);

  useEffect(() => {
    if (jamMode) return;
    try {
      localStorage.setItem(storageKey, JSON.stringify(state));
    } catch (error) {
      console.error('Could not save the personal music queue.', error);
    }
  }, [jamMode, state, storageKey]);

  const selectTrack = useCallback(
    (track: TrackDto, resume: boolean) => {
      const controller = controllerRef.current;
      setIsExpanded(true);
      if (controller) {
        controller.loadEntity(createEmbedUrl(track));
        if (resume) controller.resume();
      }
      pendingResumeRef.current = resume && !controller;
      endHandledForTrackRef.current = null;
      lastPlaybackUpdateRef.current = null;
      setEmbedReady(false);
      setIsPlaying(resume);
      setPreviewOnly(false);
      setPlaybackProgress({ position: 0, duration: 0 });
      updateState((previous) => ({
        ...previous,
        currentTrack: track,
        upcoming: previous.upcoming.filter(
          (queued) => queued.spotifyTrackId !== track.spotifyTrackId,
        ),
        history:
          previous.currentTrack && previous.currentTrack.spotifyTrackId !== track.spotifyTrackId
            ? [...previous.history, previous.currentTrack].slice(-20)
            : previous.history,
      }));
      setApiError(null);
    },
    [updateState],
  );

  const applyJamSession = useCallback(
    (session: JamSessionDto) => {
      const previousSession = jamSessionRef.current;
      if (previousSession && session.revision <= previousSession.revision) return;

      const previousTrack = stateRef.current.currentTrack;
      const trackChanged = previousTrack?.spotifyTrackId !== session.currentTrack?.spotifyTrackId;
      if (trackChanged) {
        endHandledForTrackRef.current = null;
        lastPlaybackUpdateRef.current = null;
        jamPlaybackSyncRef.current = null;
        setEmbedReady(false);
        setPreviewOnly(false);
        setPlaybackProgress({ position: 0, duration: 0 });
        setApiError(null);
        if (session.currentTrack) {
          setIsExpanded(true);
          controllerRef.current?.loadEntity(createEmbedUrl(session.currentTrack));
          if (session.isPlaying) controllerRef.current?.resume();
          else controllerRef.current?.pause();
        } else {
          controllerRef.current?.pause();
        }
      } else if (previousSession?.isPlaying !== session.isPlaying) {
        if (session.isPlaying) controllerRef.current?.resume();
        else controllerRef.current?.pause();
      }

      jamSessionRef.current = session;
      setJamSession(session);
      setIsPlaying(session.isPlaying);
      updateState((previous) => ({
        ...previous,
        currentTrack: session.currentTrack,
        upcoming: session.upcoming,
        history:
          trackChanged && previous.currentTrack
            ? [...previous.history, previous.currentTrack].slice(-20)
            : previous.history,
      }));
    },
    [updateState],
  );

  const restorePersonalQueue = useCallback(() => {
    const previous = personalStateRef.current;
    jamSessionRef.current = null;
    jamPlaybackSyncRef.current = null;
    setJamSession(null);
    setJamMode(false);
    personalStateRef.current = null;
    const track = previous?.currentTrack ?? null;
    if (track) {
      setIsExpanded(true);
      controllerRef.current?.loadEntity(createEmbedUrl(track));
      if (personalWasPlayingRef.current) controllerRef.current?.resume();
      else controllerRef.current?.pause();
    } else {
      controllerRef.current?.pause();
    }
    setIsPlaying(Boolean(track && personalWasPlayingRef.current));
    endHandledForTrackRef.current = null;
    lastPlaybackUpdateRef.current = null;
    setEmbedReady(false);
    setPreviewOnly(false);
    setPlaybackProgress({ position: 0, duration: 0 });
    setApiError(null);
    if (previous) updateState(() => previous);
    personalWasPlayingRef.current = false;
  }, [setJamMode, updateState]);

  const startOrJoinJam = useCallback(async () => {
    if (!spaceId) {
      pushToast('A group space is required to start a jam.');
      return;
    }

    try {
      const { jam } = await apiFetch<{ jam: JamSessionDto | null }>('/api/jam/start', {
        method: 'POST',
      });
      if (!jam) throw new Error('The group jam could not be opened.');

      personalStateRef.current = stateRef.current;
      personalWasPlayingRef.current = isPlaying;
      jamSessionRef.current = null;
      jamPlaybackSyncRef.current = null;
      setJamMode(true);
      jamPollErrorRef.current = false;
      applyJamSession(jam);
    } catch (error) {
      console.error('Could not join the group jam.', error);
      pushToast(
        error instanceof ApiClientError
          ? error.message
          : 'Could not join the group jam. Try again.',
      );
    }
  }, [applyJamSession, isPlaying, pushToast, setJamMode, spaceId]);

  const leaveJam = useCallback(async () => {
    if (jamSessionRef.current?.hostUserId === userId) {
      try {
        await apiFetch<void>('/api/jam', { method: 'DELETE' });
      } catch (error) {
        console.error('Could not end the group jam.', error);
        pushToast(
          error instanceof ApiClientError
            ? error.message
            : 'Could not end the group jam. Try again.',
        );
        return;
      }
    }
    restorePersonalQueue();
  }, [pushToast, restorePersonalQueue, userId]);

  const refreshJam = useCallback(async () => {
    try {
      const { jam } = await apiFetch<{ jam: JamSessionDto | null }>('/api/jam');
      setJamSession(jam);
    } catch (error) {
      console.error('Could not check the group jam.', error);
      pushToast(error instanceof ApiClientError ? error.message : 'Could not check the group jam.');
    }
  }, [pushToast]);

  const updateJamPlayback = useCallback(
    async (track: TrackDto | undefined, playing: boolean) => {
      const response = await apiFetch<{ jam: JamSessionDto | null }>('/api/jam/playback', {
        method: 'POST',
        body: JSON.stringify({
          ...(track ? { track } : {}),
          isPlaying: playing,
        }),
      });
      if (!response.jam) throw new Error('The group jam is no longer active.');
      applyJamSession(response.jam);
    },
    [applyJamSession],
  );

  const queueJamTrack = useCallback(
    async (track: TrackDto, position: 'next' | 'end') => {
      const response = await apiFetch<{ jam: JamSessionDto | null }>('/api/jam/queue', {
        method: 'POST',
        body: JSON.stringify({ track, position }),
      });
      if (!response.jam) throw new Error('The group jam is no longer active.');
      applyJamSession(response.jam);
    },
    [applyJamSession],
  );

  const prefillRadioQueue = useCallback(
    (seedTrack: TrackDto): Promise<TrackDto[]> => {
      const inFlight = radioPrefillPromiseRef.current;
      if (inFlight) {
        return inFlight.trackId === seedTrack.spotifyTrackId
          ? inFlight.promise
          : inFlight.promise.then(() => prefillRadioQueue(seedTrack));
      }
      if (
        !spotifyConnected ||
        !stateRef.current.preferences.autoFillQueue ||
        (jamModeRef.current && jamSessionRef.current?.hostUserId !== userId)
      ) {
        return Promise.resolve([]);
      }

      const artistId = seedTrack.artists.find((artist) => artist.id)?.id;
      if (!artistId) {
        pushToast('Spotify could not identify an artist for this track.');
        return Promise.resolve([]);
      }

      setIsGenerating(true);
      const pending = (async () => {
        try {
          const { items } = await apiFetch<{ items: TrackDto[] }>(
            `/api/spotify/artists/${encodeURIComponent(artistId)}/tracks`,
          );
          const current = stateRef.current;
          if (current.currentTrack?.spotifyTrackId !== seedTrack.spotifyTrackId) {
            return [];
          }

          const excluded = new Set([
            seedTrack.spotifyTrackId,
            ...current.upcoming.map((track) => track.spotifyTrackId),
            ...current.history.map((track) => track.spotifyTrackId),
          ]);
          const candidates = items
            .filter((track) => !excluded.has(track.spotifyTrackId))
            .slice(0, 10);

          if (jamModeRef.current) {
            for (const track of candidates) {
              if (
                jamSessionRef.current?.hostUserId !== userId ||
                !jamModeRef.current ||
                stateRef.current.currentTrack?.spotifyTrackId !== seedTrack.spotifyTrackId
              ) {
                return [];
              }
              await queueJamTrack(track, 'end');
            }
            return candidates;
          }

          updateState((previous) => {
            const queued = new Set([
              previous.currentTrack?.spotifyTrackId,
              ...previous.upcoming.map((track) => track.spotifyTrackId),
            ]);
            const additions = candidates.filter((track) => !queued.has(track.spotifyTrackId));
            if (additions.length === 0) return previous;
            return {
              ...previous,
              upcoming: [...previous.upcoming, ...additions],
            };
          });
          return candidates;
        } catch (error) {
          console.error('Could not prefill the genre-radio queue.', error);
          pushToast(
            error instanceof ApiClientError
              ? error.message
              : 'Could not find more tracks for the radio queue.',
          );
          return [];
        } finally {
          setIsGenerating(false);
        }
      })();
      radioPrefillPromiseRef.current = {
        trackId: seedTrack.spotifyTrackId,
        promise: pending,
      };
      void pending.then(() => {
        if (radioPrefillPromiseRef.current?.promise === pending)
          radioPrefillPromiseRef.current = null;
      });
      return pending;
    },
    [pushToast, queueJamTrack, spotifyConnected, updateState, userId],
  );

  useEffect(() => {
    if (
      state.currentTrack &&
      (state.upcoming.length === 0 || state.upcoming.length === 2) &&
      state.preferences.autoFillQueue &&
      spotifyConnected &&
      (!jamMode || jamSession?.hostUserId === userId)
    ) {
      void prefillRadioQueue(state.currentTrack);
    }
  }, [
    jamMode,
    jamSession?.hostUserId,
    prefillRadioQueue,
    spotifyConnected,
    state.currentTrack,
    state.preferences.autoFillQueue,
    state.upcoming.length,
    userId,
  ]);

  useEffect(() => {
    if (!jamMode || !spaceId) return;
    let active = true;
    let syncInFlight = false;
    const syncJam = async () => {
      if (document.visibilityState !== 'visible' || syncInFlight) return;
      syncInFlight = true;
      try {
        const { jam } = await apiFetch<{ jam: JamSessionDto | null }>('/api/jam');
        if (!active) return;
        jamPollErrorRef.current = false;
        if (!jam) {
          pushToast('The group jam has ended.');
          restorePersonalQueue();
          return;
        }
        applyJamSession(jam);
      } catch (error) {
        if (!active || jamPollErrorRef.current) return;
        jamPollErrorRef.current = true;
        console.error('Could not sync the group jam.', error);
        pushToast(
          error instanceof ApiClientError ? error.message : 'Could not sync the group jam.',
        );
      } finally {
        syncInFlight = false;
      }
    };

    void syncJam();
    const intervalId = window.setInterval(() => void syncJam(), 1000);
    return () => {
      active = false;
      window.clearInterval(intervalId);
    };
  }, [applyJamSession, jamMode, pushToast, restorePersonalQueue, spaceId]);

  const generateRadioQueue = useCallback(
    async (seedTrack: TrackDto) => {
      if (!spotifyConnected) {
        pushToast('Connect Spotify to generate a genre-radio queue.');
        return;
      }

      const generatedTracks = await prefillRadioQueue(seedTrack);
      const current = stateRef.current;
      if (current.currentTrack?.spotifyTrackId !== seedTrack.spotifyTrackId) return;
      const available =
        current.upcoming.length > 0
          ? current.upcoming
          : generatedTracks.filter(
              (track) =>
                track.spotifyTrackId !== current.currentTrack?.spotifyTrackId &&
                !current.history.some(
                  (played) => played.spotifyTrackId === track.spotifyTrackId,
                ),
            );
      if (available.length === 0) {
        pushToast('No more tracks were found for the radio queue.');
        return;
      }

      const index = current.preferences.shuffle ? Math.floor(Math.random() * available.length) : 0;
      const nextTrack = available[index];
      if (!nextTrack) return;
      setIsExpanded(true);
      controllerRef.current?.loadEntity(createEmbedUrl(nextTrack));
      controllerRef.current?.resume();
      endHandledForTrackRef.current = null;
      lastPlaybackUpdateRef.current = null;
      setEmbedReady(false);
      setIsPlaying(true);
      setPreviewOnly(false);
      setPlaybackProgress({ position: 0, duration: 0 });
      setApiError(null);
      updateState((previous) => ({
        ...previous,
        currentTrack: nextTrack,
        upcoming: previous.upcoming.filter(
          (track) => track.spotifyTrackId !== nextTrack.spotifyTrackId,
        ),
        history: previous.currentTrack
          ? [...previous.history, previous.currentTrack].slice(-20)
          : previous.history,
      }));
    },
    [prefillRadioQueue, pushToast, spotifyConnected, updateState],
  );

  const advance = useCallback(
    (fromPlaybackEnd: boolean) => {
      if (jamModeRef.current) {
        if (jamSessionRef.current?.hostUserId !== userId) return;
        void apiFetch<{ jam: JamSessionDto | null }>('/api/jam/next', {
          method: 'POST',
        })
          .then(({ jam }) => {
            if (!jam) throw new Error('The group jam is no longer active.');
            applyJamSession(jam);
          })
          .catch((error: unknown) => {
            if (error instanceof ApiClientError && error.code === 'JAM_QUEUE_EMPTY') {
              if (fromPlaybackEnd) {
                const currentTrack = stateRef.current.currentTrack;
                if (
                  currentTrack &&
                  stateRef.current.preferences.autoFillQueue &&
                  spotifyConnected
                ) {
                  void prefillRadioQueue(currentTrack)
                    .then(async () => {
                      if (jamSessionRef.current?.upcoming.length) {
                        const { jam } = await apiFetch<{
                          jam: JamSessionDto | null;
                        }>('/api/jam/next', { method: 'POST' });
                        if (!jam) throw new Error('The group jam is no longer active.');
                        applyJamSession(jam);
                      } else {
                        await updateJamPlayback(undefined, false);
                      }
                    })
                    .catch((prefillError: unknown) => {
                      console.error('Could not continue the group-jam queue.', prefillError);
                      pushToast(
                        prefillError instanceof ApiClientError
                          ? prefillError.message
                          : 'Could not find more tracks for the group jam.',
                      );
                    });
                } else {
                  void updateJamPlayback(undefined, false).catch((updateError: unknown) => {
                    console.error('Could not pause the empty group jam.', updateError);
                  });
                }
              } else {
                pushToast('The group queue is empty.');
              }
              return;
            }
            console.error('Could not advance the group-jam queue.', error);
            pushToast(
              error instanceof ApiClientError
                ? error.message
                : 'Could not play the next group-jam track.',
            );
          });
        return;
      }

      const current = stateRef.current;
      if (fromPlaybackEnd && current.preferences.repeat === 'one') {
        endHandledForTrackRef.current = null;
        controllerRef.current?.restart();
        return;
      }

      if (current.upcoming.length === 0) {
        if (current.preferences.repeat === 'all' && current.currentTrack) {
          endHandledForTrackRef.current = null;
          controllerRef.current?.restart();
          return;
        }
        if (fromPlaybackEnd) {
          if (current.preferences.autoFillQueue && current.currentTrack) {
            void generateRadioQueue(current.currentTrack);
          } else {
            updateState((previous) => ({ ...previous, currentTrack: null }));
          }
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

      const remaining = current.upcoming.filter((_, itemIndex) => itemIndex !== index);
      const nextQueue =
        current.preferences.repeat === 'all' && current.currentTrack
          ? [...remaining, current.currentTrack]
          : remaining;

      setIsExpanded(true);
      if (controllerRef.current) {
        controllerRef.current.loadEntity(createEmbedUrl(nextTrack));
        controllerRef.current.resume();
      }
      endHandledForTrackRef.current = null;
      lastPlaybackUpdateRef.current = null;
      setEmbedReady(false);
      setPreviewOnly(false);
      setPlaybackProgress({ position: 0, duration: 0 });
      setApiError(null);
      updateState((previous) => ({
        ...previous,
        currentTrack: nextTrack,
        upcoming: nextQueue,
        history: previous.currentTrack
          ? [...previous.history, previous.currentTrack].slice(-20)
          : previous.history,
      }));
    },
    [
      applyJamSession,
      generateRadioQueue,
      prefillRadioQueue,
      pushToast,
      spotifyConnected,
      updateJamPlayback,
      updateState,
      userId,
    ],
  );

  useEffect(() => {
    const track = state.currentTrack;
    const container = playerContainerRef.current;
    if (!track && controllerRef.current) {
      controllerRef.current.destroy();
      controllerRef.current = null;
      setEmbedReady(false);
      return;
    }
    if (!track || !container || controllerRef.current) return;

    let active = true;
    const target = document.createElement('div');
    target.className = 'h-full w-full';
    container.appendChild(target);
    const ensureEncryptedMediaPermission = () => {
      const iframe = container.querySelector('iframe');
      if (!iframe) return;

      const permissions = (iframe.getAttribute('allow') ?? '')
        .split(';')
        .map((permission) => permission.trim())
        .filter(Boolean);
      if (permissions.some((permission) => permission.split(/\s+/)[0] === 'encrypted-media')) {
        return;
      }
      iframe.setAttribute('allow', [...permissions, 'encrypted-media'].join('; '));
    };
    const iframeObserver = new MutationObserver(ensureEncryptedMediaPermission);
    iframeObserver.observe(container, { childList: true, subtree: true });
    void loadSpotifyIframeApi()
      .then((api) => {
        if (!active || controllerRef.current) return;
        api.createController(
          target,
          { url: createEmbedUrl(track), width: '100%', height: '152' },
          (controller) => {
            if (!active) {
              controller.destroy();
              return;
            }
            ensureEncryptedMediaPermission();
            controllerRef.current = controller;
            controller.addListener('ready', () => {
              ensureEncryptedMediaPermission();
              setEmbedReady(true);
              if (pendingResumeRef.current) {
                controller.resume();
                pendingResumeRef.current = false;
              } else if (
                jamModeRef.current &&
                jamSessionRef.current?.currentTrack?.spotifyTrackId === track.spotifyTrackId &&
                jamSessionRef.current.isPlaying
              ) {
                controller.resume();
              }
            });
            controller.addListener('playback_update', (event) => {
              const playback = event.data;
              if (!playback) return;
              setEmbedReady(true);
              setIsPlaying(!playback.isPaused);
              const current = stateRef.current;
              const currentJam = jamSessionRef.current;
              const hostPlayback = !playback.isPaused;
              if (
                jamModeRef.current &&
                currentJam?.hostUserId === userId &&
                current.currentTrack &&
                currentJam.currentTrack &&
                current.currentTrack.spotifyTrackId ===
                  currentJam.currentTrack.spotifyTrackId &&
                currentJam.isPlaying !== hostPlayback &&
                jamPlaybackSyncRef.current?.target !== hostPlayback
              ) {
                jamPlaybackSyncRef.current = { target: hostPlayback };
                void updateJamPlayback(undefined, hostPlayback)
                  .then(() => {
                    if (jamPlaybackSyncRef.current?.target === hostPlayback) {
                      jamPlaybackSyncRef.current = null;
                    }
                  })
                  .catch((error: unknown) => {
                    console.error('Could not sync Spotify playback to the group jam.', error);
                    pushToast(
                      error instanceof ApiClientError
                        ? error.message
                        : 'Could not sync playback with the group jam.',
                    );
                  });
              }
              setPlaybackProgress({
                position: playback.position,
                duration: playback.duration,
              });
              setPreviewOnly(
                Boolean(
                  current.currentTrack &&
                  playback.duration > 0 &&
                  playback.duration < current.currentTrack.durationMs - 5000,
                ),
              );
              const trackId = current.currentTrack?.spotifyTrackId;
              const previousPlayback = lastPlaybackUpdateRef.current;
              const resetAtEnd =
                Boolean(trackId) &&
                previousPlayback !== null &&
                previousPlayback.trackId === trackId &&
                previousPlayback.duration > 0 &&
                previousPlayback.position >= previousPlayback.duration - 3500 &&
                playback.isPaused &&
                playback.position < previousPlayback.position - 1000;
              const reachedEnd =
                (playback.isPaused &&
                  playback.duration > 0 &&
                  playback.position >= playback.duration - 1200) ||
                resetAtEnd;
              if (trackId) {
                lastPlaybackUpdateRef.current = {
                  trackId,
                  duration: playback.duration,
                  position: playback.position,
                };
              }
              if (!reachedEnd || !trackId || endHandledForTrackRef.current === trackId) {
                return;
              }

              endHandledForTrackRef.current = trackId;
              if (current.preferences.autoplayNext) {
                advance(true);
              } else if (jamModeRef.current && jamSessionRef.current?.hostUserId === userId) {
                void updateJamPlayback(undefined, false).catch((error: unknown) => {
                  console.error('Could not pause the ended group jam.', error);
                });
              }
            });
          },
        );
      })
      .catch((error: unknown) => {
        iframeObserver.disconnect();
        if (active) {
          const message =
            error instanceof Error ? error.message : 'Could not load the Spotify player.';
          setApiError(message);
          container.replaceChildren();
        }
      });

    return () => {
      active = false;
      iframeObserver.disconnect();
      if (target.parentNode === container) target.remove();
    };
  }, [advance, pushToast, state.currentTrack, updateJamPlayback, userId]);

  useEffect(
    () => () => {
      controllerRef.current?.destroy();
      controllerRef.current = null;
    },
    [],
  );

  const playNow = useCallback(
    (track: TrackDto) => {
      if (!jamModeRef.current) {
        selectTrack(track, true);
        return;
      }

      if (jamSessionRef.current?.hostUserId !== userId) {
        if (jamSessionRef.current?.currentTrack?.spotifyTrackId === track.spotifyTrackId) {
          pushToast('That song is already playing for the group.');
          return;
        }
        void queueJamTrack(track, 'next')
          .then(() => pushToast('Added to the group queue. The host controls playback.'))
          .catch((error: unknown) => {
            console.error('Could not queue a track for the group jam.', error);
            pushToast(
              error instanceof ApiClientError
                ? error.message
                : 'Could not add that track to the group queue.',
            );
          });
        return;
      }

      void updateJamPlayback(track, true).catch((error: unknown) => {
        console.error('Could not start the group-jam track.', error);
        pushToast(
          error instanceof ApiClientError
            ? error.message
            : 'Could not start this track for the group.',
        );
      });
    },
    [pushToast, queueJamTrack, selectTrack, updateJamPlayback, userId],
  );

  const addToQueue = useCallback(
    (track: TrackDto) => {
      const current = stateRef.current;
      if (
        current.currentTrack?.spotifyTrackId === track.spotifyTrackId ||
        current.upcoming.some((queued) => queued.spotifyTrackId === track.spotifyTrackId)
      ) {
        pushToast(
          jamModeRef.current
            ? 'That song is already in the group queue.'
            : 'That song is already in your queue.',
        );
        return;
      }
      if (jamModeRef.current) {
        void queueJamTrack(track, 'end')
          .then(() => pushToast('Added to the group queue.'))
          .catch((error: unknown) => {
            console.error('Could not add a track to the group queue.', error);
            pushToast(
              error instanceof ApiClientError
                ? error.message
                : 'Could not add that track to the group queue.',
            );
          });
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
    [pushToast, queueJamTrack, selectTrack, updateState],
  );

  const playNext = useCallback(
    (track: TrackDto) => {
      const current = stateRef.current;
      if (current.currentTrack?.spotifyTrackId === track.spotifyTrackId) {
        pushToast('That song is already playing.');
        return;
      }
      if (jamModeRef.current) {
        void queueJamTrack(track, 'next')
          .then(() => pushToast('Queued to play next in the group jam.'))
          .catch((error: unknown) => {
            console.error('Could not prioritize a group-jam track.', error);
            pushToast(
              error instanceof ApiClientError
                ? error.message
                : 'Could not prioritize that track in the group queue.',
            );
          });
        return;
      }
      if (!current.currentTrack) {
        selectTrack(track, false);
        pushToast('Added as the first song in your queue.');
        return;
      }
      updateState((previous) => ({
        ...previous,
        upcoming: [
          track,
          ...previous.upcoming.filter((queued) => queued.spotifyTrackId !== track.spotifyTrackId),
        ],
      }));
      pushToast('Queued to play next.');
    },
    [pushToast, queueJamTrack, selectTrack, updateState],
  );

  const setPreference = useCallback(
    <K extends keyof MusicPlayerPreferences>(key: K, value: MusicPlayerPreferences[K]) => {
      updateState((previous) => ({
        ...previous,
        preferences: { ...previous.preferences, [key]: value },
      }));
    },
    [updateState],
  );

  const playPrevious = () => {
    const previousTrack = stateRef.current.history.at(-1);
    if (jamModeRef.current) {
      if (jamSessionRef.current?.hostUserId !== userId) {
        pushToast('Only the group-jam host can change playback.');
        return;
      }
      if (previousTrack) {
        void updateJamPlayback(previousTrack, true).catch((error: unknown) => {
          console.error('Could not play the previous group-jam track.', error);
          pushToast(
            error instanceof ApiClientError
              ? error.message
              : 'Could not change the group-jam track.',
          );
        });
      }
      return;
    }
    if (!previousTrack) {
      controllerRef.current?.restart();
      return;
    }
    controllerRef.current?.loadEntity(createEmbedUrl(previousTrack));
    controllerRef.current?.resume();
    setIsPlaying(true);
    endHandledForTrackRef.current = null;
    lastPlaybackUpdateRef.current = null;
    setEmbedReady(false);
    setPreviewOnly(false);
    setPlaybackProgress({ position: 0, duration: 0 });
    setApiError(null);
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
      if (destination < 0 || destination >= previous.upcoming.length) return previous;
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

  const togglePlayback = () => {
    if (jamModeRef.current) {
      if (jamSessionRef.current?.hostUserId !== userId) {
        pushToast('Only the group-jam host can change playback.');
        return;
      }
      const playing = !isPlaying;
      void updateJamPlayback(undefined, playing).catch((error: unknown) => {
        console.error('Could not update group-jam playback.', error);
        pushToast(
          error instanceof ApiClientError ? error.message : 'Could not update group playback.',
        );
      });
      return;
    }

    if (isPlaying) {
      controllerRef.current?.pause();
      setIsPlaying(false);
    } else {
      controllerRef.current?.resume();
      setIsPlaying(true);
    }
  };

  const openQueue = useCallback(() => setQueueOpen(true), []);
  const isJamHost = jamMode && jamSession?.hostUserId === userId;
  const progressPercent =
    playbackProgress.duration > 0
      ? Math.min(100, (playbackProgress.position / playbackProgress.duration) * 100)
      : 0;
  const queueButtonLabel = jamMode
    ? `Open group jam queue with ${state.upcoming.length} upcoming songs`
    : `Open queue with ${state.upcoming.length} upcoming songs`;

  const contextValue = useMemo<MusicPlayerContextValue>(
    () => ({
      currentTrack: state.currentTrack,
      upcoming: state.upcoming,
      preferences: state.preferences,
      isExpanded,
      isJamMode: jamMode,
      isJamHost,
      jamSession,
      openQueue,
      startOrJoinJam,
      leaveJam,
      playNow,
      addToQueue,
      playNext,
    }),
    [
      addToQueue,
      isExpanded,
      isJamHost,
      jamMode,
      jamSession,
      leaveJam,
      openQueue,
      playNext,
      playNow,
      startOrJoinJam,
      state,
    ],
  );

  useEffect(() => {
    if (queueOpen && !jamMode) void refreshJam();
  }, [jamMode, queueOpen, refreshJam]);

  return (
    <MusicPlayerContext.Provider value={contextValue}>
      {children}
      {(state.currentTrack || jamMode) && (
        <aside
          className="fixed inset-x-0 bottom-[calc(4rem+env(safe-area-inset-bottom))] z-40 md:bottom-0 md:left-64 md:right-0"
          aria-label="Music player"
        >
          <Card className="relative w-full overflow-hidden rounded-none border-x-0 border-b-0 border-t-white/10 bg-[#181818] px-3 py-2 shadow-2xl shadow-black/50 md:px-4 md:py-3">
            <div className="grid min-h-12 grid-cols-[minmax(0,1fr)_auto] items-center gap-2 md:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
              <div className="flex min-w-0 items-center gap-2.5">
                {state.currentTrack?.artworkUrl && (
                  <img
                    src={state.currentTrack.artworkUrl}
                    alt=""
                    className="h-10 w-10 shrink-0 rounded-md object-cover"
                  />
                )}
                <div className="min-w-0">
                  <p className="truncate text-xs font-semibold">
                    {state.currentTrack?.title ?? 'Group jam is ready'}
                  </p>
                  <p className="truncate text-[11px] text-[#A1A1B5]">
                    {jamMode
                      ? isJamHost
                        ? 'Group jam · You’re hosting'
                        : jamSession?.currentTrack
                          ? `Group jam · ${jamSession.hostDisplayName} is playing`
                          : `Group jam · ${jamSession?.hostDisplayName ?? 'Host'} is hosting`
                      : (state.currentTrack?.artists.map((artist) => artist.name).join(', ') ?? '')}
                    {state.currentTrack && isGenerating
                      ? ' · Finding more tracks…'
                      : state.currentTrack && !embedReady && !apiError
                        ? ' · Loading player…'
                        : ''}
                  </p>
                  {previewOnly && state.currentTrack && (
                    <p className="truncate text-[10px] text-amber-300">
                      Preview only ·{' '}
                      <a
                        href={state.currentTrack.spotifyUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="underline"
                      >
                        Open in Spotify
                      </a>
                    </p>
                  )}
                  {state.currentTrack && apiError && (
                    <p className="truncate text-[10px] text-amber-200" role="alert">
                      {apiError}{' '}
                      <a
                        href={state.currentTrack.spotifyUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="underline"
                      >
                        Open in Spotify
                      </a>
                    </p>
                  )}
                </div>
              </div>
              {state.currentTrack && (
                <div className="flex items-center justify-end gap-0.5 md:justify-center md:gap-1">
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="hidden h-9 w-9 sm:inline-flex"
                    onClick={playPrevious}
                    disabled={jamMode && !isJamHost}
                    aria-label="Play previous song"
                  >
                    <SkipBack className="h-4 w-4" />
                  </Button>
                  <Button
                    type="button"
                    variant="secondary"
                    size="icon"
                    className="h-9 w-9 rounded-full"
                    disabled={!embedReady || (jamMode && !isJamHost)}
                    onClick={togglePlayback}
                    aria-label={isPlaying ? 'Pause playback' : 'Resume playback'}
                  >
                    {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-9 w-9"
                    disabled={jamMode && !isJamHost}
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
                    aria-label={queueButtonLabel}
                  >
                    <span className="relative">
                      <ListMusic className="h-4 w-4" />
                      <span className="absolute -right-2 -top-2 min-w-4 rounded-full bg-violet-500 px-1 text-[9px] leading-4 text-white">
                        {state.upcoming.length}
                      </span>
                    </span>
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-9 w-9"
                    onClick={() => setIsExpanded((expanded) => !expanded)}
                    aria-label={isExpanded ? 'Collapse player' : 'Expand player'}
                  >
                    {isExpanded ? (
                      <Minimize2 className="h-4 w-4" />
                    ) : (
                      <Maximize2 className="h-4 w-4" />
                    )}
                  </Button>
                </div>
              )}
              <div className="hidden min-w-0 items-center justify-end gap-3 md:flex">
                {jamMode && (
                  <span className="truncate text-xs text-[#A1A1B5]">
                    {isJamHost
                      ? 'Group jam · You’re hosting'
                      : `Group jam · ${jamSession?.hostDisplayName ?? 'Host'}`}
                  </span>
                )}
              </div>
              {jamMode && !state.currentTrack && (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => setQueueOpen(true)}
                  aria-label={queueButtonLabel}
                >
                  <ListMusic className="h-4 w-4" />
                  Queue
                </Button>
              )}
            </div>
            {state.currentTrack && playbackProgress.duration > 0 && (
              <div
                role="progressbar"
                aria-label="Playback progress"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(progressPercent)}
                className="absolute inset-x-0 bottom-0 h-[3px] overflow-hidden bg-white/10"
              >
                <div
                  className="h-full bg-emerald-500 transition-[width] duration-300"
                  style={{ width: `${progressPercent}%` }}
                />
              </div>
            )}
            {state.currentTrack && (
              <div
                className={
                  isExpanded
                    ? 'relative mt-2 h-[152px] w-full overflow-hidden rounded-xl bg-[#0F0F17]'
                    : 'absolute left-[-10000px] top-0 h-[152px] w-[280px] overflow-hidden'
                }
              >
                <div
                  ref={playerContainerRef}
                  aria-hidden={!isExpanded}
                  className="h-full w-full"
                />
                {isExpanded && !embedReady && !apiError && (
                  <div
                    role="status"
                    aria-label="Loading Spotify player"
                    className="absolute inset-0 flex items-center gap-4 bg-[#121212] p-5"
                  >
                    <Skeleton className="h-20 w-20 shrink-0 rounded-lg" />
                    <div className="flex-1 space-y-3">
                      <Skeleton className="h-3 w-1/3" />
                      <Skeleton className="h-3 w-2/3" />
                      <Skeleton className="h-3 w-1/2" />
                    </div>
                    <Skeleton className="h-9 w-9 shrink-0 rounded-full" />
                  </div>
                )}
              </div>
            )}
          </Card>
        </aside>
      )}

      <Dialog open={queueOpen} onOpenChange={setQueueOpen}>
        <DialogContent
          title={jamMode ? 'Group Jam' : 'Your Queue'}
          description={
            jamMode
              ? 'The current track and queue are shared with everyone in your TwoTune group.'
              : 'Your queue and playback preferences are private to your account on this device.'
          }
          className="sm:bottom-0 sm:left-auto sm:right-0 sm:top-0 sm:h-screen sm:max-h-screen sm:w-[420px] sm:max-w-[calc(100vw-16rem)] sm:translate-x-0 sm:translate-y-0 sm:rounded-l-2xl sm:rounded-r-none sm:border-l sm:p-5 sm:pb-6"
        >
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-violet-500/25 bg-violet-500/10 p-3">
            <div className="flex items-start gap-2">
              <Radio className="mt-0.5 h-4 w-4 shrink-0 text-violet-300" />
              <div>
                <p className="text-sm font-semibold">
                  {jamMode ? 'Group jam is live' : 'Jam with your group'}
                </p>
                <p className="mt-0.5 text-xs text-[#A1A1B5]">
                  {jamMode
                    ? isJamHost
                      ? 'You control playback. Everyone can add searched songs to this queue.'
                      : `${jamSession?.hostDisplayName ?? 'The host'} controls playback. You can add or prioritize songs.`
                    : jamSession
                      ? `${jamSession.hostDisplayName} has an active jam. Join to share playback and queue songs.`
                      : 'Start a shared player and queue songs together.'}
                </p>
              </div>
            </div>
            <Button
              type="button"
              size="sm"
              variant={jamMode ? 'secondary' : 'default'}
              onClick={() => void (jamMode ? leaveJam() : startOrJoinJam())}
            >
              {jamMode
                ? isJamHost
                  ? 'End group jam'
                  : 'Leave group jam'
                : jamSession
                  ? 'Join group jam'
                  : 'Start group jam'}
            </Button>
          </div>

          <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Button
              type="button"
              variant={state.preferences.shuffle ? 'default' : 'secondary'}
              size="sm"
              aria-pressed={state.preferences.shuffle}
              disabled={jamMode}
              onClick={() => setPreference('shuffle', !state.preferences.shuffle)}
            >
              <Shuffle className="h-3.5 w-3.5" />
              Shuffle
            </Button>
            <Button
              type="button"
              variant={state.preferences.autoplayNext ? 'default' : 'secondary'}
              size="sm"
              aria-pressed={state.preferences.autoplayNext}
              disabled={jamMode && !isJamHost}
              onClick={() => setPreference('autoplayNext', !state.preferences.autoplayNext)}
            >
              <Play className="h-3.5 w-3.5" />
              Auto-next
            </Button>
            <Button
              type="button"
              variant={state.preferences.autoFillQueue ? 'default' : 'secondary'}
              size="sm"
              aria-pressed={state.preferences.autoFillQueue}
              disabled={!spotifyConnected || (jamMode && !isJamHost)}
              title={
                jamMode
                  ? isJamHost
                    ? 'Keep the shared queue stocked with tracks in the current artist’s genres'
                    : 'Only the group-jam host can control automatic queue filling'
                  : spotifyConnected
                    ? 'Keep the queue stocked with tracks in the current artist’s genres'
                    : 'Connect Spotify to generate a genre-radio queue'
              }
              onClick={() => setPreference('autoFillQueue', !state.preferences.autoFillQueue)}
            >
              <ListMusic className="h-3.5 w-3.5" />
              Genre radio
            </Button>
            <div className="col-span-2 flex items-center gap-2 rounded-lg border border-white/10 bg-[#0F0F17] px-3 py-2">
              <Repeat className="h-3.5 w-3.5 shrink-0 text-[#D7D7E5]" />
              <span className="text-xs text-[#D7D7E5]">Repeat</span>
              <div role="group" aria-label="Repeat mode" className="ml-auto flex gap-1">
                {(
                  [
                    { value: 'off', label: 'Off' },
                    { value: 'all', label: 'Queue' },
                    { value: 'one', label: 'One' },
                  ] as const
                ).map((mode) => (
                  <Button
                    key={mode.value}
                    type="button"
                    size="sm"
                    className="h-8 px-2.5"
                    variant={state.preferences.repeat === mode.value ? 'default' : 'ghost'}
                    aria-pressed={state.preferences.repeat === mode.value}
                    disabled={jamMode}
                    onClick={() => setPreference('repeat', mode.value)}
                  >
                    {mode.label}
                  </Button>
                ))}
              </div>
            </div>
          </div>
          {!spotifyConnected && !jamMode && (
            <p className="mt-2 text-xs text-[#A1A1B5]">
              Connect Spotify to keep your queue stocked with tracks from the current artist’s
              genres.
            </p>
          )}

          <div className="max-h-[45vh] space-y-2 overflow-y-auto">
            {state.currentTrack && (
              <div className="rounded-xl border border-violet-500/25 bg-violet-500/10 p-3">
                <p className="text-[10px] font-semibold uppercase tracking-wide text-violet-300">
                  Now playing
                </p>
                <p className="mt-1 truncate text-sm font-semibold">{state.currentTrack.title}</p>
                <p className="truncate text-xs text-[#A1A1B5]">
                  {state.currentTrack.artists.map((artist) => artist.name).join(', ')}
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
                  <p className="truncate text-xs font-semibold">{track.title}</p>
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
                    disabled={jamMode || index === 0}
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
                    disabled={jamMode || index === state.upcoming.length - 1}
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
                    disabled={jamMode}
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
                {jamMode
                  ? 'The group queue is empty. Search Spotify to add a song for everyone.'
                  : 'Your queue is empty. Add tracks from the feed, Discover, or a collection.'}
              </p>
            )}
          </div>

          <div className="mt-4 flex justify-between gap-2">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={state.upcoming.length === 0 || (jamMode && !isJamHost)}
              onClick={() => {
                if (!jamMode) {
                  updateState((previous) => ({ ...previous, upcoming: [] }));
                  return;
                }
                void apiFetch<{ jam: JamSessionDto | null }>('/api/jam/queue', {
                  method: 'DELETE',
                })
                  .then(({ jam }) => {
                    if (!jam) throw new Error('The group jam is no longer active.');
                    applyJamSession(jam);
                  })
                  .catch((error: unknown) => {
                    console.error('Could not clear the group queue.', error);
                    pushToast(
                      error instanceof ApiClientError
                        ? error.message
                        : 'Could not clear the group queue.',
                    );
                  });
              }}
            >
              <Trash2 className="h-3.5 w-3.5" />
              Clear queue
            </Button>
            <Button type="button" variant="secondary" size="sm" onClick={() => setQueueOpen(false)}>
              Done
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </MusicPlayerContext.Provider>
  );
}
