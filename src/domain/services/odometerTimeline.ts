export type OdometerEntrySource = 'fuel' | 'service';

export interface OdometerTimelineBoundary {
  odometerKm: number;
  dateTs: number;
  source: OdometerEntrySource;
}

export interface OdometerTimelineBounds {
  previous: OdometerTimelineBoundary | null;
  next: OdometerTimelineBoundary | null;
}

export type OdometerTimelineIssue =
  | ({ kind: 'belowPrevious'; boundaryKm: number } & OdometerTimelineBoundary)
  | ({ kind: 'aboveNext'; boundaryKm: number } & OdometerTimelineBoundary);

export function validateOdometerInTimeline(odometerKm: number, bounds: OdometerTimelineBounds): OdometerTimelineIssue | null {
  if (bounds.previous && odometerKm < bounds.previous.odometerKm) {
    return {
      kind: 'belowPrevious',
      boundaryKm: bounds.previous.odometerKm,
      ...bounds.previous
    };
  }
  if (bounds.next && odometerKm > bounds.next.odometerKm) {
    return {
      kind: 'aboveNext',
      boundaryKm: bounds.next.odometerKm,
      ...bounds.next
    };
  }
  return null;
}
