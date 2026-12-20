export type TimelineItemType = 'fuel' | 'service' | 'cost' | 'km';

/**
 * One event of the merged vehicle timeline. There is intentionally no
 * timeline table - every item references an existing entry of its source.
 */
export interface TimelineItem {
  /** Stable unique key across all source types: `${type}:${id}`. */
  key: string;
  type: TimelineItemType;
  /** Source entry id. For grouped services this is the first entry of the group. */
  id: string;
  dateTs: number;
  odometerKm: number | null;
  notes: string | null;
  /** Cost of the entry, or the total cost of a grouped service visit. */
  amount: number | null;
  liters: number | null;
  category: string | null;
  /** For grouped services, names are joined with the unit separator (\\u001f). */
  serviceTypeName: string | null;
  /** For grouped services, translation keys are joined with the unit separator (\\u001f). */
  serviceTypeTranslationKey: string | null;
  serviceTypeIcon: string | null;
  groupId: string | null;
}

/** Keyset cursor: date desc, km desc, id desc. */
export interface TimelineCursor {
  dateTs: number;
  odometerKm: number | null;
  id: string;
}

export interface TimelineFilter {
  vehicleId: string;
  types?: TimelineItemType[];
  /** Default true. */
  includeWithoutKm?: boolean;
  dateFrom?: number;
  dateTo?: number;
  searchText?: string;
}

export interface TimelinePage {
  items: TimelineItem[];
  nextCursor: TimelineCursor | null;
}
