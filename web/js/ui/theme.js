const THEME_KEY = 'lc_theme';
const DENSITY_KEY = 'lc_density';

export function applyTheme(theme = 'light') {
  const mode = theme === 'dark' ? 'dark' : 'light';
  document.documentElement.setAttribute('data-theme', mode);
  localStorage.setItem(THEME_KEY, mode);
  return mode;
}

export function toggleTheme() {
  const cur = document.documentElement.getAttribute('data-theme') || 'light';
  return applyTheme(cur === 'dark' ? 'light' : 'dark');
}

export function applyDensity(density = 'comfortable') {
  const mode = density === 'compact' ? 'compact' : 'comfortable';
  document.documentElement.setAttribute('data-density', mode);
  localStorage.setItem(DENSITY_KEY, mode);
  return mode;
}

export function initThemeAndDensity() {
  applyTheme(localStorage.getItem(THEME_KEY) || 'light');
  applyDensity(localStorage.getItem(DENSITY_KEY) || 'comfortable');
}

