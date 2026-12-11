/**
 * Money is stored as integer minor units ("cents"). 100 minor = $1.00.
 * Display currency name is cosmetic; sim never sees floats (TECH-006, ECO-07).
 */
import { assertSafe } from '../core/fixed';

export type Money = number;
export const MINOR_PER_MAJOR = 100;

export function money(major: number): Money {
  return assertSafe(Math.round(major * MINOR_PER_MAJOR), 'money');
}

export function formatMoney(m: Money): string {
  const sign = m < 0 ? '-' : '';
  const abs = Math.abs(m);
  const major = Math.floor(abs / MINOR_PER_MAJOR);
  const minor = abs % MINOR_PER_MAJOR;
  return `${sign}$${major.toLocaleString('en-US')}.${String(minor).padStart(2, '0')}`;
}
