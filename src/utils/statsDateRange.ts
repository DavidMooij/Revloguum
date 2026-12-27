import { MS_PER_DAY } from '../domain/constants';
import { dateRangeFromPreset, type DateRangePreset } from './date';

export type StatsRangePreset = DateRangePreset | 'custom';

export interface StatsDateRange {
  from?: number;
  to?: number;
}

export function startOfLocalDay(ts: number): number {
  const date = new Date(ts);
  date.setHours(0, 0, 0, 0);
  return date.getTime();
}

export function endOfLocalDay(ts: number): number {
  const date = new Date(ts);
  date.setHours(23, 59, 59, 999);
  return date.getTime();
}

export function defaultCustomRange(nowTs = Date.now()): { fromTs: number; toTs: number } {
  return {
    fromTs: startOfLocalDay(nowTs - 29 * MS_PER_DAY),
    toTs: endOfLocalDay(nowTs)
  };
}

export function resolveStatsDateRange(
  preset: StatsRangePreset,
  customFromTs: number,
  customToTs: number
): StatsDateRange {
  if (preset === 'custom') {
    const lower = Math.min(customFromTs, customToTs);
    const upper = Math.max(customFromTs, customToTs);
    return { from: startOfLocalDay(lower), to: endOfLocalDay(upper) };
  }

  const range = dateRangeFromPreset(preset);
  return { from: range.from, to: range.to };
}
