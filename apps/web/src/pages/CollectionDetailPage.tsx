import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  ExternalLink,
  ListPlus,
  Music,
  Pencil,
  Play,
  SkipForward,
  Trash2,
  X,
} from 'lucide-react';
import type { CollectionItemDto, CollectionSummaryDto } from '@twotune/shared';
import { Button } from '@/components/ui/button';
import { CollectionBannerField } from '@/components/collections/CollectionBannerField';
import { useMusicPlayer } from '@/components/player/MusicPlayer';
import { Card } from '@/components/ui/card';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Input, Textarea } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { useToast } from '@/components/ui/toast';
import { apiFetch, ApiClientError } from '@/lib/api';
import { formatDuration } from '@/lib/utils';

export function CollectionDetailPage() {
  const { collectionId = '' } = useParams<{ collectionId: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { pushToast } = useToast();
  const { playNow, addToQueue, playNext } = useMusicPlayer();

  const [editOpen, setEditOpen] = useState(false);
  const [editTitle, setEditTitle] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [editEmoji, setEditEmoji] = useState('');
  const [editBannerImage, setEditBannerImage] = useState<string | null>(null);
  const [editBannerChanged, setEditBannerChanged] = useState(false);
  const [bannerBusy, setBannerBusy] = useState(false);

  const query = useQuery({
    queryKey: ['collection', collectionId],
    enabled: Boolean(collectionId),
    queryFn: () =>
      apiFetch<{
        collection: CollectionSummaryDto;
        items: CollectionItemDto[];
      }>(`/api/collections/${collectionId}`),
  });

  const updateMutation = useMutation({
    mutationFn: () =>
      apiFetch(`/api/collections/${collectionId}`, {
        method: 'PATCH',
        body: JSON.stringify({
          title: editTitle.trim(),
          description: editDesc.trim() || null,
          emoji: editEmoji.trim() || null,
          bannerImage: editBannerChanged ? editBannerImage : undefined,
        }),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: ['collection', collectionId],
      });
      void queryClient.invalidateQueries({ queryKey: ['collections'] });
      setEditBannerChanged(false);
      setEditOpen(false);
      pushToast('Collection updated');
    },
    onError: (err) => {
      pushToast(
        err instanceof ApiClientError ? err.message : 'Update failed.',
        'error',
      );
    },
  });

  const deleteCollectionMutation = useMutation({
    mutationFn: () =>
      apiFetch(`/api/collections/${collectionId}`, { method: 'DELETE' }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['collections'] });
      void queryClient.invalidateQueries({ queryKey: ['stats'] });
      pushToast('Collection deleted');
      navigate('/collections', { replace: true });
    },
  });

  const removeItemMutation = useMutation({
    mutationFn: (itemId: string) =>
      apiFetch(`/api/collections/${collectionId}/items/${itemId}`, {
        method: 'DELETE',
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: ['collection', collectionId],
      });
      void queryClient.invalidateQueries({ queryKey: ['collections'] });
      void queryClient.invalidateQueries({ queryKey: ['feed'] });
      pushToast('Removed track from collection');
    },
  });

  if (query.isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-10 w-32" />
        <Skeleton className="h-32 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (query.isError || !query.data) {
    return (
      <Card className="p-8 text-center">
        <p className="text-sm text-red-200">Collection not found.</p>
        <Button
          variant="secondary"
          className="mt-4"
          onClick={() => navigate('/collections')}
        >
          Back to Collections
        </Button>
      </Card>
    );
  }

  const { collection, items } = query.data;

  const openEdit = () => {
    setEditTitle(collection.title);
    setEditDesc(collection.description ?? '');
    setEditEmoji(collection.emoji ?? '');
    setEditBannerImage(collection.bannerImageUrl);
    setEditBannerChanged(false);
    setEditOpen(true);
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <Button
          variant="ghost"
          size="sm"
          onClick={() => navigate('/collections')}
        >
          <ArrowLeft className="h-4 w-4" />
          All Collections
        </Button>
        <div className="flex gap-2">
          <Button variant="secondary" size="sm" onClick={openEdit}>
            <Pencil className="h-3.5 w-3.5" />
            Edit
          </Button>
          <Button
            variant="destructive"
            size="sm"
            onClick={() => {
              if (
                window.confirm(
                  `Delete "${collection.title}"? Shared tracks remain in your feed.`,
                )
              ) {
                deleteCollectionMutation.mutate();
              }
            }}
          >
            <Trash2 className="h-3.5 w-3.5" />
            Delete
          </Button>
        </div>
      </div>

      <Card
        className={
          collection.bannerImageUrl ? 'overflow-hidden p-0' : 'p-5 sm:p-6'
        }
      >
        {collection.bannerImageUrl ? (
          <div className="relative h-52 sm:h-64">
            <img
              src={collection.bannerImageUrl}
              alt={`${collection.title} banner`}
              className="h-full w-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#0B0B10] via-black/25 to-transparent" />
            <div className="absolute inset-x-5 bottom-4 flex items-end gap-3 sm:inset-x-6">
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-white/15 bg-black/35 text-2xl backdrop-blur-sm">
                {collection.emoji ?? '💿'}
              </span>
              <div className="min-w-0">
                <h1 className="truncate font-display text-2xl font-bold text-white sm:text-3xl">
                  {collection.title}
                </h1>
                <p className="mt-0.5 text-sm text-white/75">
                  {items.length} {items.length === 1 ? 'track' : 'tracks'} ·
                  Created by {collection.createdBy.displayName}
                </p>
              </div>
            </div>
          </div>
        ) : (
          <div className="flex items-center gap-3">
            <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-violet-500/15 text-3xl">
              {collection.emoji ?? '💿'}
            </span>
            <div>
              <h1 className="font-display text-2xl font-bold sm:text-3xl">
                {collection.title}
              </h1>
              <p className="mt-0.5 text-sm text-[#A1A1B5]">
                {items.length} {items.length === 1 ? 'track' : 'tracks'} ·
                Created by {collection.createdBy.displayName}
              </p>
            </div>
          </div>
        )}
        {collection.description && (
          <p
            className={`text-sm text-[#D7D7E5] ${collection.bannerImageUrl ? 'p-5 pt-4 sm:px-6' : 'mt-3'}`}
          >
            {collection.description}
          </p>
        )}
      </Card>

      {items.length === 0 ? (
        <Card className="border-dashed border-white/12 p-8 text-center">
          <p className="text-sm text-[#A1A1B5]">
            This collection is empty. Tap “Save” on any track in the feed to add
            it here.
          </p>
          <Button asChild variant="secondary" className="mt-4">
            <Link to="/">Browse Feed</Link>
          </Button>
        </Card>
      ) : (
        <div className="space-y-2.5">
          {items.map((item) => (
            <div
              key={item.id}
              className="flex items-center gap-3 rounded-2xl border border-white/8 bg-[#13131D] p-3"
            >
              <Link to={`/shares/${item.shareId}`} className="shrink-0">
                {item.track.artworkUrl ? (
                  <img
                    src={item.track.artworkUrl}
                    alt={item.track.albumName}
                    className="h-14 w-14 rounded-xl object-cover"
                  />
                ) : (
                  <div className="flex h-14 w-14 items-center justify-center rounded-xl bg-white/8">
                    <Music className="h-6 w-6 text-[#A1A1B5]" />
                  </div>
                )}
              </Link>

              <div className="min-w-0 flex-1">
                <Link
                  to={`/shares/${item.shareId}`}
                  className="block truncate text-sm font-bold hover:text-violet-300"
                >
                  {item.track.title}
                </Link>
                <p className="truncate text-xs text-[#C4C4D6]">
                  {item.track.artists.map((a) => a.name).join(', ')} ·{' '}
                  <span className="tabular-nums">
                    {formatDuration(item.track.durationMs)}
                  </span>
                </p>
                <p className="mt-0.5 truncate text-[11px] text-[#7D7D94]">
                  Shared by {item.sharedBy.displayName} · Added by{' '}
                  {item.addedBy.displayName}
                </p>
              </div>

              <div className="flex items-center gap-1.5">
                <Button
                  type="button"
                  size="icon"
                  className="h-9 w-9"
                  onClick={() => playNow(item.track)}
                  aria-label={`Play ${item.track.title} here`}
                >
                  <Play className="h-3.5 w-3.5" />
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  size="icon"
                  className="h-9 w-9"
                  onClick={() => addToQueue(item.track)}
                  aria-label={`Add ${item.track.title} to queue`}
                >
                  <ListPlus className="h-3.5 w-3.5" />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-9 w-9"
                  onClick={() => playNext(item.track)}
                  aria-label={`Play ${item.track.title} next`}
                >
                  <SkipForward className="h-3.5 w-3.5" />
                </Button>
                <Button
                  asChild
                  variant="spotify"
                  size="sm"
                  className="rounded-full"
                >
                  <a
                    href={item.track.spotifyUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={`Open ${item.track.title} in Spotify`}
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                </Button>
                <button
                  type="button"
                  onClick={() => removeItemMutation.mutate(item.id)}
                  className="inline-flex h-9 w-9 items-center justify-center rounded-xl text-[#7D7D94] hover:bg-white/8 hover:text-red-300 cursor-pointer"
                  aria-label="Remove from collection"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <Dialog open={editOpen} onOpenChange={setEditOpen}>
        <DialogContent title="Edit Collection">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!editTitle.trim()) return;
              if (bannerBusy) return;
              updateMutation.mutate();
            }}
            className="space-y-4"
          >
            <div className="flex gap-2">
              <Input
                value={editEmoji}
                onChange={(e) => setEditEmoji(e.target.value)}
                className="w-16 text-center"
                maxLength={4}
              />
              <Input
                value={editTitle}
                onChange={(e) => setEditTitle(e.target.value)}
                required
                maxLength={80}
              />
            </div>
            <Textarea
              value={editDesc}
              onChange={(e) => setEditDesc(e.target.value)}
              placeholder="Optional description"
              maxLength={300}
            />
            <CollectionBannerField
              id="editColBanner"
              value={editBannerImage}
              onChange={(value) => {
                setEditBannerImage(value);
                setEditBannerChanged(true);
              }}
              onBusyChange={setBannerBusy}
            />
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="secondary"
                onClick={() => setEditOpen(false)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={updateMutation.isPending || bannerBusy}
              >
                {bannerBusy ? 'Reading image...' : 'Save'}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
