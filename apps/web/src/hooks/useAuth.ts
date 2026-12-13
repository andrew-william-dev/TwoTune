import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { SpaceSummary, SpotifyConnectionSummary, UserSummary } from '@twotune/shared';
import { apiFetch, ApiClientError } from '@/lib/api';

export interface AuthMeResponse {
  user: UserSummary;
  space: SpaceSummary | null;
  spotify: SpotifyConnectionSummary;
  requiresCreationSecret?: boolean;
}

export const AUTH_QUERY_KEY = ['auth', 'me'] as const;

export function useAuthMe() {
  return useQuery<AuthMeResponse | null>({
    queryKey: AUTH_QUERY_KEY,
    queryFn: async () => {
      try {
        return await apiFetch<AuthMeResponse>('/api/auth/me');
      } catch (err) {
        if (err instanceof ApiClientError && err.status === 401) {
          return null;
        }
        throw err;
      }
    },
    staleTime: 60_000,
    retry: false,
  });
}

export function useLogout() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => apiFetch<void>('/api/auth/logout', { method: 'POST' }),
    onSuccess: () => {
      queryClient.setQueryData(AUTH_QUERY_KEY, null);
      queryClient.removeQueries({
        predicate: (query) => query.queryKey[0] !== 'auth',
      });
    },
  });
}
