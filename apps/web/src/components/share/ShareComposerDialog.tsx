import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Check, Link2, Music, Search, Send } from 'lucide-react';
import {
  parseSpotifyResource,
  type CollectionSummaryDto,
  type TrackDto,
} from '@twotune/shared';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Input, Textarea } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { useToast } from '@/components/ui/toast';
import { apiFetch, ApiClientError } from '@/lib/api';
import { cn, formatDuration } from '@/lib/utils';

export function ShareComposerDialog({
  open,
  onOpenChange,
  initialTrack = null,
  spotifyConnected,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialTrack?: TrackDto | null;
  spotifyConnected: boolean;
}) {
  const queryClient = useQueryClient();
  const { pushToast } = useToast();

  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [selectedTrack, setSelectedTrack] = useState<TrackDto | null>(initialTrack);
  const [duplicateHint, setDuplicateHint] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [selectedCollections, setSelectedCollections] = useState<string[]>([]);
  const [searchError, setSearchError] = useState<string | null>(null);

  useEffect(() => {
    setSelectedTrack(initialTrack);
    setDuplicateHint(null);
  }, [initialTrack, open]);

  useEffect(() => {
    const trimmed = query.trim();
    const timer = setTimeout(() => {
      setDebouncedQuery(trimmed);
    }, 400);
    return () => clearTimeout(timer);
  }, [query]);

  const parsedLink = parseSpotifyResource(debouncedQuery);

  const searchQuery = useQuery({
    queryKey: ['quick-share-search', debouncedQuery],
    enabled:
      open &&
      spotifyConnected &&
      !selectedTrack &&
      debouncedQuery.length >= 2 &&
      !parsedLink,
    queryFn: async () => {
      setSearchError(null);
      try {
        return await apiFetch<{ type: 'track'; items: TrackDto[] }>(
          `/api/spotify/search?q=${encodeURIComponent(debouncedQuery)}&type=track&limit=8`,
        );
      } catch (err) {
        if (err instanceof ApiClientError) {
          setSearchError(err.message);
        }
        throw err;
      }
    },
    retry: false,
  });

  const urlQuery = useQuery({
    queryKey: ['quick-share-url', debouncedQuery],
    enabled: open && spotifyConnected && !selectedTrack && Boolean(parsedLink),
    queryFn: async () => {
      setSearchError(null);
      try {
        return await apiFetch<
          | {
              kind: 'track';
              track: TrackDto;
              alreadySharedCount: number;
              lastShared: { displayName: string; sharedAt: string } | null;
            }
          | { kind: 'album' | 'artist'; tracks: TrackDto[] }
        >(`/api/spotify/resolve-url?url=${encodeURIComponent(debouncedQuery)}`);
      } catch (err) {
        if (err instanceof ApiClientError) {
          setSearchError(err.message);
        }
        throw err;
      }
    },
    retry: false,
  });

  useEffect(() => {
    if (urlQuery.data?.kind === 'track') {
      setSelectedTrack(urlQuery.data.track);
      if (urlQuery.data.alreadySharedCount > 0 && urlQuery.data.lastShared) {
        const d = new Date(urlQuery.data.lastShared.sharedAt).toLocaleDateString();
        setDuplicateHint(
          `Already shared by ${urlQuery.data.lastShared.displayName} on ${d} — feel free to drop it again!`,
        );
      }
    }
  }, [urlQuery.data]);

  const collectionsQuery = useQuery({
    queryKey: ['collections'],
    enabled: open,
    queryFn: () =>
      apiFetch<{ collections: CollectionSummaryDto[] }>('/api/collections'),
  });

  const shareMutation = useMutation({
    mutationFn: () =>
      apiFetch('/api/shares', {
        method: 'POST',
        body: JSON.stringify({
          spotifyTrackId: selectedTrack!.spotifyTrackId,
          note: note.trim() || undefined,
          collectionIds: selectedCollections.length > 0 ? selectedCollections : undefined,
        }),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['feed'] });
      void queryClient.invalidateQueries({ queryKey: ['collections'] });
      void queryClient.invalidateQueries({ queryKey: ['stats'] });
      pushToast(`Shared "${selectedTrack!.title}"!`);
      setQuery('');
      setNote('');
      setSelectedTrack(null);
      setSelectedCollections([]);
      setDuplicateHint(null);
      onOpenChange(false);
    },
    onError: (err) => {
      pushToast(
        err instanceof ApiClientError ? err.message : 'Could not share song.',
        'error',
      );
    },
  });

  const toggleCollection = (id: string) => {
    setSelectedCollections((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  const trackCandidates: TrackDto[] =
    urlQuery.data && urlQuery.data.kind !== 'track'
      ? urlQuery.data.tracks
      : (searchQuery.data?.items ?? []);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title={selectedTrack ? 'Drop a Track' : 'Search or Paste Spotify Link'}
        description={
          selectedTrack
            ? 'Add an optional note so your brother knows why he needs to hear this.'
            : 'Find a song in seconds or paste any Spotify track, album, or artist link.'
        }
      >
        {!spotifyConnected ? (
          <div className="space-y-4 rounded-2xl border border-white/10 bg-[#0F0F17] p-5 text-center">
            <Music className="mx-auto h-8 w-8 text-emerald-400" />
            <div>
              <p className="text-sm font-semibold">Connect Spotify first</p>
              <p className="mt-1 text-xs text-[#A1A1B5]">
                Link your Spotify account in Settings so you can search tracks and resolve links.
              </p>
            </div>
            <Button asChild variant="spotify" onClick={() => onOpenChange(false)}>
              <Link to="/settings">Go to Settings</Link>
            </Button>
          </div>
        ) : !selectedTrack ? (
          <div className="space-y-4">
            <div className="relative">
              {parsedLink ? (
                <Link2 className="pointer-events-none absolute left-3.5 top-3.5 h-4 w-4 text-emerald-400" />
              ) : (
                <Search className="pointer-events-none absolute left-3.5 top-3.5 h-4 w-4 text-[#A1A1B5]" />
              )}
              <Input
                autoFocus
                placeholder="Search song or paste open.spotify.com/track/..."
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                className="pl-10"
              />
            </div>

            {searchError && (
              <div
                role="alert"
                className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-200"
              >
                {searchError}
              </div>
            )}

            {(searchQuery.isLoading || urlQuery.isLoading) && (
              <div className="space-y-2">
                <Skeleton className="h-16 w-full" />
                <Skeleton className="h-16 w-full" />
                <Skeleton className="h-16 w-full" />
              </div>
            )}

            {!searchQuery.isLoading && !urlQuery.isLoading && trackCandidates.length > 0 && (
              <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
                {trackCandidates.map((track) => (
                  <button
                    key={track.spotifyTrackId}
                    type="button"
                    onClick={() => setSelectedTrack(track)}
                    className="flex w-full items-center gap-3 rounded-xl border border-white/8 bg-[#0F0F17] p-2.5 text-left transition-colors hover:border-violet-500/40 hover:bg-[#1B1B28] cursor-pointer"
                  >
                    {track.artworkUrl ? (
                      <img
                        src={track.artworkUrl}
                        alt={track.albumName}
                        className="h-12 w-12 shrink-0 rounded-lg object-cover"
                      />
                    ) : (
                      <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-white/8">
                        <Music className="h-5 w-5 text-[#A1A1B5]" />
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold">{track.title}</p>
                      <p className="truncate text-xs text-[#A1A1B5]">
                        {track.artists.map((a) => a.name).join(', ')} · {track.albumName}
                      </p>
                    </div>
                    <span className="tabular-nums text-xs text-[#A1A1B5]">
                      {formatDuration(track.durationMs)}
                    </span>
                  </button>
                ))}
              </div>
            )}

            {debouncedQuery.length >= 2 &&
              !searchQuery.isLoading &&
              !urlQuery.isLoading &&
              !searchError &&
              trackCandidates.length === 0 && (
                <p className="py-6 text-center text-xs text-[#A1A1B5]">
                  No tracks matched “{debouncedQuery}”. Try another title or paste a Spotify URL.
                </p>
              )}
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex items-center gap-3 rounded-2xl border border-white/10 bg-[#0F0F17] p-3">
              {selectedTrack.artworkUrl ? (
                <img
                  src={selectedTrack.artworkUrl}
                  alt={selectedTrack.albumName}
                  className="h-14 w-14 shrink-0 rounded-xl object-cover"
                />
              ) : (
                <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-white/8">
                  <Music className="h-6 w-6 text-[#A1A1B5]" />
                </div>
              )}
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-bold">{selectedTrack.title}</p>
                <p className="truncate text-xs text-[#A1A1B5]">
                  {selectedTrack.artists.map((a) => a.name).join(', ')}
                </p>
                <p className="truncate text-[11px] text-[#7D7D94]">
                  {selectedTrack.albumName} · {formatDuration(selectedTrack.durationMs)}
                </p>
              </div>
              {!initialTrack && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setSelectedTrack(null);
                    setDuplicateHint(null);
                  }}
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  Change
                </Button>
              )}
            </div>

            {duplicateHint && (
              <Badge variant="purple" className="w-full justify-start rounded-xl px-3 py-2 text-xs">
                {duplicateHint}
              </Badge>
            )}

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[#D7D7E5]" htmlFor="shareNote">
                Personal Message (optional)
              </label>
              <Textarea
                id="shareNote"
                placeholder="BRO YOU NEED TO LISTEN TO THIS."
                value={note}
                onChange={(e) => setNote(e.target.value)}
                maxLength={500}
              />
            </div>

            {(collectionsQuery.data?.collections.length ?? 0) > 0 && (
              <div className="space-y-1.5">
                <span className="block text-xs font-medium text-[#D7D7E5]">
                  Also save to collections (optional)
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {collectionsQuery.data?.collections.map((c) => {
                    const active = selectedCollections.includes(c.id);
                    return (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => toggleCollection(c.id)}
                        className={cn(
                          'inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors cursor-pointer',
                          active
                            ? 'border-violet-500/50 bg-violet-500/20 text-violet-200'
                            : 'border-white/10 bg-[#0F0F17] text-[#A1A1B5] hover:text-white',
                        )}
                      >
                        {active && <Check className="h-3 w-3" />}
                        {c.emoji && <span>{c.emoji}</span>}
                        {c.title}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="secondary"
                onClick={() => onOpenChange(false)}
              >
                Cancel
              </Button>
              <Button
                type="button"
                disabled={shareMutation.isPending}
                onClick={() => shareMutation.mutate()}
                className="bg-gradient-to-r from-violet-600 to-pink-600 text-white"
              >
                <Send className="h-4 w-4" />
                {shareMutation.isPending ? 'Sharing...' : 'Share to Space'}
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
