import { useSyncExternalStore } from 'react';
import { THEME_OPTIONS, currentTheme, setTheme, subscribeTheme, type Theme } from '../theme';

/** 白 / 浅 / 深 三主题切换。负责人工作台、空间设计头部与师傅端帮助面板共用。 */
export default function ThemeSwitch() {
  const theme = useSyncExternalStore<Theme>(subscribeTheme, currentTheme, () => 'light');
  return (
    <div className="theme-switch" role="group" aria-label="界面主题">
      {THEME_OPTIONS.map((o) => (
        <button
          key={o.id}
          type="button"
          className="theme-btn"
          title={o.title}
          aria-pressed={theme === o.id}
          onClick={() => setTheme(o.id)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}