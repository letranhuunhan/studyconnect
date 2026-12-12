import { Link, Outlet } from 'react-router-dom';
import ThemeSwitcher from './ThemeSwitcher.jsx';

export default function Layout() {
  return (
    <>
      <header className="topbar">
        <Link to="/" className="brand">ULC · HCMUS</Link>
        <ThemeSwitcher />
      </header>
      <main>
        <Outlet />
      </main>
    </>
  );
}
