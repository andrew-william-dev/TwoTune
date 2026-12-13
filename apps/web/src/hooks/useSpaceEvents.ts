import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { SpaceSseEvent } from '@twotune/shared';
import { AUTH_QUERY_KEY } from './useAuth';

export function useSpaceEvents(enabled: boolean): void {
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!enabled || typeof EventSource === 'undefined') return;

    const es = new EventSource('/api/feed/stream', { withCredentials: true });

    const handleEvent = (raw: MessageEvent) => {
      let parsed: SpaceSseEvent | null = null;
      try {
        parsed = JSON.parse(raw.data) as SpaceSseEvent;
      } catch {
        return;
      }
      if (!parsed) return;

      switch (parsed.type) {
        case 'share:created':
          void queryClient.invalidateQueries({ queryKey: ['feed'] });
          void queryClient.invalidateQueries({ queryKey: ['stats'] });
          break;
        case 'reaction:toggled':
        case 'comment:created':
        case 'comment:deleted':
          void queryClient.invalidateQueries({ queryKey: ['feed'] });
          void queryClient.invalidateQueries({ queryKey: ['share', parsed.shareId] });
          void queryClient.invalidateQueries({ queryKey: ['stats'] });
          break;
        case 'collection:updated':
          void queryClient.invalidateQueries({ queryKey: ['collections'] });
          void queryClient.invalidateQueries({ queryKey: ['collection', parsed.collectionId] });
          void queryClient.invalidateQueries({ queryKey: ['feed'] });
          void queryClient.invalidateQueries({ queryKey: ['stats'] });
          break;
        case 'member:joined':
          void queryClient.invalidateQueries({ queryKey: AUTH_QUERY_KEY });
          break;
      }
    };

    const eventTypes: SpaceSseEvent['type'][] = [
      'share:created',
      'reaction:toggled',
      'comment:created',
      'comment:deleted',
      'collection:updated',
      'member:joined',
    ];

    for (const type of eventTypes) {
      es.addEventListener(type, handleEvent as EventListener);
    }

    return () => {
      for (const type of eventTypes) {
        es.removeEventListener(type, handleEvent as EventListener);
      }
      es.close();
    };
  }, [enabled, queryClient]);
}
