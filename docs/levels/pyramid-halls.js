table.level("HB The Pyramid's Halls", { origin: [9, 10] });
table.ask({
 "rooms": [
  {
   "code": "HB.1",
   "name": "The Shaft Foot"
  },
  {
   "code": "HB.2",
   "name": "The Loading Room"
  },
  {
   "code": "HB.3",
   "name": "The Guard Room"
  },
  {
   "code": "HB.4",
   "name": "The Long Hall"
  },
  {
   "code": "HB.5",
   "name": "The Captives' Pens"
  },
  {
   "code": "HB.6",
   "name": "The Feeding Cell"
  },
  {
   "code": "HB.7",
   "name": "The Cult Barracks"
  },
  {
   "code": "HB.8",
   "name": "The Snake People's Quarters"
  },
  {
   "code": "HB.9",
   "name": "The Treasury"
  },
  {
   "code": "HB.10",
   "name": "The Meat Larder"
  },
  {
   "code": "HB.11",
   "name": "The Priests' Study"
  },
  {
   "code": "HB.12",
   "name": "The Armoury"
  },
  {
   "code": "HB.13",
   "name": "The Sanctum Stair Head"
  },
  {
   "code": "HB.14",
   "name": "The Cistern"
  }
 ],
 "ways": [
  {
   "a": "HB.1",
   "b": "HB.2",
   "doors": [
    "door",
    "door"
   ]
  },
  {
   "a": "HB.2",
   "b": "HB.3",
   "doors": [
    "door",
    "door"
   ]
  },
  {
   "a": "HB.2",
   "b": "HB.4",
   "doors": [
    null,
    null
   ]
  },
  {
   "a": "HB.3",
   "b": "HB.4",
   "doors": [
    "door",
    "door"
   ]
  },
  {
   "a": "HB.4",
   "b": "HB.12",
   "doors": [
    "door",
    "door"
   ]
  },
  {
   "a": "HB.4",
   "b": "HB.7",
   "doors": [
    "door",
    "door"
   ]
  },
  {
   "a": "HB.4",
   "b": "HB.5",
   "doors": [
    "door",
    "door"
   ]
  },
  {
   "a": "HB.4",
   "b": "HB.8",
   "doors": [
    null,
    null
   ]
  },
  {
   "a": "HB.5",
   "b": "HB.6",
   "doors": [
    "door",
    "door"
   ]
  },
  {
   "a": "HB.5",
   "b": "HB.10",
   "doors": [
    "door",
    "door"
   ]
  },
  {
   "a": "HB.6",
   "b": "HB.10",
   "doors": [
    "secret",
    "secret"
   ]
  },
  {
   "a": "HB.6",
   "b": "HB.8",
   "doors": [
    "secret",
    "secret"
   ]
  },
  {
   "a": "HB.7",
   "b": "HB.14",
   "doors": [
    "door",
    null
   ]
  },
  {
   "a": "HB.8",
   "b": "HB.9",
   "doors": [
    "locked",
    "door"
   ]
  },
  {
   "a": "HB.8",
   "b": "HB.13",
   "doors": [
    "arch",
    "arch"
   ]
  },
  {
   "a": "HB.9",
   "b": "HB.11",
   "doors": [
    "secret",
    "secret"
   ]
  },
  {
   "a": "HB.11",
   "b": "HB.13",
   "doors": [
    "door",
    null
   ]
  },
  {
   "a": "HB.13",
   "b": "HB.14",
   "doors": [
    null,
    null
   ]
  }
 ],
 "exits": [
  {
   "room": "HB.1",
   "to": "HA.10",
   "kind": "shaft-up"
  },
  {
   "room": "HB.13",
   "to": "HC.1",
   "kind": "stairs-down"
  }
 ]
});
// the watch, east under the shaft: one long pillared hall that everything opens off
table.room('HB.1', { points: [[14, 4], [15.4, 4], [16, 4.6], [16, 5.4], [15.4, 6], [14, 6]], key: [14.5, 5.5] });
table.room('HB.2', { at: [11, 4], size: [3, 2] });
table.room('HB.4', { at: [8, 2], size: [2, 8], key: [9.5, 5.5] });
table.room('HB.3', { at: [10, 1], size: [3, 2] });
table.room('HB.12', { at: [5, 3], size: [3, 2] });
table.room('HB.7', { at: [10, 7], size: [4, 3] });
// the pens, west: the larder and the cell share a wall
table.room('HB.5', { at: [3, 5], size: [4, 5], key: [5.5, 7.5] });
table.room('HB.10', { at: [1, 8], size: [2, 3] });
table.room('HB.6', { at: [3, 10], size: [2, 2] });
// the snake people, south: coils, not corners
table.room('HB.8', { shape: 'round', at: [3, 13], size: [4, 4], key: [4.5, 15.5] });
table.more('HB.8', { shape: 'round', at: [6, 12.5], size: [4, 4] });
table.more('HB.8', { shape: 'round', at: [4.7, 15.7], size: [2.6, 2.6] });
table.more('HB.8', { at: [4, 13], size: [1, 1] });
table.rock({ shape: 'round', at: [7.6, 14.4], size: [.8, .8] });
table.room('HB.13', { shape: 'octagon', at: [11, 12], size: [2, 2], key: [11.5, 13.5] });
table.room('HB.9', { shape: 'octagon', at: [11, 17], size: [3, 3] });
table.room('HB.11', { at: [14, 17], size: [3, 3], shape: 'rect' });
table.room('HB.14', { shape: 'cave', points: [[15, 11.5], [16.5, 10.8], [18, 12], [17.8, 14], [18, 15.4], [16.4, 16.2], [15, 15], [14.6, 13]], key: [15.5, 12.5] });
table.rock({ shape: 'cave', at: [16.2, 13.3], size: [.9, .9] });

