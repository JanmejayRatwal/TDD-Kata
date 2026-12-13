import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';

export interface AppHeaderProps {
  title: string;
  subtitle?: string;
}

/**
 * Shared top navigation bar for authenticated application views.
 * Link labels avoid matching `/book/i` so event-card booking links remain unambiguous.
 */
export function AppHeader({ title, subtitle }: AppHeaderProps) {
  const navigate = useNavigate();
  const { isAdmin, logout } = useAuth();

  function handleLogout() {
    logout();
    navigate('/login', { replace: true });
  }

  return (
    <header className="border-b border-slate-200 bg-white">
      <div className="mx-auto flex max-w-6xl flex-col gap-4 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">{title}</h1>
          {subtitle && <p className="text-sm text-slate-600">{subtitle}</p>}
        </div>

        <nav aria-label="Primary navigation" className="flex flex-wrap items-center gap-3">
          <Link
            to="/events"
            className="rounded-lg px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100"
          >
            Upcoming Events
          </Link>
          <Link
            to="/bookings"
            className="rounded-lg px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100"
          >
            My Tickets
          </Link>
          {isAdmin && (
            <Link
              to="/admin"
              className="rounded-lg px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100"
            >
              Admin
            </Link>
          )}
          <button
            type="button"
            onClick={handleLogout}
            className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Log out
          </button>
        </nav>
      </div>
    </header>
  );
}
