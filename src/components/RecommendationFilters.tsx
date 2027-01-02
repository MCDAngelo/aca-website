import React, { useEffect, useRef, useState } from 'react';
import { countPicks, FilterGroup, FilterOptions } from '../utils/recommendationFilters';

const GROUPS: { group: FilterGroup; title: string }[] = [
  { group: 'years', title: 'Year' },
  { group: 'types', title: 'Type' },
  { group: 'people', title: 'Recommended by' },
];

const FOCUS_RING = 'focus:outline-none focus:ring-2 focus:ring-library-teal';

interface FilterProps {
  options: FilterOptions;
  resultCount: number;
  onToggle: (group: FilterGroup, value: string) => void;
}

// A checkbox list per group; on phones it stays folded behind a button.
export const FilterPanel: React.FC<FilterProps> = ({ options, resultCount, onToggle }) => {
  const [open, setOpen] = useState(false);
  const ticked = GROUPS.reduce(
    (total, { group }) => total + options[group].filter((o) => o.selected).length,
    0
  );
  const panelRef = useRef<HTMLDivElement>(null);
  const wasOpen = useRef(false);

  // After closing, brings the top of the panel back so the results start in view
  useEffect(() => {
    if (wasOpen.current && !open) panelRef.current?.scrollIntoView();
    wasOpen.current = open;
  }, [open]);

  return (
    <div ref={panelRef}>
      <button
        type="button"
        className={`md:hidden w-full min-h-[44px] rounded-md border-2 border-library-wood text-library-brown font-medium ${open ? 'sticky top-0 z-10 bg-library-cream' : ''} ${FOCUS_RING}`}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        {open ? `Show ${countPicks(resultCount)}` : `Filters (${ticked})`}
      </button>
      <div className={open ? undefined : 'hidden md:block'}>
        {GROUPS.map(({ group, title }) => (
          <fieldset key={group} className="mt-4">
            <legend className="font-serif font-bold text-library-brown">{title}</legend>
            {options[group].map(({ value, label, note, count, selected }) => {
              const name = note ? `${label} (${note})` : label;
              return (
                <label
                  key={value}
                  className={`flex items-center gap-2 min-h-[44px] md:min-h-0 md:py-1 px-1 rounded cursor-pointer text-library-brown focus-within:ring-2 focus-within:ring-library-teal ${count === 0 ? 'opacity-70' : ''}`}
                >
                  <input
                    type="checkbox"
                    className="h-4 w-4 flex-shrink-0"
                    checked={selected}
                    onChange={() => onToggle(group, value)}
                    aria-label={`${name}, ${countPicks(count)}`}
                  />
                  <span className="min-w-0 flex-1 break-words">{name}</span>
                  <span
                    className={`text-sm ${count === 0 ? 'text-library-brown' : 'text-library-saddle'}`}
                  >
                    {count}
                  </span>
                </label>
              );
            })}
          </fieldset>
        ))}
      </div>
    </div>
  );
};

// The result count and the ticked choices, each removable.
export const FilterPills: React.FC<
  FilterProps & { onClear: () => void; countRef?: React.RefObject<HTMLParagraphElement | null> }
> = ({ options, resultCount, onToggle, onClear, countRef }) => {
  const ownRef = useRef<HTMLParagraphElement>(null);
  const ref = countRef ?? ownRef;
  // A pill or "Clear all" disappears when used, so focus moves to the count beside it
  const focusCount = () => ref.current?.focus({ preventScroll: true });
  const anyTicked = GROUPS.some(({ group }) => options[group].some((o) => o.selected));

  return (
    <div className="flex flex-wrap items-center gap-2">
      <p
        ref={ref}
        tabIndex={-1}
        className={`text-library-saddle mr-2 rounded ${FOCUS_RING}`}
        aria-live="polite"
      >
        {countPicks(resultCount)}
      </p>
      {GROUPS.map(({ group }) =>
        options[group]
          .filter((o) => o.selected)
          .map(({ value, label }) => (
            <button
              key={`${group}-${value}`}
              type="button"
              className={`inline-flex items-center gap-2 min-h-[44px] md:min-h-0 md:py-1 px-3 rounded-full border border-library-wood bg-library-parchment text-sm text-library-brown ${FOCUS_RING}`}
              aria-label={`Remove filter ${label}`}
              onClick={() => {
                focusCount();
                onToggle(group, value);
              }}
            >
              {label}
              <span aria-hidden="true">×</span>
            </button>
          ))
      )}
      {anyTicked && (
        <button
          type="button"
          className={`min-h-[44px] md:min-h-0 md:py-1 px-2 rounded text-sm text-library-saddle underline ${FOCUS_RING}`}
          onClick={() => {
            focusCount();
            onClear();
          }}
        >
          Clear all
        </button>
      )}
    </div>
  );
};
