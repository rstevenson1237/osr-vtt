// The maps of a setting's book, for a table that was set up from it. setting_builder writes the list in tools/build_site.py, as
// tabletop/index.json beside the regions' own files; a change to the format is a change to both.
import { list, str } from '../map/items';
import { slug } from './region';

export interface Shelf { book: string; regions: { code: string; name: string; file: string; maps: { id: string; name: string }[] }[] }
export function shelfFrom(j: any, at: string): Shelf {
  if (j?.format !== 'setting-tabletop-list') throw new Error('That is not a list of maps.');
  return { book: slug(j.setting), regions: list(j.regions, 500).map((r) => ({ code: str(r.code, '', 90), name: str(r.name, '', 200), file: new URL(encodeURIComponent(str(r.code, '', 90)) + '.json', at).href, maps: list(r.maps, 50).map((m) => ({ id: slug(m.id), name: str(m.name, '', 200) })) })) };
}
/** Only a page of this same site is ever fetched. */
export async function readShelf(path: string): Promise<Shelf> {
  const url = new URL(path, location.href);
  if (url.origin !== location.origin) throw new Error('That list is on another site.');
  const got = await fetch(url); if (!got.ok) throw new Error('That list could not be fetched.');
  return shelfFrom(await got.json(), url.href);
}
