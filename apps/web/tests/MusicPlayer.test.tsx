import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { TrackDto } from '@twotune/shared';
import { MusicPlayerProvider, useMusicPlayer } from '../src/components/player/MusicPlayer';
import { ToastProvider } from '../src/components/ui/toast';

const TRACKS: TrackDto[] = [
  {
    spotifyTrackId: '4uLU6hMCjMI75M1A2tKUQC',
    title: 'First Song',
    artists: [{ id: 'artist-1', name: 'Artist' }],
    primaryArtistName: 'Artist',
    albumId: 'album-1',
    albumName: 'Album',
    artworkUrl: null,
    durationMs: 200_000,
    explicit: false,
    spotifyUrl: 'https://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC',
    spotifyUri: 'spotify:track:4uLU6hMCjMI75M1A2tKUQC',
  },
  {
    spotifyTrackId: '11dFghVXANMlKmJXsNCbNl',
    title: 'Second Song',
    artists: [{ id: 'artist-1', name: 'Artist' }],
    primaryArtistName: 'Artist',
    albumId: 'album-2',
    albumName: 'Album',
    artworkUrl: null,
    durationMs: 210_000,
    explicit: false,
    spotifyUrl: 'https://open.spotify.com/track/11dFghVXANMlKmJXsNCbNl',
    spotifyUri: 'spotify:track:11dFghVXANMlKmJXsNCbNl',
  },
  {
    spotifyTrackId: '0VjIjW4GlUZAMYd2vXMi3b',
    title: 'Third Song',
    artists: [{ id: 'artist-1', name: 'Artist' }],
    primaryArtistName: 'Artist',
    albumId: 'album-3',
    albumName: 'Album',
    artworkUrl: null,
    durationMs: 220_000,
    explicit: false,
    spotifyUrl: 'https://open.spotify.com/track/0VjIjW4GlUZAMYd2vXMi3b',
    spotifyUri: 'spotify:track:0VjIjW4GlUZAMYd2vXMi3b',
  },
];

const FOURTH_TRACK: TrackDto = {
  ...TRACKS[2]!,
  spotifyTrackId: '5NV6Rdv1a3I2xwfVJd4HfB',
  title: 'Fourth Song',
  albumId: 'album-4',
  albumName: 'Album Four',
  spotifyUrl: 'https://open.spotify.com/track/5NV6Rdv1a3I2xwfVJd4HfB',
  spotifyUri: 'spotify:track:5NV6Rdv1a3I2xwfVJd4HfB',
};

const NEW_SEED_TRACK: TrackDto = {
  ...FOURTH_TRACK,
  title: 'New Radio Seed',
  artists: [{ id: 'artist-2', name: 'Second Artist' }],
  primaryArtistName: 'Second Artist',
};

const JAZZ_RADIO_TRACK: TrackDto = {
  ...TRACKS[1]!,
  spotifyTrackId: 'bbbbbbbbbbbbbbbbbbbbbb',
  title: 'Jazz Radio Song',
  artists: [{ id: 'jazz-artist', name: 'Jazz Artist' }],
  primaryArtistName: 'Jazz Artist',
  albumId: 'jazz-album',
  albumName: 'Jazz Album',
  spotifyUrl: 'https://open.spotify.com/track/bbbbbbbbbbbbbbbbbbbbbb',
  spotifyUri: 'spotify:track:bbbbbbbbbbbbbbbbbbbbbb',
};

function PlayerActions() {
  const { playNow, addToQueue, playNext, upcoming } = useMusicPlayer();
  return (
    <div>
      <button onClick={() => playNow(TRACKS[0]!)}>Play first</button>
      <button onClick={() => addToQueue(TRACKS[1]!)}>Queue second</button>
      <button onClick={() => playNext(TRACKS[2]!)}>Play third next</button>
      <output data-testid="upcoming">{upcoming.map((track) => track.title).join(',')}</output>
    </div>
  );
}

function RadioSessionActions() {
  const { playNow, upcoming, currentTrack, openQueue } = useMusicPlayer();
  return (
    <div>
      <button onClick={() => playNow(TRACKS[0]!)}>Start first radio</button>
      <button onClick={() => playNow(NEW_SEED_TRACK)}>Start new radio</button>
      <button onClick={openQueue}>Show radio details</button>
      <output data-testid="radio-current">{currentTrack?.title ?? ''}</output>
      <output data-testid="radio-upcoming">{upcoming.map((track) => track.title).join(',')}</output>
    </div>
  );
}

