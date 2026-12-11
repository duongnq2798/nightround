// View model to HTML. Pure and fully escaped: the island sets innerHTML from this string only.
import { ICONS } from '../icons.ts';
import type { Block, DemoView, Run, SegmentView } from './adapter.ts';

const ENTITIES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

export const esc = (text: string): string => text.replace(/[&<>"']/g, (c) => ENTITIES[c] ?? c);

type TagKind = 'evidence' | 'harm' | 'possible' | 'negated' | 'howto';

const tag = (kind: TagKind, icon: string, word: string) =>
  `<span class="tag tag--${kind}">${icon}${esc(word)}</span>`;

function renderRun(run: Run): string {
  let html = esc(run.text);
  if (run.howTo) {
    html = `<span class="howto">${html}</span>${tag('howto', ICONS.howto, 'Phrased as a how-to question')}`;
  }
  if (run.negated) html = `<s class="neg">${html}</s>${tag('negated', ICONS.negated, 'Negated')}`;
  return html;
}

function renderBlock(block: Block): string {
  const inner = block.runs.map(renderRun).join('');
  if (block.kind === 'text') return inner;
  if (block.harm) {
    return `<mark class="m m--solid m--harm" data-sweep>${inner}</mark>${tag('harm', ICONS.harm, 'Harm')}`;
  }
  if (block.tone === 'hollow') {
    return `<mark class="m m--hollow" data-sweep>${inner}</mark>${tag('possible', ICONS.possible, 'Possible')}`;
  }
  return `<mark class="m m--solid" data-sweep>${inner}</mark>${tag('evidence', ICONS.mark, 'Evidence')}`;
}

const SOURCE_LABEL: Record<SegmentView['source'], string> = {
  summary: 'Summary',
  description: 'Description',
};

const renderSegment = (segment: SegmentView) =>
  `<div class="ledger__seg ledger__seg--${segment.source}"><p class="ledger__label">${SOURCE_LABEL[segment.source]}</p><p class="ledger__text">${segment.blocks.map(renderBlock).join('')}</p></div>`;

const BADGE_ICON: Record<string, string> = { harm: ICONS.harm, howto: ICONS.howto };

export function renderResult(view: DemoView): string {
  const badges = view.badges
    .map((b) => `<li class="badge badge--${b.kind}">${BADGE_ICON[b.kind] ?? ''}${esc(b.text)}</li>`)
    .join('');
  return [
    `<h3 class="result__verdict result__verdict--${view.verdict}" data-result-heading tabindex="-1">${esc(view.verdictLabel)}</h3>`,
    badges ? `<ul class="badges" aria-label="What the rules found">${badges}</ul>` : '',
    `<div class="ledger">${view.segments.map(renderSegment).join('')}</div>`,
  ].join('');
}
