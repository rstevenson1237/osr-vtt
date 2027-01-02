// The maps of a setting's book, for the campaign that is one with it. setting_builder writes the list in tools/build_site.py, as
// tabletop/index.json beside the regions' own files; a change to the format is a change to both. A map drawn in hexes is marked `hexes` there, so that its icon is right before it is fetched.
import { list, str } from '../map/items';
import { newCampaign, newMap, type Campaign, type Passing } from './model';
import { joinRegion, readRegion, slug, type Region } from './region';

export interface Shelf { book: string; regions: { code: string; name: string; file: string; maps: { id: string; name: string; hexes?: boolean }[] }[] }
export function shelfFrom(j: any, at: string): Shelf {
  if (j?.format !== 'setting-tabletop-list') throw new Error('That is not a list of maps.');
  return { book: slug(j.setting), regions: list(j.regions, 500).map((r) => ({ code: str(r.code, '', 90), name: str(r.name, '', 200), file: new URL(encodeURIComponent(str(r.code, '', 90)) + '.json', at).href, maps: list(r.maps, 50).map((m) => ({ id: slug(m.id), name: str(m.name, '', 200), ...(m.hexes === true ? { hexes: true } : {}) })) })) };
}
type Listed = Shelf['regions'][number];
export async function fetchRegion(r: Listed): Promise<Region> {
  const got = await fetch(r.file).catch(() => null), j: unknown = got?.ok ? await got.json().catch(() => null) : null;
  if (!j) throw new Error(`The maps of ${r.name || r.code} could not be fetched. Check the connection and try again.`);
  return readRegion(j);
}
/** A new campaign of a book, with the maps of the region its party is in, or of the book's first. */
export async function bookCampaign(maps: string, title: string, at?: Passing): Promise<Campaign> {
  const shelf = await readShelf(maps).catch(() => { throw new Error("The book's maps could not be reached. Check the connection and try again."); });
  const from = shelf.regions.find((r) => `${shelf.book}/${r.code}` === at?.region) ?? shelf.regions[0];
  if (!from) throw new Error('That book has no maps yet.');
  const r = await fetchRegion(from), c: Campaign = { ...newCampaign(title.slice(0, 200) || r.title, newMap('square', ''), 'action'), maps: [], clock: 0, book: { id: shelf.book, brought: [], maps } };
  const { first } = joinRegion(c, r);
  return { ...c, mapId: c.maps.find((m) => m.source === `${shelf.book}/${at?.map}`)?.id ?? first };
}
/** Only a page of this same site is ever fetched. */
export async function readShelf(path: string): Promise<Shelf> {
  const url = new URL(path, location.href);
  if (url.origin !== location.origin) throw new Error('That list is on another site.');
  const got = await fetch(url); if (!got.ok) throw new Error('That list could not be fetched.');
  return shelfFrom(await got.json(), url.href);
}
