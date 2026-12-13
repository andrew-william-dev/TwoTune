import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { TrackDto } from '@twotune/shared';
import {
  MusicPlayerProvider,
  useMusicPlayer,
} from '../src/components/player/MusicPlayer';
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

function PlayerActions() {
  const { playNow, addToQueue, playNext, upcoming } = useMusicPlayer();
  return (
    <div>
      <button onClick={() => playNow(TRACKS[0]!)}>Play first</button>
      <button onClick={() => addToQueue(TRACKS[1]!)}>Queue second</button>
      <button onClick={() => playNext(TRACKS[2]!)}>Play third next</button>
      <output data-testid="upcoming">
        {upcoming.map((track) => track.title).join(',')}
      </output>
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
      destroy: vi.fn(),
      addListener: vi.fn((event, listener) => {
        if (event === 'ready') listener({});
      }),
    };

    render(
      <ToastProvider>
        <MusicPlayerProvider userId="user-one">
          <PlayerActions />
        </MusicPlayerProvider>
      </ToastProvider>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Play first' }));
    await waitFor(() => expect(window.onSpotifyIframeApiReady).toBeDefined());
    act(() => {
      window.onSpotifyIframeApiReady?.({
        createController: (_element, options, callback) => {
          expect(options.url).toContain('/track/4uLU6hMCjMI75M1A2tKUQC');
          callback(controller);
        },
      });
    });

    await waitFor(() =>
      expect(screen.getByText('First Song')).toBeInTheDocument(),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Queue second' }));
    fireEvent.click(screen.getByRole('button', { name: 'Play third next' }));
    expect(screen.getByTestId('upcoming')).toHaveTextContent(
      'Third Song,Second Song',
    );

    fireEvent.click(
      screen.getByRole('button', { name: 'Open queue with 2 upcoming songs' }),
    );
    fireEvent.click(
      screen.getByRole('button', { name: 'Move Second Song up in queue' }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Shuffle' }));

    expect(screen.getByTestId('upcoming')).toHaveTextContent(
      'Second Song,Third Song',
    );
    await waitFor(() => {
      const saved = JSON.parse(
        localStorage.getItem('twotune:music-player:user-one') ?? '{}',
      );
      expect(saved.preferences.shuffle).toBe(true);
      expect(saved.upcoming.map((track: TrackDto) => track.title)).toEqual([
        'Second Song',
        'Third Song',
      ]);
    });

    expect(localStorage.getItem('twotune:music-player:user-two')).toBeNull();
  });
});
