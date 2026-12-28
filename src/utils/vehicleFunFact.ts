import type { TFunction } from 'i18next';
import { MS_PER_DAY } from '../domain/constants';

type VehicleType = 'car' | 'motorcycle' | 'other';

const LOW_MILEAGE_THRESHOLD_KM = 10000;
const MEDIUM_MILEAGE_THRESHOLD_KM = 100000;

export function getVehicleFunFact(t: TFunction, vehicleType: VehicleType, odometerKm: number) {
  let mileageKey: 'lowMileage' | 'mediumMileage' | 'highMileage';

  if (odometerKm < LOW_MILEAGE_THRESHOLD_KM) {
    mileageKey = 'lowMileage';
  } else if (odometerKm < MEDIUM_MILEAGE_THRESHOLD_KM) {
    mileageKey = 'mediumMileage';
  } else {
    mileageKey = 'highMileage';
  }

  const facts = t(`dashboard.funFacts.${vehicleType}.${mileageKey}`, {
    returnObjects: true
  }) as string[];

  if (!facts?.length) return '';
  const day = Math.floor(Date.now() / MS_PER_DAY);

  const index = (odometerKm + day) % facts.length;
  return facts[index];
}
