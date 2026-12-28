import { useCallback, useEffect, useRef, useState } from 'react';
import { getDatabase } from '../data/db/database';
import { SQLiteTimelineRepo } from '../data/repositories/SQLiteTimelineRepo';
import type { TimelineCursor, TimelineFilter, TimelineItem, TimelineItemType } from '../domain/entities/TimelineItem';

const PAGE_SIZE = 40;
const SEARCH_DEBOUNCE_MS = 300;

export function useTimeline(filter: TimelineFilter) {
  const [items, setItems] = useState<TimelineItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(true);
  const [error, setError] = useState(false);
  const cursorRef = useRef<TimelineCursor | null>(null);
  const requestSeqRef = useRef(0);

  const [debouncedSearch, setDebouncedSearch] = useState(filter.searchText ?? '');
  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(filter.searchText ?? ''), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [filter.searchText]);

  const typesKey = filter.types?.join(',') ?? '';

  const load = useCallback(
    async (reset: boolean) => {
      const seq = ++requestSeqRef.current;

      if (reset) {
        setLoading(true);
        cursorRef.current = null;
      } else {
        setLoadingMore(true);
      }

      try {
        const types = typesKey ? (typesKey.split(',') as TimelineItemType[]) : undefined;
        const db = await getDatabase();
        const page = await new SQLiteTimelineRepo(db).fetchPage({
          vehicleId: filter.vehicleId,
          types,
          includeWithoutKm: filter.includeWithoutKm,
          dateFrom: filter.dateFrom,
          dateTo: filter.dateTo,
          searchText: debouncedSearch,
          cursor: reset ? null : cursorRef.current,
          limit: PAGE_SIZE
        });

        if (seq !== requestSeqRef.current) return;

        cursorRef.current = page.nextCursor;
        setHasMore(page.nextCursor !== null);
        setItems((prev) => (reset ? page.items : [...prev, ...page.items]));
        setError(false);
      } catch {
        if (seq === requestSeqRef.current) setError(true);
      } finally {
        if (seq === requestSeqRef.current) {
          setLoading(false);
          setLoadingMore(false);
        }
      }
    },
    [filter.vehicleId, typesKey, filter.includeWithoutKm, filter.dateFrom, filter.dateTo, debouncedSearch]
  );

  useEffect(() => {
    void load(true);
  }, [load]);

  const loadMore = useCallback(() => {
    if (!loading && !loadingMore && hasMore) void load(false);
  }, [load, loading, loadingMore, hasMore]);

  const refresh = useCallback(() => load(true), [load]);

  return { items, loading, loadingMore, hasMore, error, refresh, loadMore };
}
