import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { SpaceSseEvent } from '@twotune/shared';
import { AUTH_QUERY_KEY } from './useAuth';

export function useSpaceEvents(enabled: boolean): void {
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!enabled) return;

    const refreshSpaceQueries = () => {
      void queryClient.invalidateQueries({ queryKey: ['feed'] });
      void queryClient.invalidateQueries({ queryKey: ['share'] });
      void queryClient.invalidateQueries({ queryKey: ['collections'] });
      void queryClient.invalidateQueries({ queryKey: ['collection'] });
      void queryClient.invalidateQueries({ queryKey: ['stats'] });
      void queryClient.invalidateQueries({ queryKey: AUTH_QUERY_KEY });
    };

    const refreshInterval = window.setInterval(() => {
      if (document.visibilityState === 'visible') refreshSpaceQueries();
    }, 15_000);

    if (__VERCEL_DEPLOYMENT__ || typeof EventSource === 'undefined') {
      return () => window.clearInterval(refreshInterval);
    }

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
      window.clearInterval(refreshInterval);
      for (const type of eventTypes) {
        es.removeEventListener(type, handleEvent as EventListener);
      }
      es.close();
    };
  }, [enabled, queryClient]);
}
