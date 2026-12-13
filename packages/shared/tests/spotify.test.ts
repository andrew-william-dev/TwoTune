import { describe, expect, it } from 'vitest';
import { spotifyRadioQuerySchema, spotifySearchQuerySchema } from '../src/schemas.js';
import { parseSpotifyResource, parseSpotifyTrackId } from '../src/spotify.js';

describe('spotifySearchQuerySchema', () => {
  it('rejects limits above Spotify’s current maximum', () => {
    expect(spotifySearchQuerySchema.safeParse({ q: 'indie', limit: 10 }).success).toBe(true);
    expect(spotifySearchQuerySchema.safeParse({ q: 'indie', limit: 11 }).success).toBe(false);
  });
});

describe('spotifyRadioQuerySchema', () => {
  it('validates the artist and optional selected-track IDs for dynamic radio', () => {
    expect(
      spotifyRadioQuerySchema.safeParse({
        artistId: '4uLU6hMCjMI75M1A2tKUQC',
      }).success,
    ).toBe(true);
    expect(
      spotifyRadioQuerySchema.safeParse({
        artistId: '4uLU6hMCjMI75M1A2tKUQC',
        spotifyTrackId: '11dFghVXANMlKmJXsNCbNl',
      }).success,
    ).toBe(true);
    expect(
      spotifyRadioQuerySchema.safeParse({
        artistId: '4uLU6hMCjMI75M1A2tKUQC',
        spotifyTrackId: 'short-id',
      }).success,
    ).toBe(false);
    expect(spotifyRadioQuerySchema.safeParse({ artistId: 'short-id' }).success).toBe(false);
  });
});

describe('parseSpotifyResource', () => {
  it('parses standard open.spotify.com track URLs with query parameters', () => {
    expect(
      parseSpotifyResource('https://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC?si=abc123'),
    ).toEqual({ kind: 'track', id: '4uLU6hMCjMI75M1A2tKUQC' });
  });

  it('parses localized open.spotify.com URLs', () => {
    expect(
      parseSpotifyResource('https://open.spotify.com/intl-en/album/1DFixLWuPkv3KT3TnV35m3'),
    ).toEqual({ kind: 'album', id: '1DFixLWuPkv3KT3TnV35m3' });
  });

  it('parses spotify: URIs', () => {
    expect(parseSpotifyResource('spotify:artist:2h93pZq0e7k5yf4dywlkpM')).toEqual({
      kind: 'artist',
      id: '2h93pZq0e7k5yf4dywlkpM',
    });
  });

  it('rejects non-Spotify URLs and malformed IDs', () => {
    expect(parseSpotifyResource('https://example.com/track/4uLU6hMCjMI75M1A2tKUQC')).toBeNull();
    expect(parseSpotifyResource('https://open.spotify.com/track/too-short')).toBeNull();
    expect(parseSpotifyTrackId('https://open.spotify.com/album/1DFixLWuPkv3KT3TnV35m3')).toBeNull();
  });
});