table.way('HB.1', 'HB.2', { door: 'door' });
table.way('HB.2', 'HB.4', {});
table.way('HB.2', 'HB.3', { door: 'door' });
table.way('HB.3', 'HB.4', { door: 'door' });
table.way('HB.4', 'HB.12', { door: 'door' });
table.way('HB.4', 'HB.7', { door: 'door' });
table.way('HB.4', 'HB.5', { door: 'door' });
table.way('HB.5', 'HB.6', { door: 'door' });
table.way('HB.5', 'HB.10', { door: 'door' });
table.way('HB.6', 'HB.10', { door: 'secret' });
table.way('HB.6', 'HB.8', { door: 'secret', from: 's' });
table.way('HB.4', 'HB.8', { from: 's', to: 'n' });
table.way('HB.8', 'HB.13', { door: 'arch', to: 'w' });
table.way('HB.8', 'HB.9', { doors: ['locked', 'door'], line: [[9.5, 15.5], [10.5, 15.5], [10.5, 18.5], [11.5, 18.5]] });
table.way('HB.9', 'HB.11', { door: 'secret' });
table.way('HB.13', 'HB.11', { doors: [null, 'door'], from: 's', to: 'n', rough: true });
table.way('HB.13', 'HB.14', { from: 'e', to: 'w', rough: true });
table.way('HB.7', 'HB.14', { doors: ['door', null], to: 'n', rough: true });

table.exit('HB.1', 'HA.10', 'shaft-up', [15.4, 4.6]);
table.exit('HB.13', 'HC.1', 'stairs-down', [12.4, 12.6]);
// the pens' bars
table.wall([3, 6.5], [4.5, 6.5]); table.wall([3, 8], [4.5, 8]); table.wall([4.5, 5], [4.5, 5.6]); table.wall([4.5, 6.5], [4.5, 7.2]); table.wall([4.5, 8], [4.5, 8.8]);
for (const y of [3.5, 5, 6.5, 8, 9.3]) { table.mark('pillar', [8.35, y], { size: .5 }); table.mark('pillar', [9.65, y], { size: .5 }); }
table.mark('fire', [11.5, 12.5], { size: .8 });
for (const p of [[3.8, 14.5], [5.5, 13.8], [6, 17.4], [8.5, 15.9]]) table.mark('bed', p);
table.mark('chest', [12.5, 19.3]); table.mark('chest', [12.5, 17.7]);
table.mark('altar', [16.2, 18.5]); table.mark('table', [12.5, 2.5]);
table.mark('pool-filled', [16.6, 14.9], { size: 1.6 }); table.mark('pool-filled', [16.9, 12.4], { size: 1.3 });
for (const x of [11.5, 12.5, 13.5]) table.mark('bed', [x, 9.4]);
