/**
 * Single derivation of a vehicle's current odometer reading.
 *
 * The current stand is the maximum over every authoritative source:
 * the purchase (base) odometer and the odometer readings of fuel entries,
 * service entries and manual km updates. Entries below the current stand
 * therefore never lower it, while deleting the highest entry resets it.
 *
 * Every consumer (dashboard, service due dates, cost per km) reads the value
 * produced by this function via `vehicles.current_odometer`, which is
 * recalculated from these sources after each mutation.
 */
export interface OdometerSources {
  baseOdometer: number;
  fuelEntriesKm: number | null;
  serviceEntriesKm: number | null;
  kmUpdatesKm: number | null;
}

export function computeCurrentOdometer(sources: OdometerSources): number {
  return Math.max(sources.baseOdometer ?? 0, sources.fuelEntriesKm ?? 0, sources.serviceEntriesKm ?? 0, sources.kmUpdatesKm ?? 0);
}
