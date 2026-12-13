import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, FolderPlus, Plus } from 'lucide-react';
import type { CollectionSummaryDto } from '@twotune/shared';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { useToast } from '@/components/ui/toast';
import { apiFetch, ApiClientError } from '@/lib/api';
import { cn } from '@/lib/utils';

export function SaveToCollectionDialog({
  open,
  onOpenChange,
  shareId,
  existingCollectionIds,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  shareId: string;
  existingCollectionIds: string[];
}) {
  const queryClient = useQueryClient();
  const { pushToast } = useToast();
  const [newTitle, setNewTitle] = useState('');
  const [newEmoji, setNewEmoji] = useState('🎵');

  const collectionsQuery = useQuery({
    queryKey: ['collections'],
    enabled: open,
    queryFn: () =>
      apiFetch<{ collections: CollectionSummaryDto[] }>('/api/collections'),
  });

  const addMutation = useMutation({
    mutationFn: (collectionId: string) =>
      apiFetch(`/api/collections/${collectionId}/items`, {
        method: 'POST',
        body: JSON.stringify({ shareId }),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['feed'] });
      void queryClient.invalidateQueries({ queryKey: ['share', shareId] });
      void queryClient.invalidateQueries({ queryKey: ['collections'] });
      void queryClient.invalidateQueries({ queryKey: ['stats'] });
      pushToast('Saved to collection!');
      onOpenChange(false);
    },
    onError: (err) => {
      pushToast(
        err instanceof ApiClientError ? err.message : 'Could not add to collection.',
        'error',
      );
    },
  });

  const createAndAddMutation = useMutation({
    mutationFn: async () => {
      const created = await apiFetch<{ collection: CollectionSummaryDto }>(
        '/api/collections',
        {
          method: 'POST',
          body: JSON.stringify({
            title: newTitle.trim(),
            emoji: newEmoji.trim() || undefined,
          }),
        },
      );
      await apiFetch(`/api/collections/${created.collection.id}/items`, {
        method: 'POST',
        body: JSON.stringify({ shareId }),
      });
      return created.collection;
    },
    onSuccess: (col) => {
      void queryClient.invalidateQueries({ queryKey: ['feed'] });
      void queryClient.invalidateQueries({ queryKey: ['share', shareId] });
      void queryClient.invalidateQueries({ queryKey: ['collections'] });
      void queryClient.invalidateQueries({ queryKey: ['stats'] });
      pushToast(`Saved to "${col.title}"!`);
      setNewTitle('');
      onOpenChange(false);
    },
    onError: (err) => {
      pushToast(
        err instanceof ApiClientError ? err.message : 'Could not create collection.',
        'error',
      );
    },
  });

  const collections = collectionsQuery.data?.collections ?? [];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title="Save to Collection"
        description="Add this track to an existing playlist vault or start a new one."
      >
        <div className="space-y-4">
          {collections.length > 0 && (
            <div className="max-h-56 space-y-2 overflow-y-auto pr-1">
              {collections.map((col) => {
                const alreadyIn = existingCollectionIds.includes(col.id);
                return (
                  <button
                    key={col.id}
                    type="button"
                    disabled={alreadyIn || addMutation.isPending}
                    onClick={() => addMutation.mutate(col.id)}
                    className={cn(
                      'flex w-full items-center justify-between rounded-xl border px-3.5 py-2.5 text-left transition-colors',
                      alreadyIn
                        ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200 cursor-default'
                        : 'border-white/10 bg-[#0F0F17] hover:border-violet-500/40 hover:bg-[#1B1B28] cursor-pointer',
                    )}
                  >
                    <span className="flex items-center gap-2 text-sm font-medium">
                      <span>{col.emoji ?? '💿'}</span>
                      <span>{col.title}</span>
                    </span>
                    <span className="text-xs text-[#A1A1B5]">
                      {alreadyIn ? (
                        <span className="inline-flex items-center gap-1 text-emerald-300">
                          <Check className="h-3.5 w-3.5" /> Saved
                        </span>
                      ) : (
                        `${col.itemCount} tracks`
                      )}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          <div className="border-t border-white/8 pt-4">
            <p className="mb-2 flex items-center gap-1.5 text-xs font-medium text-[#D7D7E5]">
              <FolderPlus className="h-3.5 w-3.5 text-violet-400" />
              Create New Collection & Save
            </p>
            <div className="flex gap-2">
              <Input
                value={newEmoji}
                onChange={(e) => setNewEmoji(e.target.value)}
                className="w-16 text-center"
                maxLength={4}
                aria-label="Collection emoji"
              />
              <Input
                placeholder="e.g. Late-night music"
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                maxLength={80}
              />
              <Button
                type="button"
                disabled={!newTitle.trim() || createAndAddMutation.isPending}
                onClick={() => createAndAddMutation.mutate()}
              >
                <Plus className="h-4 w-4" />
                Add
              </Button>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
