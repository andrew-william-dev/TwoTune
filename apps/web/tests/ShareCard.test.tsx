import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import type { ShareCardDto } from '@twotune/shared';
import { ShareCard } from '../src/components/feed/ShareCard';
import { MusicPlayerProvider } from '../src/components/player/MusicPlayer';
import { ToastProvider } from '../src/components/ui/toast';

const SAMPLE_SHARE: ShareCardDto = {
  id: 'share-1',
  note: 'BRO YOU NEED TO LISTEN TO THIS.',
  createdAt: new Date().toISOString(),
  sharedBy: {
    id: 'u1',
    displayName: 'Andrew',
    avatarColor: 'purple',
  },
  track: {
    spotifyTrackId: '4uLU6hMCjMI75M1A2tKUQC',
    title: 'Nights',
    artists: [{ id: 'a1', name: 'Frank Ocean' }],
    primaryArtistName: 'Frank Ocean',
    albumId: 'alb1',
    albumName: 'Blonde',
    artworkUrl: null,
    durationMs: 307151,
    explicit: true,
    spotifyUrl: 'https://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC',
    spotifyUri: 'spotify:track:4uLU6hMCjMI75M1A2tKUQC',
  },
  reactions: [{ emoji: '🔥', count: 1, userIds: ['u2'], reactedByMe: false }],
  commentCount: 2,
  collections: [{ id: 'c1', title: 'Late-night music', emoji: '🌙' }],
};

describe('ShareCard', () => {
  it('renders track title, personal message, Spotify deep link, reactions, and collections', () => {
    const queryClient = new QueryClient();
    render(
      <QueryClientProvider client={queryClient}>
        <ToastProvider>
          <MemoryRouter>
            <MusicPlayerProvider userId="share-card-test">
              <ShareCard share={SAMPLE_SHARE} />
            </MusicPlayerProvider>
          </MemoryRouter>
        </ToastProvider>
      </QueryClientProvider>,
    );

    expect(screen.getByText('Nights')).toBeInTheDocument();
    expect(
      screen.getByText('BRO YOU NEED TO LISTEN TO THIS.'),
    ).toBeInTheDocument();
    expect(screen.getByText('Frank Ocean')).toBeInTheDocument();
    expect(screen.getByText('Late-night music')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /spotify/i })).toHaveAttribute(
      'href',
      'https://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC',
    );
  });
});
