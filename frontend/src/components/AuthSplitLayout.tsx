import type { ReactNode } from 'react';

export interface AuthSplitLayoutProps {
  title: string;
  subtitle: string;
  children: ReactNode;
  footer: ReactNode;
}

/**
 * Editorial split-screen authentication shell pairing a dark stage artwork panel
 * with a clean warm-surface form column.
 */
export function AuthSplitLayout({ title, subtitle, children, footer }: AuthSplitLayoutProps) {
  return (
    <main className="grid min-h-screen bg-[#f6f5f1] lg:grid-cols-12">
      <section className="stage-surface relative flex flex-col justify-between overflow-hidden px-6 py-8 text-white sm:px-10 lg:col-span-6 lg:px-14 lg:py-12">
        <div aria-hidden="true" className="stage-grid pointer-events-none absolute inset-0" />

        {/* Subtle geometric stage ring artwork */}
        <svg
          aria-hidden="true"
          viewBox="0 0 400 400"
          className="pointer-events-none -right-24 -bottom-24 absolute h-80 w-80 opacity-20 lg:h-[420px] lg:w-[420px]"
        >
          <circle cx="200" cy="200" r="180" fill="none" stroke="#818CF8" strokeWidth="1" />
          <circle cx="200" cy="200" r="130" fill="none" stroke="#A78BFA" strokeWidth="1" strokeDasharray="6 6" />
          <circle cx="200" cy="200" r="80" fill="none" stroke="#E0E7FF" strokeWidth="1" />
        </svg>

        <div className="relative z-10 flex items-center gap-2.5">
          <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-500 text-white shadow-sm ring-1 ring-white/20">
            <svg aria-hidden="true" viewBox="0 0 20 20" fill="currentColor" className="h-4 w-4">
              <path d="M2 6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v2a2 2 0 1 0 0 4v2a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-2a2 2 0 1 0 0-4V6Z" />
            </svg>
          </span>
          <span className="text-base font-bold tracking-tight text-white">EventPass</span>
        </div>

        <div className="relative z-10 my-8 max-w-lg space-y-5 lg:my-0">
          <p className="inline-flex items-center rounded-full border border-indigo-400/30 bg-indigo-500/15 px-3 py-1 text-xs font-semibold tracking-wider text-indigo-200 uppercase">
            Live Events &amp; Instant Passes
          </p>
          <h2 className="text-3xl font-bold tracking-tight text-white sm:text-4xl lg:text-5xl lg:leading-[1.1]">
            Reserve seats for unforgettable live experiences.
          </h2>
          <p className="text-sm leading-relaxed text-slate-300 sm:text-base">
            Discover upcoming concerts, conferences, and workshops with real-time seat
            availability and instant digital ticket management.
          </p>
        </div>

        <div className="relative z-10 hidden grid-cols-3 gap-4 border-t border-white/10 pt-6 text-xs text-slate-300 sm:grid">
          <div>
            <p className="font-semibold text-white">Real-time seats</p>
            <p className="mt-1 text-slate-400">Protected inventory at checkout</p>
          </div>
          <div>
            <p className="font-semibold text-white">Instant pass ID</p>
            <p className="mt-1 text-slate-400">Clear pricing &amp; booking history</p>
          </div>
          <div>
            <p className="font-semibold text-white">Flexible cancel</p>
            <p className="mt-1 text-slate-400">Release seats prior to start time</p>
          </div>
        </div>
      </section>

      <section className="flex items-center justify-center px-4 py-10 sm:px-8 lg:col-span-6 lg:px-14">
        <div className="w-full max-w-md rounded-2xl border border-stone-200/90 bg-white p-6 shadow-xl shadow-slate-900/5 sm:p-9">
          <header className="mb-7 space-y-1.5">
            <h1 className="text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl">
              {title}
            </h1>
            <p className="text-sm text-slate-600">{subtitle}</p>
          </header>

          {children}

          <div className="mt-7 border-t border-stone-100 pt-5 text-center text-sm text-slate-600">
            {footer}
          </div>
        </div>
      </section>
    </main>
  );
}
