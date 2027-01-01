// What the passing of time rolls in a setting's region: its Difficulty die, the Danger die, and the Events, Weather, Encounter
// and Distance tables. The rules are setting_builder's Regional Modes of Play and Tracking Time, as its own time tracker plays
// them (tools/site_assets/time.js); a change to either is a change to both.
import { DAY, TURN, WATCH, isWide, tableOf, type Campaign, type GameMap, type Passing, type Place } from './model';
import { usesActionDice } from './rules';

export type Unit = 'day' | 'watch' | 'turn';
export type Due = 'Events' | 'Weather' | 'Encounter' | 'Distance';
const WEEK = 7;
const dayOf = (clock: number) => Math.floor(clock / DAY) + 1;

/** The map the party is on. */
export const mapOf = (c: Campaign): GameMap => { const id = tableOf(c); return c.maps.find((m) => m.id === id) ?? c.maps[0]!; };
/** The region the party is in, when the campaign plays by the rules that roll for it. A map that is no book's lies in the region the party came from. */
export const placeOf = (c: Campaign): Place | undefined => { const m = mapOf(c), id = usesActionDice(c) ? m.region ?? (m.source ? undefined : c.passing?.region) : undefined; return id ? c.places?.find((p) => p.id === id) : undefined; };
/** Days in SAFE regions, watches in WILD ones, turns in DANGEROUS ones. Without a region, the map's scale says. */
export const unitOf = (c: Campaign): Unit => { const p = placeOf(c); return p ? (p.rating === 'SAFE' ? 'day' : p.rating === 'WILD' ? 'watch' : 'turn') : isWide(mapOf(c)) ? 'watch' : 'turn'; };
/** Minutes until the next one begins. */
export const stepOf = (clock: number, unit: Unit) => (unit === 'turn' ? TURN : (unit === 'day' ? DAY : WATCH) - (clock % (unit === 'day' ? DAY : WATCH)));

/** A party that has just come in: Danger starts from 6 again. The weather is the same everywhere. */
export const entering = (region: string, was?: Passing): Passing => ({ region, danger: 6, events: 0, met: '', weather: was?.weather ?? { n: 0, until: 0 }, last: { title: '', text: '' }, ...(was?.map === undefined ? {} : { map: was.map }), ...(was?.stood ? { stood: was.stood } : {}) });
export const passingIn = (c: Campaign, p: Place): Passing => (c.passing?.region === p.id ? c.passing : entering(p.id, c.passing));

/** The table waiting to be rolled, if any. */
export function dueIn(c: Campaign, p: Place): Due | undefined {
  const t = passingIn(c, p), day = dayOf(c.clock);
  if (p.rating === 'SAFE') return !t.events || day - t.events >= WEEK ? 'Events' : undefined;
  if (p.rating === 'WILD') return day > t.weather.until ? 'Weather' : t.met || undefined;
  return undefined;
}
/** Severe weather puts the next Weather roll at Disadvantage. */
export const harder = (t: Passing, name: Due) => name === 'Weather' && t.weather.n === 1;

/** Danger comes one step nearer, and after 1 it starts again. */
export const lower = (danger: number) => (danger > 1 ? danger - 1 : 6);
/** What a Difficulty roll brings. The Danger die is the referee's alone: a player's failure only asks for it. */
export function moved(t: Passing, p: Place, n: number, player = false) {
  const outcome = n >= 4 ? 'SUCCESS' : n >= 2 ? 'COMPLICATION' : 'FAILURE'; let text = '';
  if (outcome === 'COMPLICATION') text = p.rating === 'DANGEROUS' ? 'Signs of danger: spend time avoiding it, or risk facing it.' : 'It costs time or another roll.';
  else if (outcome === 'FAILURE' && p.rating === 'DANGEROUS' && player) { t.waits = true; text = 'Danger waits for the referee.'; }
  else if (outcome === 'FAILURE' && p.rating === 'DANGEROUS') { t.danger = lower(t.danger); text = `Danger ${t.danger}: ${p.rows[t.danger] ?? ''}`; }
  else if (outcome === 'FAILURE') { if (p.rating === 'WILD') t.met = 'Encounter'; text = p.rating === 'WILD' ? 'An Encounter may come in the next watch.' : 'A random outcome, never an Events roll.'; }
  t.last = { title: `Difficulty ${n}, ${outcome}`, text };
}
/** What a table's roll brings. */
export function rolled(t: Passing, p: Place, name: Due, n: number, clock: number) {
  const hard = harder(t, name); let text = (name === 'Weather' ? p.weather : name === 'Distance' ? p.distance : p.rows)[n] ?? '';
  if (name === 'Weather') { t.weather = { n, until: dayOf(clock) + n - 1 }; text += ` Lasts ${n === 1 ? '1 day' : `${n} days`}.`; }
  else if (name === 'Events') t.events = dayOf(clock);
  else t.met = name === 'Encounter' ? 'Distance' : '';
  t.last = { title: `${name} ${n}${hard ? ', at Disadvantage' : ''}`, text };
}
/** The dots beside the clock: watches in the day, turns in the hour, or days since Events was last rolled. */
export function dots(c: Campaign): { at: number; of: number; label: string } {
  const unit = unitOf(c), p = placeOf(c), m = c.clock % DAY;
  if (unit === 'watch') { const at = Math.floor(m / WATCH); return { at, of: 6, label: `Watch ${at + 1} of 6 today` }; }
  if (unit === 'turn') { const at = Math.floor((m % 60) / TURN); return { at, of: 6, label: `Turn ${at + 1} of 6 this hour` }; }
  const since = p ? passingIn(c, p).events : 0;
  return { at: since ? Math.min(Math.max(dayOf(c.clock) - since, 0), WEEK - 1) : 0, of: WEEK, label: since ? `Events is rolled again on day ${since + WEEK}` : 'Events is due' };
}
export const weatherNow = (c: Campaign, p: Place) => { const { n, until } = passingIn(c, p).weather; return p.rating === 'WILD' && n && dayOf(c.clock) <= until ? `Weather to day ${until}: ${p.weather[n] ?? ''}` : ''; };
