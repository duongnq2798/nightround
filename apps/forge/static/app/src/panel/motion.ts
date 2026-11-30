/**
 * The panel's one motion (nr-arrive, in panel/index.html) marks a triage result that arrives while
 * the panel is open. The result the panel opened with is part of the first paint, so it stays still:
 * a reviewer opens many requests a day and a slide on every open would only slow the reading.
 */
export const arrives = (openedWith: string | undefined, at: string): boolean => at !== openedWith;
