function getCategoryGradient(category: string): string {
  const key = category.trim().toLowerCase();
  if (key.includes('concert') || key.includes('music') || key.includes('festival')) {
    return 'from-[#14102b] via-[#1e1b4b] to-[#311042]';
  }
  if (key.includes('tech') || key.includes('conference') || key.includes('summit')) {
    return 'from-[#0b132b] via-[#132043] to-[#1e2952]';
  }
  if (key.includes('workshop') || key.includes('class')) {
    return 'from-[#0c1a24] via-[#122c34] to-[#1b3a4b]';
  }
  return 'from-[#111827] via-[#1e1b4b] to-[#1f2937]';
}

export interface EventArtworkProps {
  category: string;
  code: string;
  className?: string;
}

/**
 * Pure CSS + inline SVG geometric stage header tailored by event category,
 * avoiding external image dependencies while giving each card editorial depth.
 */
export function EventArtwork({ category, code, className = '' }: EventArtworkProps) {
  return (
    <div
      className={`relative flex items-start justify-between gap-2 overflow-hidden bg-gradient-to-br p-4 text-white ${getCategoryGradient(category)} ${className}`.trim()}
    >
      <div aria-hidden="true" className="stage-grid pointer-events-none absolute inset-0 opacity-60" />

      <svg
        aria-hidden="true"
        viewBox="0 0 240 120"
        className="pointer-events-none -right-6 -bottom-8 absolute h-32 w-48 opacity-25"
      >
        <circle cx="170" cy="80" r="68" fill="none" stroke="#818CF8" strokeWidth="1.5" />
        <circle cx="170" cy="80" r="44" fill="none" stroke="#C4B5FD" strokeWidth="1" strokeDasharray="4 4" />
        <path d="M20 105 Q 80 35, 160 75 T 235 45" fill="none" stroke="#E0E7FF" strokeWidth="1.2" />
      </svg>

      <span className="relative z-10 inline-flex rounded-full border border-white/20 bg-white/10 px-2.5 py-0.5 text-xs font-semibold tracking-wide text-white backdrop-blur-xs">
        {category}
      </span>
      <span className="relative z-10 rounded-md border border-white/15 bg-black/25 px-2 py-0.5 text-xs font-mono text-slate-200">
        {code}
      </span>
    </div>
  );
}
