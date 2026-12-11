// One icon set: 16 px grid, 1.5 stroke, round caps. Decorative: every icon sits next to a word.
const svg = (body: string) =>
  `<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${body}</svg>`;

export const ICONS = {
  mark: svg('<path d="M2 13h12"/><path d="M4 10.5 9.5 5l2.5 2.5L6.5 13"/>'),
  harm: svg('<path d="M8 2.5 14 13H2Z"/><path d="M8 6.5v3"/><path d="M8 11.5h.01"/>'),
  howto: svg(
    '<circle cx="8" cy="8" r="6"/><path d="M6.3 6.2a1.8 1.8 0 1 1 2.6 1.6c-.6.3-.9.7-.9 1.3"/><path d="M8 11.5h.01"/>',
  ),
  negated: svg('<circle cx="8" cy="8" r="6"/><path d="m4 12 8-8"/>'),
  possible: svg('<rect x="2.5" y="4.5" width="11" height="7" rx="1" stroke-dasharray="2 2"/>'),
  arrow: svg('<path d="M3 8h10"/><path d="m9 4 4 4-4 4"/>'),
} as const;
