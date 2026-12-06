import { Migration } from '../migrate';
import { init } from './0001_init';
import { recapCards } from './0002_recap_cards';

/** In the order they are applied. Append only. */
export const MIGRATIONS: Migration[] = [init, recapCards];
