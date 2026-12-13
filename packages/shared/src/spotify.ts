export type ParsedSpotifyResource =
  | { kind: 'track'; id: string }
  | { kind: 'album'; id: string }
  | { kind: 'artist'; id: string };

const SPOTIFY_ID_REGEX = /^[A-Za-z0-9]{22}$/;

/**
 * Parses Spotify web URLs (including localized `/intl-xx/` prefixes and query params)
 * or `spotify:<kind>:<id>` URIs into a typed resource identifier.
 */
export function parseSpotifyResource(input: string): ParsedSpotifyResource | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  // Handle spotify:track:<id> URIs
  const uriMatch = /^spotify:(track|album|artist):([A-Za-z0-9]{22})$/i.exec(trimmed);
  if (uriMatch) {
    const kind = uriMatch[1]?.toLowerCase();
    const id = uriMatch[2];
    if ((kind === 'track' || kind === 'album' || kind === 'artist') && id) {
      return { kind, id };
    }
  }

  // Handle https://open.spotify.com/... URLs
  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    return null;
  }

  if (url.hostname !== 'open.spotify.com') {
    return null;
  }

  const segments = url.pathname
    .split('/')
    .filter(Boolean)
    .filter((seg) => !/^intl-[a-z]{2}(-[a-z0-9]+)?$/i.test(seg));

  if (segments.length < 2) return null;

  const [kind, id] = segments;
  if ((kind === 'track' || kind === 'album' || kind === 'artist') && id && SPOTIFY_ID_REGEX.test(id)) {
    return { kind, id };
  }

  return null;
}

export function parseSpotifyTrackId(input: string): string | null {
  const parsed = parseSpotifyResource(input);
  if (parsed?.kind === 'track') return parsed.id;
  if (SPOTIFY_ID_REGEX.test(input.trim())) return input.trim();
  return null;
}
