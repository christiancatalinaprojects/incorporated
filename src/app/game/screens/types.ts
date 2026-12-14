/** View state shared by screens (not saved with the run). */
import type { GearSort, RosterSort } from '../qol';

export type Tab = 'floor' | 'team' | 'company';
export type ShopSort = 'shelf' | 'price' | 'slot' | 'rarity';

export interface UiState {
  rosterSort: RosterSort;
  gearSort: GearSort;
  shopSort: ShopSort;
  hideUnaffordable: boolean;
  /** Glossary search text; null = closed. */
  glossary: string | null;
}

export const defaultUi = (): UiState => ({ rosterSort: 'default', gearSort: 'slot', shopSort: 'shelf', hideUnaffordable: false, glossary: null });
