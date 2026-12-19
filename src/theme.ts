/* 到位 28 · 界面主题：白 / 浅 / 深
 * 主题值挂在 <html data-theme="white|light|dark">，由 src/theme.css 的 --th-* 令牌生效。
 * 选择保存在 localStorage('dw-theme')，未选择时默认「浅」。
 */
export type Theme = 'white' | 'light' | 'dark';

export const THEME_OPTIONS: { id: Theme; label: string; title: string }[] = [
  { id: 'white', label: '白', title: '白 · 纯白高对比' },
  { id: 'light', label: '浅', title: '浅 · 浅青默认' },
  { id: 'dark', label: '深', title: '深 · 深色夜间' },
];

const KEY = 'dw-theme';
const EVENT = 'dw-themechange';
const META: Record<Theme, string> = { white: '#ffffff', light: '#007a69', dark: '#101616' };

function normalize(value: string | null | undefined): Theme {
  return value === 'white' || value === 'dark' || value === 'light' ? value : 'light';
}

export function currentTheme(): Theme {
  if (typeof document === 'undefined') return 'light';
  return normalize(document.documentElement.dataset.theme);
}

export function applyTheme(theme: Theme) {
  const root = document.documentElement;
  root.dataset.theme = theme;
  root.style.colorScheme = theme === 'dark' ? 'dark' : 'light';
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', META[theme]);
}

function storedTheme(): Theme {
  try {
    return normalize(localStorage.getItem(KEY));
  } catch {
    return 'light';
  }
}

export function initTheme() {
  applyTheme(storedTheme());
}

export function setTheme(theme: Theme) {
  const next = normalize(theme);
  try {
    localStorage.setItem(KEY, next);
  } catch {
    /* 隐私模式下仅当前页面生效 */
  }
  applyTheme(next);
  window.dispatchEvent(new Event(EVENT));
}

export function subscribeTheme(listener: () => void) {
  window.addEventListener(EVENT, listener);
  return () => window.removeEventListener(EVENT, listener);
}