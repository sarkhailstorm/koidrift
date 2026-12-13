// The level map: levels come in "ponds" of 20. More ponds ship in updates (raise MAX_LEVEL and
// add names below; levels past 200 already generate, they just need to be checked by the tests).

export const PER_POND = 20;
export const MAX_LEVEL = 200;

export const PONDS = [
  { name: 'Lily Lagoon', color: '#3fbf8f', icon: '🪷' },
  { name: 'Bamboo Brook', color: '#5aa83c', icon: '🎋' },
  { name: 'Sakura Springs', color: '#f77fb0', icon: '🌸' },
  { name: 'Maple Falls', color: '#e8743b', icon: '🍁' },
  { name: 'Lotus Lake', color: '#9d68e0', icon: '🌺' },
  { name: 'Moonlight Marsh', color: '#4e6bd6', icon: '🌙' },
  { name: 'Jade Gardens', color: '#1f9c8f', icon: '🍃' },
  { name: 'Misty Mountain', color: '#6f8aa6', icon: '⛰️' },
  { name: 'Golden Temple', color: '#e0a21b', icon: '⛩️' },
  { name: "Dragon's Pool", color: '#d9453b', icon: '🐉' },
];

/** Reward for finishing every level of a pond (claimed once, from the map). */
export function pondReward(i) {
  return { coins: 100 + i * 35, boosters: 1, hints: 2 };
}

/** 0-based pond index of level n. */
export function pondOf(n) {
  return Math.floor((Math.min(n, MAX_LEVEL) - 1) / PER_POND);
}

export function pondRange(i) {
  return [i * PER_POND + 1, (i + 1) * PER_POND];
}

export function pondCount() {
  return Math.ceil(MAX_LEVEL / PER_POND);
}
