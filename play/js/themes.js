// Pond themes: cosmetic coin sinks (see GAME_DESIGN.md §4).
export const THEMES = {
  spring: {
    name: 'Spring Garden', price: 0,
    bg: ['#d7f0d2', '#8fd0a0'], water: ['#68cfd0', '#2c8e9c'], rim: '#efe3c6', rimDark: '#c9b88f',
    ground: '#9fd49c', particle: 'petal', particleColor: '#ffffff', dark: false,
  },
  sakura: {
    name: 'Sakura', price: 500,
    bg: ['#ffe8f0', '#f6b9cf'], water: ['#7dd6db', '#3b9aab'], rim: '#f7e6df', rimDark: '#d9b9ad',
    ground: '#f3c3d4', particle: 'petal', particleColor: '#ffb7cf', dark: false,
  },
  autumn: {
    name: 'Autumn Maple', price: 900,
    bg: ['#ffe6c2', '#eba066'], water: ['#56b5bd', '#24707f'], rim: '#efdcb9', rimDark: '#c9a978',
    ground: '#e7b27a', particle: 'leaf', particleColor: '#e0602f', dark: false,
  },
  moon: {
    name: 'Moonlight', price: 1400,
    bg: ['#24345f', '#0c1330'], water: ['#2a6f8c', '#0f3a50'], rim: '#69769a', rimDark: '#454f70',
    ground: '#1d2a4d', particle: 'firefly', particleColor: '#fff3a1', dark: true,
  },
};

export function applyThemeToDocument(theme) {
  const root = document.documentElement;
  root.style.setProperty('--bg-a', theme.bg[0]);
  root.style.setProperty('--bg-b', theme.bg[1]);
  root.classList.toggle('theme-dark', theme.dark);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', theme.bg[1]);
}
