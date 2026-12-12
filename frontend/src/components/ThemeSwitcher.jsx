import { useTheme } from '../context/ThemeContext.jsx';

export default function ThemeSwitcher() {
  const { theme, setTheme } = useTheme();
  return (
    <div className="theme-switch" role="group" aria-label="Chế độ giao diện">
      <button aria-pressed={theme === 'light'} onClick={() => setTheme('light')}>Light</button>
      <button aria-pressed={theme === 'dark'} onClick={() => setTheme('dark')}>Dark</button>
    </div>
  );
}
