/** Atlassian Document Format to plain text. Block nodes end with a line break. */
const BLOCKS = new Set([
  'paragraph',
  'heading',
  'blockquote',
  'codeBlock',
  'listItem',
  'tableRow',
  'panel',
  'rule',
  'mediaSingle',
]);

export function adfToText(node: unknown): string {
  if (typeof node === 'string') return node;
  if (!node || typeof node !== 'object') return '';
  const n = node as { type?: unknown; text?: unknown; content?: unknown; attrs?: unknown };
  if (n.type === 'text') return typeof n.text === 'string' ? n.text : '';
  if (n.type === 'hardBreak') return '\n';
  // Spec §4.5: no names. A mention's text is a person's name.
  if (n.type === 'mention') return '@mention';
  if (n.type === 'emoji') {
    const text = (n.attrs as { text?: unknown } | undefined)?.text;
    return typeof text === 'string' ? text : '';
  }
  const children = Array.isArray(n.content) ? n.content.map(adfToText).join('') : '';
  return BLOCKS.has(String(n.type)) ? `${children}\n` : children;
}

/** Plain text of a description or comment body, with runs of blank lines collapsed. */
export function documentText(value: unknown): string {
  return adfToText(value)
    .replace(/\n{2,}/g, '\n')
    .trim();
}

/** Plain text to ADF: one paragraph per blank-line-separated block, line breaks kept inside it. */
export function adfDocument(text: string) {
  const blocks = text
    .replace(/\r\n?/g, '\n')
    .split(/\n[ \t]*\n/)
    .map((block) => block.split('\n').filter((line) => line.trim() !== ''))
    .filter((lines) => lines.length > 0);
  return {
    type: 'doc',
    version: 1,
    content: blocks.map((lines) => ({
      type: 'paragraph',
      content: lines.flatMap((line, i) => [
        ...(i > 0 ? [{ type: 'hardBreak' }] : []),
        { type: 'text', text: line },
      ]),
    })),
  };
}

export function adfParagraph(text: string) {
  return {
    type: 'doc',
    version: 1,
    content: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
  };
}
