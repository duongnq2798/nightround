/**
 * One CSV cell. A value that a spreadsheet would read as a formula (leading `= + - @`, a tab or a
 * carriage return, even after spaces) gets a leading apostrophe; a cell with a comma, quote or
 * newline is quoted. Shared by the CLI's report and the Night round export.
 */
export function csvCell(value: string | number | boolean | undefined): string {
  let s = value === undefined ? '' : String(value);
  if (/^(?:[\t\r]|\s*[=+\-@])/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
