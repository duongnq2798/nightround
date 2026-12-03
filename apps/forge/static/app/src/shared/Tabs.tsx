import { type KeyboardEvent, useRef } from 'react';

/**
 * Tabs with the ARIA tabs pattern: arrows, Home and End move between them. The page owns the
 * panels and gives each `<idPrefix>-<name>` as the tab id and `<panelPrefix>-<name>` as its id
 * (the panel prefix is the id prefix with "tab" read as "panel").
 */
export function Tabs<T extends string>({
  tabs,
  labels,
  label,
  tab,
  onSelect,
  idPrefix,
}: {
  tabs: readonly T[];
  labels: Record<T, string>;
  label: string;
  tab: T;
  onSelect: (tab: T) => void;
  idPrefix: string;
}) {
  const refs = useRef<Partial<Record<T, HTMLButtonElement | null>>>({});
  const panelPrefix = idPrefix.replace(/tab$/, 'panel');
  const move = (event: KeyboardEvent) => {
    const at = tabs.indexOf(tab);
    const next =
      event.key === 'ArrowRight'
        ? tabs[(at + 1) % tabs.length]
        : event.key === 'ArrowLeft'
          ? tabs[(at - 1 + tabs.length) % tabs.length]
          : event.key === 'Home'
            ? tabs[0]
            : event.key === 'End'
              ? tabs[tabs.length - 1]
              : undefined;
    if (!next) return;
    event.preventDefault();
    onSelect(next);
    refs.current[next]?.focus();
  };
  return (
    <div className="nr-tabs" role="tablist" aria-label={label}>
      {tabs.map((name) => (
        <button
          key={name}
          ref={(node) => {
            refs.current[name] = node;
          }}
          type="button"
          role="tab"
          className="nr-tab"
          id={`${idPrefix}-${name}`}
          aria-selected={tab === name}
          aria-controls={`${panelPrefix}-${name}`}
          tabIndex={tab === name ? 0 : -1}
          onClick={() => onSelect(name)}
          onKeyDown={move}
        >
          {labels[name]}
        </button>
      ))}
    </div>
  );
}
