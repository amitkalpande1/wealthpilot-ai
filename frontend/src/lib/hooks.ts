'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from './api';
import { useScope } from './scope';

/** Query helper that appends the current scope (me/family) to the path. */
export function useScopedQuery<T>(key: string[], path: string, enabled = true) {
  const { scope } = useScope();
  const sep = path.includes('?') ? '&' : '?';
  return useQuery({
    queryKey: [...key, scope],
    queryFn: () => api.get<T>(`${path}${sep}scope=${scope}`),
    enabled,
  });
}

export function useApiQuery<T>(key: string[], path: string, enabled = true) {
  return useQuery({ queryKey: key, queryFn: () => api.get<T>(path), enabled });
}

/** Mutation that invalidates the given key prefixes on success. */
export function useInvalidatingMutation<TArgs, TResult = unknown>(
  fn: (args: TArgs) => Promise<TResult>,
  invalidate: string[][],
  onDone?: () => void,
) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: () => {
      for (const key of invalidate) qc.invalidateQueries({ queryKey: key });
      onDone?.();
    },
  });
}
