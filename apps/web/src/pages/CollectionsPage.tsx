import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FolderHeart, Music, Plus } from 'lucide-react';
import type { CollectionSummaryDto } from '@twotune/shared';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Input, Textarea } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { useToast } from '@/components/ui/toast';
import { CollectionBannerField } from '@/components/collections/CollectionBannerField';
import { apiFetch, ApiClientError } from '@/lib/api';

export function CollectionsPage() {
  const queryClient = useQueryClient();
  const { pushToast } = useToast();
  const [createOpen, setCreateOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [emoji, setEmoji] = useState('💿');
  const [bannerImage, setBannerImage] = useState<string | null>(null);
  const [bannerBusy, setBannerBusy] = useState(false);

  const query = useQuery({
    queryKey: ['collections'],
    queryFn: () =>
      apiFetch<{ collections: CollectionSummaryDto[] }>('/api/collections'),
  });

  const createMutation = useMutation({
    mutationFn: () =>
      apiFetch('/api/collections', {
        method: 'POST',
        body: JSON.stringify({
          title: title.trim(),
          description: description.trim() || undefined,
          emoji: emoji.trim() || undefined,
          bannerImage: bannerImage ?? undefined,
        }),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['collections'] });
      void queryClient.invalidateQueries({ queryKey: ['stats'] });
      pushToast('Collection created!');
      setTitle('');
      setDescription('');
      setBannerImage(null);
      setCreateOpen(false);
    },
    onError: (err) => {
      pushToast(
        err instanceof ApiClientError ? err.message : 'Failed to create collection.',
        'error',
      );
    },
  });

  const collections = query.data?.collections ?? [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold sm:text-3xl">
            Shared Collections
          </h1>
          <p className="mt-1 text-sm text-[#A1A1B5]">
            Playlists, vibes, and inside-joke vaults curated by both of you.
          </p>
        </div>

        <Button onClick={() => setCreateOpen(true)}>
          <Plus className="h-4 w-4" />
          New Collection
        </Button>
      </div>

      {query.isLoading && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Skeleton className="h-52 w-full" />
          <Skeleton className="h-52 w-full" />
          <Skeleton className="h-52 w-full" />
        </div>
      )}

      {query.isError && (
        <Card className="p-6 text-center">
          <p className="text-sm text-red-200">Could not load collections.</p>
          <Button
            variant="secondary"
            size="sm"
            className="mt-3"
            onClick={() => void query.refetch()}
          >
            Try Again
          </Button>
        </Card>
      )}

      {!query.isLoading && !query.isError && collections.length === 0 && (
        <Card className="border-dashed border-white/14 p-8 text-center">
          <FolderHeart className="mx-auto h-10 w-10 text-pink-400" />
          <h2 className="mt-3 font-display text-xl font-bold">No collections yet</h2>
          <p className="mx-auto mt-1.5 max-w-md text-sm text-[#A1A1B5]">
            Start your first shared vault — like “Absolute bangers”, “Late-night music”, or “Songs that remind us of RDR2”.
          </p>
          <Button className="mt-5" onClick={() => setCreateOpen(true)}>
            <Plus className="h-4 w-4" />
            Create First Collection
          </Button>
        </Card>
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {collections.map((col) => (
          <Link key={col.id} to={`/collections/${col.id}`} className="group block">
            <Card className="h-full overflow-hidden p-4 transition-all group-hover:border-violet-500/40 group-hover:bg-[#171724]">
              {/* 2x2 Cover Collage */}
              <div className="aspect-[16/10] w-full overflow-hidden rounded-xl border border-white/8 bg-[#0F0F17]">
                {col.bannerImageUrl ? (
                  <img
                    src={col.bannerImageUrl}
                    alt={`${col.title} banner`}
                    className="h-full w-full object-cover"
                  />
                ) : col.previewArtworks.length >= 4 ? (
                  <div className="grid h-full w-full grid-cols-2 grid-rows-2 gap-0.5">
                    {col.previewArtworks.slice(0, 4).map((art, i) => (
                      <img
                        key={i}
                        src={art}
                        alt=""
                        className="h-full w-full object-cover"
                      />
                    ))}
                  </div>
                ) : col.previewArtworks[0] ? (
                  <img
                    src={col.previewArtworks[0]}
                    alt=""
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-violet-500/15 to-pink-500/15 text-4xl">
                    {col.emoji ?? <Music className="h-10 w-10 text-[#7D7D94]" />}
                  </div>
                )}
              </div>

              <div className="mt-3.5">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="truncate font-display text-base font-bold">
                    {col.emoji ? `${col.emoji} ` : ''}
                    {col.title}
                  </h2>
                  <span className="tabular-nums shrink-0 text-xs text-[#A1A1B5]">
                    {col.itemCount} {col.itemCount === 1 ? 'track' : 'tracks'}
                  </span>
                </div>
                {col.description && (
                  <p className="mt-1 line-clamp-2 text-xs text-[#A1A1B5]">
                    {col.description}
                  </p>
                )}
              </div>
            </Card>
          </Link>
        ))}
      </div>

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent
          title="New Shared Collection"
          description="Both you and your brother can add and curate tracks here."
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!title.trim()) return;
              if (bannerBusy) return;
              createMutation.mutate();
            }}
            className="space-y-4"
          >
            <div className="flex gap-2">
              <div className="w-20 space-y-1.5">
                <label className="text-xs font-medium text-[#D7D7E5]" htmlFor="colEmoji">
                  Icon
                </label>
                <Input
                  id="colEmoji"
                  value={emoji}
                  onChange={(e) => setEmoji(e.target.value)}
                  className="text-center text-lg"
                  maxLength={4}
                />
              </div>
              <div className="flex-1 space-y-1.5">
                <label className="text-xs font-medium text-[#D7D7E5]" htmlFor="colTitle">
                  Title
                </label>
                <Input
                  id="colTitle"
                  placeholder="e.g. Absolute bangers"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  required
                  maxLength={80}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[#D7D7E5]" htmlFor="colDesc">
                Description (optional)
              </label>
              <Textarea
                id="colDesc"
                placeholder="What makes a track belong in here?"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                maxLength={300}
              />
            </div>

            <CollectionBannerField
              id="colBanner"
              value={bannerImage}
              onChange={setBannerImage}
              onBusyChange={setBannerBusy}
            />

            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="secondary"
                onClick={() => setCreateOpen(false)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={!title.trim() || createMutation.isPending || bannerBusy}
              >
                {bannerBusy
                  ? 'Reading image...'
                  : createMutation.isPending
                    ? 'Creating...'
                    : 'Create Collection'}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
