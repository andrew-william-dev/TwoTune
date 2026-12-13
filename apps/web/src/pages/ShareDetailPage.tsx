import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  BookmarkPlus,
  ExternalLink,
  ListPlus,
  Music,
  Play,
  Send,
  SkipForward,
  Trash2,
} from 'lucide-react';
import {
  REACTION_EMOJIS,
  type CommentDto,
  type ReactionEmoji,
  type ShareCardDto,
} from '@twotune/shared';
import { SaveToCollectionDialog } from '@/components/feed/SaveToCollectionDialog';
import { useMusicPlayer } from '@/components/player/MusicPlayer';
import { UserAvatar } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { useToast } from '@/components/ui/toast';
import { apiFetch, ApiClientError } from '@/lib/api';
import { cn, formatDuration, formatRelativeTime } from '@/lib/utils';

export function ShareDetailPage({ currentUserId }: { currentUserId: string }) {
  const { shareId = '' } = useParams<{ shareId: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { pushToast } = useToast();
  const { playNow, addToQueue, playNext } = useMusicPlayer();
  const [commentBody, setCommentBody] = useState('');
  const [collectionOpen, setCollectionOpen] = useState(false);

  const detailQuery = useQuery({
    queryKey: ['share', shareId],
    enabled: Boolean(shareId),
    queryFn: () =>
      apiFetch<{ share: ShareCardDto; comments: CommentDto[] }>(
        `/api/shares/${shareId}`,
      ),
  });

  const reactionMutation = useMutation({
    mutationFn: (emoji: ReactionEmoji) =>
      apiFetch(`/api/shares/${shareId}/reactions`, {
        method: 'POST',
        body: JSON.stringify({ emoji }),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['share', shareId] });
      void queryClient.invalidateQueries({ queryKey: ['feed'] });
      void queryClient.invalidateQueries({ queryKey: ['stats'] });
    },
  });

  const commentMutation = useMutation({
    mutationFn: () =>
      apiFetch(`/api/shares/${shareId}/comments`, {
        method: 'POST',
        body: JSON.stringify({ body: commentBody.trim() }),
      }),
    onSuccess: () => {
      setCommentBody('');
      void queryClient.invalidateQueries({ queryKey: ['share', shareId] });
      void queryClient.invalidateQueries({ queryKey: ['feed'] });
      void queryClient.invalidateQueries({ queryKey: ['stats'] });
    },
    onError: (err) => {
      pushToast(
        err instanceof ApiClientError ? err.message : 'Could not post comment.',
        'error',
      );
    },
  });

  const deleteCommentMutation = useMutation({
    mutationFn: (commentId: string) =>
      apiFetch(`/api/shares/${shareId}/comments/${commentId}`, {
        method: 'DELETE',
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['share', shareId] });
      void queryClient.invalidateQueries({ queryKey: ['feed'] });
    },
  });

  if (detailQuery.isLoading) {
    return (
      <div className="mx-auto max-w-2xl space-y-4">
        <Skeleton className="h-10 w-32" />
        <Skeleton className="h-64 w-full" />
        <Skeleton className="h-40 w-full" />
      </div>
    );
  }

  if (detailQuery.isError || !detailQuery.data) {
    return (
      <Card className="mx-auto max-w-lg p-8 text-center">
        <p className="text-sm text-red-200">
          This shared song could not be found.
        </p>
        <Button
          variant="secondary"
          className="mt-4"
          onClick={() => navigate('/')}
        >
          Back to Feed
        </Button>
      </Card>
    );
  }

  const { share, comments } = detailQuery.data;

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <Button variant="ghost" size="sm" onClick={() => navigate(-1)}>
        <ArrowLeft className="h-4 w-4" />
        Back
      </Button>

      {/* Hero Track Card */}
      <Card className="overflow-hidden p-5 sm:p-6">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
          {share.track.artworkUrl ? (
            <img
              src={share.track.artworkUrl}
              alt={share.track.albumName}
              className="h-40 w-40 shrink-0 rounded-2xl object-cover shadow-2xl shadow-black/50 sm:h-44 sm:w-44"
            />
          ) : (
            <div className="flex h-40 w-40 shrink-0 items-center justify-center rounded-2xl bg-white/8">
              <Music className="h-12 w-12 text-[#A1A1B5]" />
            </div>
          )}

          <div className="min-w-0 flex-1 space-y-2.5">
            <div>
              <h1 className="font-display text-2xl font-extrabold leading-tight sm:text-3xl">
                {share.track.title}
              </h1>
              <p className="mt-1 text-base text-[#D7D7E5]">
                {share.track.artists.map((a) => a.name).join(', ')}
              </p>
              <p className="mt-0.5 text-xs text-[#A1A1B5]">
                {share.track.albumName} ·{' '}
                <span className="tabular-nums">
                  {formatDuration(share.track.durationMs)}
                </span>
              </p>
            </div>

            <div className="flex flex-wrap gap-2 pt-1">
              <Button onClick={() => playNow(share.track)}>
                <Play className="h-4 w-4" />
                Play here
              </Button>
              <Button
                variant="secondary"
                onClick={() => addToQueue(share.track)}
              >
                <ListPlus className="h-4 w-4" />
                Add to queue
              </Button>
              <Button
                variant="ghost"
                onClick={() => playNext(share.track)}
                aria-label={`Play ${share.track.title} next`}
              >
                <SkipForward className="h-4 w-4" />
                Play next
              </Button>
              <Button asChild variant="spotify">
                <a
                  href={share.track.spotifyUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <ExternalLink className="h-4 w-4" />
                  Open in Spotify
                </a>
              </Button>
              <Button
                variant="secondary"
                onClick={() => setCollectionOpen(true)}
              >
                <BookmarkPlus className="h-4 w-4" />
                Save to Collection
              </Button>
            </div>
          </div>
        </div>

        {/* Sharer & Note */}
        <div className="mt-6 border-t border-white/8 pt-4">
          <div className="flex items-center gap-2.5">
            <UserAvatar
              displayName={share.sharedBy.displayName}
              avatarColor={share.sharedBy.avatarColor}
              size="sm"
            />
            <span className="text-xs text-[#A1A1B5]">
              Shared by{' '}
              <strong className="text-white">
                {share.sharedBy.displayName}
              </strong>{' '}
              · {new Date(share.createdAt).toLocaleString()}
            </span>
          </div>

          {share.note && (
            <p className="mt-3 rounded-2xl border border-violet-500/20 bg-violet-500/10 px-4 py-3 text-sm text-[#F4F4F8]">
              {share.note}
            </p>
          )}

          {share.collections.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-1.5">
              {share.collections.map((c) => (
                <Link key={c.id} to={`/collections/${c.id}`}>
                  <Badge variant="purple">
                    {c.emoji && <span>{c.emoji}</span>}
                    {c.title}
                  </Badge>
                </Link>
              ))}
            </div>
          )}
        </div>

        {/* Reaction Picker Bar */}
        <div className="mt-5 border-t border-white/8 pt-4">
          <p className="mb-2 text-xs font-medium text-[#A1A1B5]">Reactions</p>
          <div className="flex flex-wrap gap-2">
            {REACTION_EMOJIS.map((emoji) => {
              const existing = share.reactions.find((r) => r.emoji === emoji);
              const active = existing?.reactedByMe ?? false;
              const count = existing?.count ?? 0;
              return (
                <button
                  key={emoji}
                  type="button"
                  onClick={() => reactionMutation.mutate(emoji)}
                  className={cn(
                    'inline-flex min-h-[38px] items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm transition-all cursor-pointer',
                    active
                      ? 'border-pink-500/50 bg-pink-500/15 text-pink-200'
                      : 'border-white/10 bg-[#0F0F17] text-[#D7D7E5] hover:border-white/25',
                  )}
                >
                  <span>{emoji}</span>
                  {count > 0 && (
                    <span className="tabular-nums text-xs">{count}</span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </Card>

      {/* Comment Thread */}
      <Card className="p-5">
        <h2 className="font-display text-base font-bold">
          Comments ({comments.length})
        </h2>

        <div className="mt-4 space-y-3">
          {comments.length === 0 ? (
            <p className="py-4 text-center text-xs text-[#7D7D94]">
              No comments yet — start the conversation below.
            </p>
          ) : (
            comments.map((comment) => (
              <div
                key={comment.id}
                className="flex items-start justify-between gap-3 rounded-2xl border border-white/8 bg-[#0F0F17] p-3.5"
              >
                <div className="flex items-start gap-2.5 min-w-0">
                  <UserAvatar
                    displayName={comment.author.displayName}
                    avatarColor={comment.author.avatarColor}
                    size="sm"
                  />
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-semibold">
                        {comment.author.displayName}
                      </span>
                      <span className="text-[11px] text-[#7D7D94]">
                        {formatRelativeTime(comment.createdAt)}
                      </span>
                    </div>
                    <p className="mt-1 text-sm text-[#E4E4EE] whitespace-pre-wrap break-words">
                      {comment.body}
                    </p>
                  </div>
                </div>

                {comment.author.id === currentUserId && (
                  <button
                    type="button"
                    onClick={() => deleteCommentMutation.mutate(comment.id)}
                    className="rounded-lg p-1.5 text-[#7D7D94] hover:bg-white/8 hover:text-red-300 cursor-pointer"
                    aria-label="Delete comment"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            ))
          )}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!commentBody.trim()) return;
            commentMutation.mutate();
          }}
          className="mt-4 flex gap-2"
        >
          <Input
            placeholder="Write a reply..."
            value={commentBody}
            onChange={(e) => setCommentBody(e.target.value)}
            maxLength={1000}
          />
          <Button
            type="submit"
            disabled={!commentBody.trim() || commentMutation.isPending}
          >
            <Send className="h-4 w-4" />
          </Button>
        </form>
      </Card>

      <SaveToCollectionDialog
        open={collectionOpen}
        onOpenChange={setCollectionOpen}
        shareId={share.id}
        existingCollectionIds={share.collections.map((c) => c.id)}
      />
    </div>
  );
}
