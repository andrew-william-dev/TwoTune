import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowLeft,
  ChevronRight,
  Disc,
  Link2,
  ListPlus,
  Music,
  Play,
  Search,
  Send,
  SkipForward,
  UserCheck,
} from 'lucide-react';
import {
  parseSpotifyResource,
  type AlbumSearchDto,
  type ArtistSearchDto,
  type TrackDto,
} from '@twotune/shared';
import { Button } from '@/components/ui/button';
import { useMusicPlayer } from '@/components/player/MusicPlayer';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { apiFetch, ApiClientError } from '@/lib/api';
import { cn, formatDuration } from '@/lib/utils';

type SearchTab = 'track' | 'artist' | 'album';

export function DiscoverPage({
  spotifyConnected,
  onSelectTrackToShare,
}: {
  spotifyConnected: boolean;
  onSelectTrackToShare: (track: TrackDto) => void;
}) {
  const {
    playNow,
    addToQueue,
    playNext,
    isJamMode,
    isJamHost,
  } = useMusicPlayer();
  const [tab, setTab] = useState<SearchTab>('track');
  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [drillDown, setDrillDown] = useState<{
    kind: 'album' | 'artist';
    id: string;
    title: string;
  } | null>(null);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedQuery(query.trim()), 400);
    return () => clearTimeout(t);
  }, [query]);

  const parsedLink = parseSpotifyResource(debouncedQuery);

  const searchQuery = useQuery({
    queryKey: ['discover-search', tab, debouncedQuery],
    enabled:
      spotifyConnected &&
      !drillDown &&
      !parsedLink &&
      debouncedQuery.length >= 2,
    queryFn: () =>
      apiFetch<
        | { type: 'track'; items: TrackDto[] }
        | { type: 'album'; items: AlbumSearchDto[] }
        | { type: 'artist'; items: ArtistSearchDto[] }
      >(
        `/api/spotify/search?q=${encodeURIComponent(debouncedQuery)}&type=${tab}&limit=10`,
      ),
    retry: false,
  });

  const urlQuery = useQuery({
    queryKey: ['discover-url', debouncedQuery],
    enabled: spotifyConnected && !drillDown && Boolean(parsedLink),
    queryFn: () =>
      apiFetch<
        | { kind: 'track'; track: TrackDto }
        | { kind: 'album' | 'artist'; tracks: TrackDto[] }
      >(`/api/spotify/resolve-url?url=${encodeURIComponent(debouncedQuery)}`),
    retry: false,
  });

  const drillDownQuery = useQuery({
    queryKey: ['discover-drilldown', drillDown?.kind, drillDown?.id],
    enabled: spotifyConnected && Boolean(drillDown),
    queryFn: () => {
      const path =
        drillDown!.kind === 'album'
          ? `/api/spotify/albums/${drillDown!.id}/tracks`
          : `/api/spotify/artists/${drillDown!.id}/tracks`;
      return apiFetch<{ items: TrackDto[] }>(path);
    },
    retry: false,
  });

  if (!spotifyConnected) {
    return (
      <Card className="mx-auto max-w-lg p-8 text-center">
        <Music className="mx-auto h-10 w-10 text-emerald-400" />
        <h1 className="mt-3 font-display text-2xl font-bold">
          Connect Spotify to Search
        </h1>
        <p className="mt-2 text-sm text-[#A1A1B5]">
          Link your Spotify account in Settings to search songs, browse
          artists/albums, or paste Spotify track links.
        </p>
        <Button asChild variant="spotify" className="mt-5">
          <Link to="/settings">Connect Spotify in Settings</Link>
        </Button>
      </Card>
    );
  }

  const resolvedTracks: TrackDto[] = drillDown
    ? (drillDownQuery.data?.items ?? [])
    : urlQuery.data
      ? urlQuery.data.kind === 'track'
        ? [urlQuery.data.track]
        : urlQuery.data.tracks
      : searchQuery.data?.type === 'track'
        ? searchQuery.data.items
        : [];

  const activeError =
    searchQuery.error ?? urlQuery.error ?? drillDownQuery.error;
  const errorMessage =
    activeError instanceof ApiClientError
      ? activeError.message
      : activeError
        ? 'Failed to fetch from Spotify.'
        : null;

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-display text-2xl font-bold sm:text-3xl">
          Discover & Share
        </h1>
        <p className="mt-1 text-sm text-[#A1A1B5]">
          Search Spotify or paste a track, album, or artist link. Play any result
          here or queue it for your group — sharing is optional.
        </p>
      </div>

      <div className="relative">
        {parsedLink ? (
          <Link2 className="pointer-events-none absolute left-3.5 top-3.5 h-4 w-4 text-emerald-400" />
        ) : (
          <Search className="pointer-events-none absolute left-3.5 top-3.5 h-4 w-4 text-[#A1A1B5]" />
        )}
        <Input
          placeholder="Search songs, artists, albums — or paste open.spotify.com/..."
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setDrillDown(null);
          }}
          className="h-12 pl-10 text-base sm:text-sm"
        />
      </div>

      {!parsedLink && !drillDown && (
        <div className="flex gap-2">
          {(
            [
              { id: 'track', label: 'Tracks' },
              { id: 'artist', label: 'Artists' },
              { id: 'album', label: 'Albums' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={cn(
                'rounded-full border px-4 py-1.5 text-xs font-medium transition-colors cursor-pointer',
                tab === item.id
                  ? 'border-violet-500/50 bg-violet-500/20 text-violet-200'
                  : 'border-white/10 bg-[#14141F] text-[#A1A1B5] hover:text-white',
              )}
            >
              {item.label}
            </button>
          ))}
        </div>
      )}

      {drillDown && (
        <div className="flex items-center gap-3">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => setDrillDown(null)}
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to results
          </Button>
          <span className="text-sm font-semibold">{drillDown.title}</span>
        </div>
      )}

      {errorMessage && (
        <div
          role="alert"
          className="rounded-2xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-200"
        >
          {errorMessage}
        </div>
      )}

      {(searchQuery.isLoading ||
        urlQuery.isLoading ||
        drillDownQuery.isLoading) && (
        <div className="space-y-3">
          <Skeleton className="h-18 w-full" />
          <Skeleton className="h-18 w-full" />
          <Skeleton className="h-18 w-full" />
        </div>
      )}

      {/* Track Results (from search, URL, or drilldown) */}
      {resolvedTracks.length > 0 && (
        <div className="space-y-2.5">
          {resolvedTracks.map((track) => (
            <div
              key={track.spotifyTrackId}
              className="flex flex-wrap items-center gap-3 rounded-2xl border border-white/8 bg-[#13131D] p-3 transition-colors hover:border-white/16"
            >
              {track.artworkUrl ? (
                <img
                  src={track.artworkUrl}
                  alt={track.albumName}
                  className="h-14 w-14 shrink-0 rounded-xl object-cover"
                />
              ) : (
                <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-white/8">
                  <Music className="h-6 w-6 text-[#A1A1B5]" />
                </div>
              )}

              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-bold">{track.title}</p>
                <p className="truncate text-xs text-[#C4C4D6]">
                  {track.artists.map((a) => a.name).join(', ')}
                </p>
                <p className="truncate text-[11px] text-[#7D7D94]">
                  {track.albumName} ·{' '}
                  <span className="tabular-nums">
                    {formatDuration(track.durationMs)}
                  </span>
                </p>
              </div>

              <div className="flex w-full shrink-0 items-center justify-end gap-1 sm:w-auto">
                <Button
                  size="sm"
                  onClick={() => onSelectTrackToShare(track)}
                  className="shrink-0"
                >
                  <Send className="h-3.5 w-3.5" />
                  Share
                </Button>
                <Button
                  type="button"
                  size="icon"
                  className="h-9 w-9 shrink-0"
                  onClick={() => playNow(track)}
                  aria-label={
                    isJamMode && !isJamHost
                      ? `Queue ${track.title} for the group jam`
                      : `Play ${track.title} here`
                  }
                >
                  {isJamMode && !isJamHost ? (
                    <ListPlus className="h-3.5 w-3.5" />
                  ) : (
                    <Play className="h-3.5 w-3.5" />
                  )}
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  size="icon"
                  className="h-9 w-9 shrink-0"
                  onClick={() => addToQueue(track)}
                  aria-label={`Add ${track.title} to queue`}
                >
                  <ListPlus className="h-3.5 w-3.5" />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-9 w-9 shrink-0"
                  onClick={() => playNext(track)}
                  aria-label={`Play ${track.title} next`}
                >
                  <SkipForward className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Artist Search Results */}
      {!drillDown && !parsedLink && searchQuery.data?.type === 'artist' && (
        <div className="grid gap-3 sm:grid-cols-2">
          {searchQuery.data.items.map((artist) => (
            <button
              key={artist.spotifyArtistId}
              type="button"
              onClick={() =>
                setDrillDown({
                  kind: 'artist',
                  id: artist.spotifyArtistId,
                  title: artist.name,
                })
              }
              className="flex items-center gap-3 rounded-2xl border border-white/8 bg-[#13131D] p-3 text-left transition-colors hover:border-violet-500/40 cursor-pointer"
            >
              {artist.artworkUrl ? (
                <img
                  src={artist.artworkUrl}
                  alt={artist.name}
                  className="h-14 w-14 shrink-0 rounded-full object-cover"
                />
              ) : (
                <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-white/8">
                  <UserCheck className="h-6 w-6 text-[#A1A1B5]" />
                </div>
              )}
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-bold">{artist.name}</p>
                <p className="text-xs text-[#A1A1B5]">Browse tracks to share</p>
              </div>
              <ChevronRight className="h-4 w-4 text-[#A1A1B5]" />
            </button>
          ))}
        </div>
      )}

      {/* Album Search Results */}
      {!drillDown && !parsedLink && searchQuery.data?.type === 'album' && (
        <div className="grid gap-3 sm:grid-cols-2">
          {searchQuery.data.items.map((album) => (
            <button
              key={album.spotifyAlbumId}
              type="button"
              onClick={() =>
                setDrillDown({
                  kind: 'album',
                  id: album.spotifyAlbumId,
                  title: album.name,
                })
              }
              className="flex items-center gap-3 rounded-2xl border border-white/8 bg-[#13131D] p-3 text-left transition-colors hover:border-violet-500/40 cursor-pointer"
            >
              {album.artworkUrl ? (
                <img
                  src={album.artworkUrl}
                  alt={album.name}
                  className="h-14 w-14 shrink-0 rounded-xl object-cover"
                />
              ) : (
                <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-white/8">
                  <Disc className="h-6 w-6 text-[#A1A1B5]" />
                </div>
              )}
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-bold">{album.name}</p>
                <p className="truncate text-xs text-[#A1A1B5]">
                  {album.artists.map((a) => a.name).join(', ')} ·{' '}
                  {album.totalTracks} tracks
                </p>
              </div>
              <ChevronRight className="h-4 w-4 text-[#A1A1B5]" />
            </button>
          ))}
        </div>
      )}

      {debouncedQuery.length < 2 && !drillDown && (
        <Card className="border-dashed border-white/12 p-8 text-center">
          <Search className="mx-auto h-8 w-8 text-violet-400" />
          <p className="mt-3 text-sm font-semibold">
            Search anything on Spotify
          </p>
          <p className="mt-1 text-xs text-[#A1A1B5]">
            Type a track title, artist, or album — or paste a Spotify URL
            straight from your app.
          </p>
        </Card>
      )}
    </div>
  );
}
