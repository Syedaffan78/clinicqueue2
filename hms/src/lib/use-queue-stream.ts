'use client';

import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';

/**
 * Subscribes to Server-Sent Events for instant queue & OPD status updates,
 * invalidating the matching React Query keys without aggressive polling.
 */
export function useQueueStream(options: { slug?: string; queryKey: string[] }) {
  const qc = useQueryClient();
  const { slug, queryKey } = options;
  const keyStr = queryKey.join(':');

  useEffect(() => {
    if (typeof EventSource === 'undefined') return;
    const url = slug
      ? `/api/public/queue/stream?slug=${encodeURIComponent(slug)}`
      : '/api/queue/stream';
    if (slug === '') return;

    const es = new EventSource(url);
    es.onmessage = () => {
      qc.invalidateQueries({ queryKey });
    };

    return () => {
      es.close();
    };
  }, [slug, keyStr, qc]);
}
