import { useQuery } from '@tanstack/react-query';
import { healthResponseSchema } from '@groupmatch/shared';
import { apiGet } from './client';

export function useHealth() {
  return useQuery({
    queryKey: ['health'],
    queryFn: () => apiGet('/health', healthResponseSchema),
    retry: false,
  });
}