function JamActions() {
  const { openQueue, addToQueue, playNow, upcoming, currentTrack } = useMusicPlayer();
  return (
    <div>
      <button onClick={openQueue}>Open jam controls</button>
      <button onClick={() => addToQueue(TRACKS[0]!)}>Queue searched track</button>
      <button onClick={() => playNow(TRACKS[0]!)}>Play searched track</button>
      <output data-testid="jam-upcoming">{upcoming.map((track) => track.title).join(',')}</output>
      <output data-testid="jam-current">{currentTrack?.title ?? ''}</output>
    </div>
  );
}

describe('MusicPlayer', () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('keeps a personal editable queue and persists playback preferences', async () => {
    const stored = new Map<string, string>();
    let embedFrame: HTMLIFrameElement | null = null;
    let radioRequestCount = 0;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const path = String(input);
        const payload = path.startsWith('/api/spotify/radio?artistId=')
          ? {
              genres: ['indie pop'],
              items: radioRequestCount++ === 0 ? [TRACKS[2]] : [FOURTH_TRACK],
            }
          : { jam: null };
        return new Response(JSON.stringify(payload), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }),
    );
    let playbackUpdate:
      | ((event: { data?: { isPaused: boolean; duration: number; position: number } }) => void)
      | undefined;
    let playerReady:
      | ((event: { data?: { isPaused: boolean; duration: number; position: number } }) => void)
      | undefined;
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => stored.get(key) ?? null,
      setItem: (key: string, value: string) => stored.set(key, value),
      removeItem: (key: string) => stored.delete(key),
      clear: () => stored.clear(),
    });
    const controller = {
      loadEntity: vi.fn(),
      resume: vi.fn(),
      pause: vi.fn(),
      restart: vi.fn(),
      destroy: vi.fn(() => {
        if (embedFrame?.parentNode) embedFrame.parentNode.removeChild(embedFrame);
        embedFrame = null;
      }),
      addListener: vi.fn((event: string, listener: typeof playbackUpdate) => {
        if (event === 'ready') playerReady = listener;
        if (event === 'playback_update') playbackUpdate = listener;
      }),
    };

    render(
      <ToastProvider>
        <MusicPlayerProvider userId="user-one" spotifyConnected>
          <PlayerActions />
        </MusicPlayerProvider>
      </ToastProvider>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Play first' }));
    await waitFor(() => expect(window.onSpotifyIframeApiReady).toBeDefined());
    act(() => {
      window.onSpotifyIframeApiReady?.({
        createController: (element, options, callback) => {
          expect(options.url).toContain('/track/4uLU6hMCjMI75M1A2tKUQC');
          embedFrame = document.createElement('iframe');
          element.parentNode?.replaceChild(embedFrame, element);
          callback(controller);
        },
      });
    });
    await waitFor(() =>
      expect(document.querySelector('iframe')?.getAttribute('allow') ?? '').toContain(
        'encrypted-media',
      ),
    );

    await waitFor(() => expect(screen.getByText('Spotify player')).toBeInTheDocument());
    await waitFor(() => expect(screen.getByTestId('upcoming')).toHaveTextContent('Third Song'));
    expect(screen.getByLabelText('Music player')).toBeInTheDocument();
    expect(screen.getByRole('status', { name: 'Loading Spotify player' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Play next queued track' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Pause playback' })).not.toBeInTheDocument();
    expect(document.querySelector('iframe')?.parentElement?.parentElement).toHaveClass(
      'relative',
      'h-[152px]',
    );
    act(() => playerReady?.({}));
    await waitFor(() =>
      expect(screen.queryByRole('status', { name: 'Loading Spotify player' })).toBeNull(),
    );

    fireEvent.click(screen.getByRole('button', { name: 'Queue second' }));
    fireEvent.click(screen.getByRole('button', { name: 'Play third next' }));
    await waitFor(() => {
      expect(screen.getByTestId('upcoming')).toHaveTextContent('Fourth Song');
      expect(screen.getByTestId('upcoming')).toHaveTextContent('Second Song');
    });
    expect(radioRequestCount).toBe(2);

    fireEvent.click(screen.getByRole('button', { name: 'Open queue with 3 upcoming songs' }));
    expect(screen.getByText('indie pop')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Move Second Song up in queue' }));
    fireEvent.click(screen.getByRole('button', { name: 'Move Second Song up in queue' }));
    fireEvent.click(screen.getByRole('button', { name: 'Shuffle' }));
    fireEvent.click(screen.getByRole('button', { name: 'One' }));
    fireEvent.click(screen.getByRole('button', { name: 'Off' }));

    expect(screen.getByTestId('upcoming')).toHaveTextContent('Second Song,Third Song,Fourth Song');
    await waitFor(() => {
      const saved = JSON.parse(localStorage.getItem('twotune:music-player:user-one') ?? '{}');
      expect(saved.preferences.shuffle).toBe(true);
      expect(saved.upcoming.map((track: TrackDto) => track.title)).toEqual([
        'Second Song',
        'Third Song',
        'Fourth Song',
      ]);
    });

    expect(localStorage.getItem('twotune:music-player:user-two')).toBeNull();

    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(JSON.stringify({ genres: ['indie pop'], items: [TRACKS[2]] }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
      ),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Clear queue' }));
    act(() => {
      playbackUpdate?.({
        data: { isPaused: false, duration: 30_000, position: 10_000 },
      });
    });
    act(() => {
      playbackUpdate?.({
        data: { isPaused: false, duration: 30_000, position: 28_000 },
      });
      playbackUpdate?.({
        data: { isPaused: true, duration: 0, position: 0 },
      });
    });

    await waitFor(() => {
      expect(fetch).toHaveBeenCalledWith(
        '/api/spotify/radio?artistId=artist-1',
        expect.objectContaining({ credentials: 'include' }),
      );
      expect(controller.loadEntity).toHaveBeenCalledWith(
        expect.stringContaining('/track/0VjIjW4GlUZAMYd2vXMi3b'),
      );
    });
    expect(screen.getAllByText('Third Song')).toHaveLength(1);
    cleanup();
    expect(controller.destroy).toHaveBeenCalled();
    expect(embedFrame).toBeNull();
  });

  it('clears the previous queue and rebuilds radio from the newly selected song genres', async () => {
    const stored = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => stored.get(key) ?? null,
      setItem: (key: string, value: string) => stored.set(key, value),
      removeItem: (key: string) => stored.delete(key),
      clear: () => stored.clear(),
    });
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const path = String(input);
      if (path.startsWith('/api/spotify/radio?artistId=artist-1')) {
        return new Response(
          JSON.stringify({ genres: ['indie pop'], items: [TRACKS[1]!, TRACKS[2]!] }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (path.startsWith('/api/spotify/radio?artistId=artist-2')) {
        return new Response(
          JSON.stringify({ genres: ['jazz'], items: [JAZZ_RADIO_TRACK] }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(JSON.stringify({ jam: null }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });
    vi.stubGlobal('fetch', fetchMock);

    render(
      <ToastProvider>
        <MusicPlayerProvider userId="user-one" spotifyConnected>
          <RadioSessionActions />
        </MusicPlayerProvider>
      </ToastProvider>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Start first radio' }));
    await waitFor(() =>
      expect(screen.getByTestId('radio-upcoming')).toHaveTextContent(
        'Second Song,Third Song',
      ),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Start new radio' }));

    await waitFor(() => {
      expect(screen.getByTestId('radio-current')).toHaveTextContent('New Radio Seed');
      expect(screen.getByTestId('radio-upcoming')).toHaveTextContent('Jazz Radio Song');
      expect(screen.getByTestId('radio-upcoming')).not.toHaveTextContent('Second Song');
    });
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/spotify/radio?artistId=artist-2',
      expect.objectContaining({ credentials: 'include' }),
    );

    fireEvent.click(screen.getByRole('button', { name: 'Show radio details' }));
    await waitFor(() => expect(screen.getByText('jazz')).toBeInTheDocument());
  });

  it('lets the user choose a per-song genre when Spotify has no artist genres', async () => {
    const stored = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => stored.get(key) ?? null,
      setItem: (key: string, value: string) => stored.set(key, value),
      removeItem: (key: string) => stored.delete(key),
      clear: () => stored.clear(),
    });
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const path = String(input);
      if (path.startsWith('/api/spotify/radio?artistId=')) {
        const hasGenre = path.includes('&genres=');
        return new Response(
          JSON.stringify(
            hasGenre
              ? {
                  genres: ['alternative rock'],
                  items: [TRACKS[2]!],
                  needsGenreSelection: false,
                }
              : { genres: [], items: [], needsGenreSelection: true },
          ),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(JSON.stringify({ jam: null }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });
    vi.stubGlobal('fetch', fetchMock);

    render(
      <ToastProvider>
        <MusicPlayerProvider userId="user-one" spotifyConnected>
          <RadioSessionActions />
        </MusicPlayerProvider>
      </ToastProvider>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Start first radio' }));
    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/spotify/radio?artistId=artist-1',
        expect.objectContaining({ credentials: 'include' }),
      ),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Show radio details' }));

    expect(
      await screen.findByText(/Spotify didn’t provide genre tags for this artist/),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'alternative rock' }));

    await waitFor(() =>
      expect(screen.getByTestId('radio-upcoming')).toHaveTextContent('Third Song'),
    );
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/spotify/radio?artistId=artist-1&genres=alternative%20rock',
      expect.objectContaining({ credentials: 'include' }),
    );
    expect(screen.getByText('alternative rock')).toBeInTheDocument();
  });

  it('starts a group jam and shares searched tracks without requiring a share', async () => {
    const stored = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => stored.get(key) ?? null,
      setItem: (key: string, value: string) => stored.set(key, value),
      removeItem: (key: string) => stored.delete(key),
      clear: () => stored.clear(),
    });

    let jam: {
      spaceId: string;
      hostUserId: string;
      hostDisplayName: string;
      currentTrack: TrackDto | null;
      upcoming: TrackDto[];
      isPlaying: boolean;
      revision: number;
      updatedAt: string;
    } | null = null;
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const path = String(input);
      const method = init?.method ?? 'GET';
      if (path === '/api/jam' && method === 'GET') {
        return new Response(JSON.stringify({ jam }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (path.startsWith('/api/spotify/radio?artistId=')) {
        return new Response(JSON.stringify({ genres: ['indie pop'], items: [TRACKS[1]] }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (path === '/api/jam/start' && method === 'POST') {
        jam ??= {
          spaceId: 'space-one',
          hostUserId: 'user-one',
          hostDisplayName: 'Andrew',
          currentTrack: null,
          upcoming: [],
          isPlaying: false,
          revision: 0,
          updatedAt: new Date().toISOString(),
        };
        return new Response(JSON.stringify({ jam }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (path === '/api/jam/queue' && method === 'POST') {
        const payload = JSON.parse(String(init?.body)) as {
          track: TrackDto;
        };
        jam = {
          ...jam!,
          upcoming: [...jam!.upcoming, payload.track],
          revision: jam!.revision + 1,
        };
        return new Response(JSON.stringify({ jam }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (path === '/api/jam/playback' && method === 'POST') {
        const payload = JSON.parse(String(init?.body)) as {
          track: TrackDto;
          isPlaying: boolean;
        };
        jam = {
          ...jam!,
          currentTrack: payload.track,
          upcoming: jam!.upcoming.filter(
            (track) => track.spotifyTrackId !== payload.track.spotifyTrackId,
          ),
          isPlaying: payload.isPlaying,
          revision: jam!.revision + 1,
        };
        return new Response(JSON.stringify({ jam }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      throw new Error(`Unexpected request: ${method} ${path}`);
    });
    vi.stubGlobal('fetch', fetchMock);

    render(
      <ToastProvider>
        <MusicPlayerProvider userId="user-one" spaceId="space-one" spotifyConnected>
          <JamActions />
        </MusicPlayerProvider>
      </ToastProvider>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Open jam controls' }));
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Start group jam' })).toBeInTheDocument(),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Start group jam' }));
    await waitFor(() => expect(screen.getByText('Group jam is live')).toBeInTheDocument());

    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    fireEvent.click(screen.getByRole('button', { name: 'Queue searched track' }));
    await waitFor(() => expect(screen.getByTestId('jam-upcoming')).toHaveTextContent('First Song'));

    fireEvent.click(screen.getByRole('button', { name: 'Play searched track' }));
    await waitFor(() => expect(screen.getByTestId('jam-current')).toHaveTextContent('First Song'));
    await waitFor(() =>
      expect(screen.getByTestId('jam-upcoming')).toHaveTextContent('Second Song'),
    );
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/jam/queue',
      expect.objectContaining({ method: 'POST' }),
    );
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/jam/playback',
      expect.objectContaining({ method: 'POST' }),
    );
  });
});
