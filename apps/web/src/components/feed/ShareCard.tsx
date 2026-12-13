import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  BookmarkPlus,
  ExternalLink,
  ListPlus,
  MessageCircle,
  Music,
  Play,
  SkipForward,
  SmilePlus,
} from 'lucide-react';
import {
  REACTION_EMOJIS,
  type ReactionEmoji,
  type ShareCardDto,
} from '@twotune/shared';
import { UserAvatar } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { useMusicPlayer } from '@/components/player/MusicPlayer';
import { useToast } from '@/components/ui/toast';
import { apiFetch } from '@/lib/api';
import { cn, formatDuration, formatRelativeTime } from '@/lib/utils';
import { SaveToCollectionDialog } from './SaveToCollectionDialog';

export function ShareCard({ share }: { share: ShareCardDto }) {
  const queryClient = useQueryClient();
  const { pushToast } = useToast();
  const { playNow, addToQueue, playNext } = useMusicPlayer();
  const [showPicker, setShowPicker] = useState(false);
  const [collectionOpen, setCollectionOpen] = useState(false);

  const reactionMutation = useMutation({
    mutationFn: (emoji: ReactionEmoji) =>
      apiFetch(`/api/shares/${share.id}/reactions`, {
        method: 'POST',
        body: JSON.stringify({ emoji }),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['feed'] });
      void queryClient.invalidateQueries({ queryKey: ['share', share.id] });
      void queryClient.invalidateQueries({ queryKey: ['stats'] });
      setShowPicker(false);
    },
    onError: () => {
      pushToast('Could not toggle reaction.', 'error');
    },
  });

  return (
    <Card className="overflow-hidden transition-colors hover:border-white/14">
      <div className="p-4 sm:p-5">
        {/* Header */}
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <UserAvatar
              displayName={share.sharedBy.displayName}
              avatarColor={share.sharedBy.avatarColor}
            />
            <div className="min-w-0">
              <p className="truncate text-sm">
                <span className="font-semibold text-[#F4F4F8]">
                  {share.sharedBy.displayName}
                </span>{' '}
                <span className="text-[#A1A1B5]">shared a track</span>
              </p>
              <p
                className="text-xs text-[#7D7D94]"
                title={new Date(share.createdAt).toLocaleString()}
              >
                {formatRelativeTime(share.createdAt)}
              </p>
            </div>
          </div>

          <Button
            asChild
            variant="spotify"
            size="sm"
            className="shrink-0 rounded-full"
          >
            <a
              href={share.track.spotifyUrl}
              target="_blank"
              rel="noopener noreferrer"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Open in Spotify</span>
              <span className="sm:hidden">Spotify</span>
            </a>
          </Button>
        </div>

        {/* Personal Message */}
        {share.note && (
          <div className="mt-3.5 rounded-2xl rounded-tl-md border border-violet-500/20 bg-violet-500/10 px-4 py-2.5 text-sm leading-relaxed text-[#F4F4F8]">
            {share.note}
          </div>
        )}

        {/* Track Body */}
        <Link
          to={`/shares/${share.id}`}
          className="mt-3.5 flex items-center gap-3.5 rounded-2xl border border-white/8 bg-[#0F0F17] p-3 transition-colors hover:border-white/16 hover:bg-[#161622]"
        >
          {share.track.artworkUrl ? (
            <img
              src={share.track.artworkUrl}
              alt={share.track.albumName}
              className="h-16 w-16 shrink-0 rounded-xl object-cover shadow-md sm:h-20 sm:w-20"
            />
          ) : (
            <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-xl bg-white/8 sm:h-20 sm:w-20">
              <Music className="h-7 w-7 text-[#A1A1B5]" />
            </div>
          )}

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <h3 className="truncate font-display text-base font-bold text-[#F4F4F8] sm:text-lg">
                {share.track.title}
              </h3>
              {share.track.explicit && (
                <span className="rounded bg-white/12 px-1.5 py-0.5 text-[10px] font-bold text-[#A1A1B5]">
                  E
                </span>
              )}
            </div>
            <p className="mt-0.5 truncate text-sm text-[#C4C4D6]">
              {share.track.artists.map((a) => a.name).join(', ')}
            </p>
            <p className="mt-1 truncate text-xs text-[#7D7D94]">
              {share.track.albumName} ·{' '}
              <span className="tabular-nums">
                {formatDuration(share.track.durationMs)}
              </span>
            </p>
          </div>
        </Link>

        {/* Collection Pills */}
        {share.collections.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-1.5">
            {share.collections.map((c) => (
              <Link key={c.id} to={`/collections/${c.id}`}>
                <Badge variant="purple" className="hover:bg-violet-500/25">
                  {c.emoji && <span>{c.emoji}</span>}
                  {c.title}
                </Badge>
              </Link>
            ))}
          </div>
        )}

        {/* Footer Actions & Reactions */}
        <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2 pt-1">
          <div className="flex flex-wrap items-center gap-1.5">
            {share.reactions.map((r) => (
              <button
                key={r.emoji}
                type="button"
                onClick={() => reactionMutation.mutate(r.emoji)}
                className={cn(
                  'inline-flex min-h-[34px] items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-all cursor-pointer',
                  r.reactedByMe
                    ? 'border-pink-500/45 bg-pink-500/15 text-pink-200'
                    : 'border-white/10 bg-[#1B1B28] text-[#D7D7E5] hover:border-white/25',
                )}
              >
                <span>{r.emoji}</span>
                <span className="tabular-nums">{r.count}</span>
              </button>
            ))}

            <button
              type="button"
              onClick={() => setShowPicker((p) => !p)}
              className="inline-flex min-h-[34px] items-center gap-1 rounded-full border border-white/10 bg-[#1B1B28] px-2.5 py-1 text-xs text-[#A1A1B5] hover:text-white cursor-pointer"
              aria-label="Add reaction"
            >
              <SmilePlus className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="flex items-center gap-1.5">
            <Button
              type="button"
              size="sm"
              className="h-8"
              onClick={() => playNow(share.track)}
            >
              <Play className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Play here</span>
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              className="h-8 px-2.5"
              onClick={() => addToQueue(share.track)}
              aria-label={`Add ${share.track.title} to queue`}
            >
              <ListPlus className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Queue</span>
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-8 w-8"
              onClick={() => playNext(share.track)}
              aria-label={`Play ${share.track.title} next`}
              title="Play next"
            >
              <SkipForward className="h-3.5 w-3.5" />
            </Button>
            <Link
              to={`/shares/${share.id}`}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl px-2.5 text-xs font-medium text-[#A1A1B5] hover:bg-white/6 hover:text-white"
            >
              <MessageCircle className="h-4 w-4" />
              <span className="tabular-nums">{share.commentCount}</span>
            </Link>
            <button
              type="button"
              onClick={() => setCollectionOpen(true)}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl px-2.5 text-xs font-medium text-[#A1A1B5] hover:bg-white/6 hover:text-white cursor-pointer"
              aria-label="Save to collection"
            >
              <BookmarkPlus className="h-4 w-4" />
              <span className="hidden sm:inline">Save</span>
            </button>
          </div>
        </div>

        {showPicker && (
          <div className="mt-2.5 flex flex-wrap gap-1.5 rounded-2xl border border-white/10 bg-[#0F0F17] p-2">
            {REACTION_EMOJIS.map((emoji) => (
              <button
                key={emoji}
                type="button"
                onClick={() => reactionMutation.mutate(emoji)}
                className="flex h-9 w-9 items-center justify-center rounded-xl text-lg transition-transform hover:scale-115 hover:bg-white/8 cursor-pointer"
              >
                {emoji}
              </button>
            ))}
          </div>
        )}
      </div>

      <SaveToCollectionDialog
        open={collectionOpen}
        onOpenChange={setCollectionOpen}
        shareId={share.id}
        existingCollectionIds={share.collections.map((c) => c.id)}
      />
    </Card>
  );
}
