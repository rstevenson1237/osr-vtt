// The rooms this browser has been in and the name used there, remembered for both sites: they share an address.
export interface RoomSeen { id: string; name: string; referee: boolean; at: number;
  /** The books it plays, or that its maps came from. */
  books?: string[] }
const ROOMS = 'solo-vtt:rooms', NAME = 'solo-vtt:name';
/** The latest first. */
export function roomsSeen(): RoomSeen[] { try { const all = JSON.parse(localStorage.getItem(ROOMS) ?? '[]'); return Array.isArray(all) ? all.filter((r) => typeof r?.id === 'string' && typeof r.name === 'string') : []; } catch { return []; } }
export function sawRoom(r: Omit<RoomSeen, 'at'>) { try { localStorage.setItem(ROOMS, JSON.stringify([{ ...r, at: Date.now() }, ...roomsSeen().filter((x) => x.id !== r.id)].slice(0, 30))); } catch { /* storage is off */ } }
export function forgetRoom(id: string) { try { localStorage.setItem(ROOMS, JSON.stringify(roomsSeen().filter((x) => x.id !== id))); } catch { /* storage is off */ } }
export function myName(): string { try { return localStorage.getItem(NAME) ?? ''; } catch { return ''; } }
export function setMyName(name: string) { try { localStorage.setItem(NAME, name); } catch { /* storage is off */ } }
