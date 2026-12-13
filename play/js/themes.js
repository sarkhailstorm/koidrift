// Cosmetics: pond scenes and koi skins (see GAME_DESIGN.md §4). Bought with coins, except items
// marked `bundle`, which come with a store purchase. Pond themes are the long-term goal: a
// player who saves up affords the first around level 54 and three of them within the 200 levels;
// the rest come from the Daily Pond after that. Koi skins are priced alongside them. Skins never change a koi's colour, so they
// never change the puzzle: only its pattern, fins and shine.
export const THEMES = {
  spring: {
    name: 'Spring Garden', price: 0,
    bg: ['#d7f0d2', '#8fd0a0'], water: ['#68cfd0', '#2c8e9c'], rim: '#efe3c6', rimDark: '#c9b88f',
    ground: '#9fd49c', particle: 'petal', particleColor: '#ffffff', dark: false,
  },
  sakura: {
    name: 'Sakura', price: 1500,
    bg: ['#ffe8f0', '#f6b9cf'], water: ['#7dd6db', '#3b9aab'], rim: '#f7e6df', rimDark: '#d9b9ad',
    ground: '#f3c3d4', particle: 'petal', particleColor: '#ffb7cf', dark: false,
  },
  lotus: {
    name: 'Lotus Dawn', price: 2100,
    bg: ['#fff0e0', '#f9c0a8'], water: ['#6fd3c9', '#2f8f9c'], rim: '#fbe9dc', rimDark: '#dcb9a2',
    ground: '#f6c7ae', particle: 'petal', particleColor: '#ffd1e3', dark: false,
  },
  autumn: {
    name: 'Autumn Maple', price: 2700,
    bg: ['#ffe6c2', '#eba066'], water: ['#56b5bd', '#24707f'], rim: '#efdcb9', rimDark: '#c9a978',
    ground: '#e7b27a', particle: 'leaf', particleColor: '#e0602f', dark: false,
  },
  bamboo: {
    name: 'Bamboo Mist', price: 3300,
    bg: ['#e4f5dc', '#7fb98a'], water: ['#5fc2b0', '#1f7a72'], rim: '#e6efd0', rimDark: '#a9bd8c',
    ground: '#8cc48a', particle: 'leaf', particleColor: '#4f9a3c', dark: false,
  },
  moon: {
    name: 'Moonlight', price: 3900,
    bg: ['#24345f', '#0c1330'], water: ['#2a6f8c', '#0f3a50'], rim: '#69769a', rimDark: '#454f70',
    ground: '#1d2a4d', particle: 'firefly', particleColor: '#fff3a1', dark: true,
  },
  winter: {
    name: 'Winter Snow', price: 4500,
    bg: ['#f2f8ff', '#a9c6e8'], water: ['#7cc6e6', '#2d7fae'], rim: '#ffffff', rimDark: '#b9cde3',
    ground: '#cfe0f2', particle: 'snow', particleColor: '#ffffff', dark: false,
  },
  sunset: {
    name: 'Golden Sunset', price: 5200,
    bg: ['#ffd9a0', '#e86f6f'], water: ['#4fa7c4', '#2a4f86'], rim: '#ffe7c2', rimDark: '#d9a36f',
    ground: '#f2a57a', particle: 'firefly', particleColor: '#ffe2a8', dark: false,
  },
  royal: {
    name: 'Royal Pond', price: 0, bundle: 'royal_pond',
    bg: ['#3a1f5c', '#120a26'], water: ['#3d6fb8', '#1b2f6b'], rim: '#e8c66a', rimDark: '#a8802a',
    ground: '#2a1745', particle: 'sparkle', particleColor: '#ffe08a', dark: true,
  },
};

export const SKINS = {
  classic: { name: 'Classic', price: 0, desc: 'Soft spots, like a real koi' },
  dots: { name: 'Polka', price: 1200, desc: 'Playful round spots' },
  tiger: { name: 'Tiger', price: 1800, desc: 'Bold stripes' },
  butterfly: { name: 'Butterfly', price: 2400, desc: 'Long flowing fins' },
  shimmer: { name: 'Shimmer', price: 3300, desc: 'Scales that catch the light' },
  starry: { name: 'Starry', price: 4200, desc: 'Twinkling stars' },
  royal: { name: 'Royal Gold', price: 0, bundle: 'royal_pond', desc: 'Golden fins and a crown of light' },
};

export function applyThemeToDocument(theme) {
  const root = document.documentElement;
  root.style.setProperty('--bg-a', theme.bg[0]);
  root.style.setProperty('--bg-b', theme.bg[1]);
  root.classList.toggle('theme-dark', theme.dark);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', theme.bg[1]);
}
