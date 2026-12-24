// Pictures people bring: token portraits, traced maps and imported ones. All are kept inside the campaign as data.
import type { Actor, Campaign, GameMap } from './model';

export const readAsUrl = (f: File) => new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result as string); r.onerror = no; r.readAsDataURL(f); });
export async function decode(src: string): Promise<HTMLImageElement> { const i = new Image(); i.src = src; await i.decode(); return i; }

/** Cuts a square out of a picture for a token, from the upper part of a tall one, where a face usually is. */
export async function tokenPicture(f: File): Promise<string> {
  const i = await decode(await readAsUrl(f)), side = Math.min(i.naturalWidth, i.naturalHeight), size = Math.min(256, side);
  if (!side) throw new Error('empty');
  const c = document.createElement('canvas'); c.width = c.height = size;
  const x = c.getContext('2d')!; x.imageSmoothingQuality = 'high';
  x.drawImage(i, (i.naturalWidth - side) / 2, (i.naturalHeight - side) * 0.15, side, side, 0, 0, size, size);
  return c.toDataURL('image/webp', 0.88); // a browser that cannot write WebP gives a PNG, which is as good
}
/** Large map pictures are packed smaller, since the whole campaign is written to the browser on every save. */
export async function packed(src: string): Promise<string> {
  if (src.length < 3e6) return src;
  const i = await decode(src), k = Math.min(1, 8000 / Math.max(i.naturalWidth, i.naturalHeight)), c = document.createElement('canvas');
  c.width = Math.round(i.naturalWidth * k); c.height = Math.round(i.naturalHeight * k);
  const x = c.getContext('2d'); if (!x) return src;
  x.drawImage(i, 0, 0, c.width, c.height);
  const out = c.toDataURL('image/webp', 0.9);
  return out.length > 1000 && out.length < src.length ? out : src;
}
/** The most a picture may take in a room, where each has to fit in one document. */
export const ROOM_PICTURE = 900_000;
/** Packs a picture smaller and smaller until it takes no more than `most`. */
export async function fitted(src: string, most: number): Promise<string> {
  if (src.length <= most) return src;
  const i = await decode(src);
  for (let side = Math.min(4000, Math.max(i.naturalWidth, i.naturalHeight)); side > 200; side *= 0.75) {
    const k = side / Math.max(i.naturalWidth, i.naturalHeight), c = document.createElement('canvas');
    c.width = Math.round(i.naturalWidth * k); c.height = Math.round(i.naturalHeight * k);
    c.getContext('2d')!.drawImage(i, 0, 0, c.width, c.height);
    const out = c.toDataURL('image/webp', 0.8); if (out.length > 1000 && out.length <= most) return out;
  }
  throw new Error('That picture is too large for a room.');
}
/** The campaign with every picture small enough for a room. */
export async function fitForRoom(c: Campaign): Promise<Campaign> {
  const maps = await Promise.all(c.maps.map(async (m) => (m.image ? { ...m, image: { ...m.image, src: await fitted(m.image.src, ROOM_PICTURE) } } : m)));
  const actors = await Promise.all(c.actors.map(async (a) => (a.pic ? { ...a, pic: await fitted(a.pic, 200_000) } : a)));
  return { ...c, maps, actors };
}
/** Loads everything a finished picture of the map will show, and hands back a way to look each one up. */
export async function loadPictures(map: GameMap, tokens: Actor[]): Promise<(src: string) => HTMLImageElement | null> {
  const srcs = new Set([...(map.image ? [map.image.src] : []), ...tokens.flatMap((a) => (a.pic ? [a.pic] : []))]), got = new Map<string, HTMLImageElement>();
  await Promise.all([...srcs].map(async (s) => { try { got.set(s, await decode(s)); } catch { /* drawn without it */ } }));
  return (s) => got.get(s) ?? null;
}
