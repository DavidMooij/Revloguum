export interface OdometerSources {
  baseOdometer: number;
  fuelEntriesKm: number | null;
  serviceEntriesKm: number | null;
  kmUpdatesKm: number | null;
}

export function computeCurrentOdometer(sources: OdometerSources): number {
  return Math.max(sources.baseOdometer ?? 0, sources.fuelEntriesKm ?? 0, sources.serviceEntriesKm ?? 0, sources.kmUpdatesKm ?? 0);
}
