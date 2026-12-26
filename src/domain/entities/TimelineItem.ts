export type TimelineItemType = 'fuel' | 'service' | 'cost' | 'km';

export interface TimelineItem {
  key: string;
  type: TimelineItemType;
  id: string;
  dateTs: number;
  odometerKm: number | null;
  notes: string | null;
  amount: number | null;
  liters: number | null;
  category: string | null;
  serviceTypeName: string | null;
  serviceTypeTranslationKey: string | null;
  serviceTypeIcon: string | null;
  groupId: string | null;
}

export interface TimelineCursor {
  dateTs: number;
  odometerKm: number | null;
  id: string;
}

export interface TimelineFilter {
  vehicleId: string;
  types?: TimelineItemType[];
  includeWithoutKm?: boolean;
  dateFrom?: number;
  dateTo?: number;
  searchText?: string;
}

export interface TimelinePage {
  items: TimelineItem[];
  nextCursor: TimelineCursor | null;
}
