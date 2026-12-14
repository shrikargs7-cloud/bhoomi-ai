import React, { useState } from 'react';
import { HelpCircle } from 'lucide-react';
import { TermDefinition } from '../lib/domainAnalytics';

interface TermBadgeProps {
  def: TermDefinition;
  dark?: boolean;
}

export const TermBadge: React.FC<TermBadgeProps> = ({ def, dark = false }) => {
  const [open, setOpen] = useState(false);

  return (
    <span
      className="relative inline-flex items-center"
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
    >
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setOpen((o) => !o);
        }}
        className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-bold transition cursor-pointer ${
          dark
            ? 'bg-emerald-900/80 text-emerald-200 border border-emerald-700/80 hover:bg-emerald-800'
            : 'bg-stone-100 text-stone-700 border border-stone-200 hover:border-emerald-500 hover:text-emerald-800'
        }`}
        aria-label={`Explain ${def.term}`}
      >
        <span>{def.shortLabel}</span>
        <HelpCircle className="w-2.5 h-2.5 opacity-75" />
      </button>

      {open && (
        <div
          className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 w-72 rounded-xl bg-stone-900 text-white p-3 shadow-2xl border border-emerald-700/50 z-50 text-left pointer-events-none"
          role="tooltip"
        >
          <p className="text-[11px] font-bold text-emerald-300 leading-snug">{def.term}</p>
          {def.kannada && (
            <p className="text-[10px] text-amber-300 font-semibold mt-0.5">{def.kannada}</p>
          )}
          <p className="text-[11px] text-stone-200 mt-1.5 leading-relaxed">{def.summary}</p>
          <p className="text-[10px] text-emerald-200/90 mt-1.5 pt-1.5 border-t border-stone-700 leading-relaxed">
            <strong>Why it matters:</strong> {def.impact}
          </p>
        </div>
      )}
    </span>
  );
};
