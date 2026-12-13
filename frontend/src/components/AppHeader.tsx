import { NavLink, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';

export interface AppHeaderProps {
  title: string;
  subtitle?: string;
}

function navLinkClassName({ isActive }: { isActive: boolean }): string {
  return [
    'inline-flex items-center rounded-lg px-3.5 py-2 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 focus-visible:ring-offset-2 focus-visible:ring-offset-[#0b1020]',
    isActive
      ? 'bg-indigo-500 text-white shadow-xs'
      : 'text-slate-300 hover:bg-white/10 hover:text-white',
  ].join(' ');
}

/**
 * Shared dark editorial top bar + hero header band for authenticated views.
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
    <header className="stage-surface relative overflow-hidden border-b border-white/10 text-white">
      <div aria-hidden="true" className="stage-grid pointer-events-none absolute inset-0" />

      <div className="relative z-10 mx-auto max-w-6xl px-4 sm:px-6">
        <div className="flex flex-col gap-3 border-b border-white/10 py-3.5 md:flex-row md:items-center md:justify-between">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-500 text-white shadow-xs ring-1 ring-white/20">
              <svg aria-hidden="true" viewBox="0 0 20 20" fill="currentColor" className="h-4 w-4">
                <path d="M2 6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v2a2 2 0 1 0 0 4v2a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-2a2 2 0 1 0 0-4V6Z" />
              </svg>
            </span>
            <span className="text-base font-bold tracking-tight text-white">EventPass</span>
            {isAdmin && (
              <span className="inline-flex items-center rounded-full border border-indigo-400/35 bg-indigo-500/20 px-2.5 py-0.5 text-[11px] font-semibold tracking-wide text-indigo-200 uppercase">
                Admin
              </span>
            )}
          </div>

          <nav aria-label="Primary navigation" className="flex flex-wrap items-center gap-1.5">
            <NavLink to="/events" className={navLinkClassName}>
              Upcoming Events
            </NavLink>
            <NavLink to="/bookings" className={navLinkClassName}>
              My Tickets
            </NavLink>
            {isAdmin && (
              <NavLink to="/admin" className={navLinkClassName}>
                Admin
              </NavLink>
            )}
            <button
              type="button"
              onClick={handleLogout}
              className="ml-auto inline-flex items-center rounded-lg border border-white/20 bg-white/5 px-3.5 py-2 text-sm font-medium text-slate-200 hover:bg-white/15 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 focus-visible:ring-offset-2 focus-visible:ring-offset-[#0b1020] md:ml-2"
            >
              Log out
            </button>
          </nav>
        </div>

        <div className="pt-7 pb-12 sm:pt-9 sm:pb-14">
          <h1 className="text-2xl font-bold tracking-tight text-white sm:text-4xl">{title}</h1>
          {subtitle && (
            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-300 sm:text-base">
              {subtitle}
            </p>
          )}
        </div>
      </div>
    </header>
  );
}
