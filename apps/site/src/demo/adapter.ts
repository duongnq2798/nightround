// Engine output to view model. Pure: nothing in the view is computed outside this file.
// Marks are placed by match offsets on normalizeSegments() text, never by searching again.
import {
  HOW_TO_RE,
  type Match,
  normalizeSegments,
  type RuleResult,
  screenRules,
  sentenceBounds,
  type TextSegment,
} from '@nightround/screening';
import { extractDeviceIdentifiers } from '@nightround/udi';

export const MAX_INPUT = 4000;
export const MAX_EVIDENCE = 3;

export type Verdict = RuleResult['verdict'];

export interface DemoInput {
  summary?: string;
  description: string;
}

export interface Run {
  text: string;
  negated: boolean;
  howTo: boolean;
}

export type Block =
  | { kind: 'text'; runs: Run[] }
  | { kind: 'evidence'; tone: 'solid' | 'hollow'; harm: boolean; runs: Run[] };

export interface SegmentView {
  source: 'summary' | 'description';
  blocks: Block[];
}

export type BadgeKind = 'categories' | 'harm' | 'howto' | 'device';

export interface Badge {
  kind: BadgeKind;
  text: string;
}

export interface DemoView {
  verdict: Verdict;
  verdictLabel: string;
  segments: SegmentView[];
  badges: Badge[];
  /** The quotes evidenceFromMatches would store, in its order. */
  evidence: string[];
  announcement: string;
}

interface Range {
  start: number;
  end: number;
}

interface Sentence extends Range {
  source: string;
  quote: string;
  harm: boolean;
}

interface Flag extends Range {
  flag: 'negated' | 'howTo';
}

const VERDICT_LABEL: Record<Verdict, string> = {
  likely: 'Complaint likely',
  possible: 'Complaint possible',
  unlikely: 'Complaint unlikely',
};

const VERDICT_SENTENCE: Record<Verdict, string> = {
  likely: 'Likely complaint',
  possible: 'Possible complaint',
  unlikely: 'Unlikely to be a complaint',
};

const capital = (word: string) => word.charAt(0).toUpperCase() + word.slice(1);

/** Clips to `max` UTF-16 units without leaving a lone high surrogate at the end. */
export function clipInput(text: string, max = MAX_INPUT): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  return /[\uD800-\uDBFF]$/.test(cut) ? cut.slice(0, -1) : cut;
}

/** The sentences evidenceFromMatches quotes, in its order: harm first, deduplicated, at most three. */
function evidenceSentences(matches: Match[], segments: TextSegment[]): Sentence[] {
  const counted = matches
    .filter((m) => !m.negated)
    .sort((a, b) => Number(b.kind === 'harm') - Number(a.kind === 'harm'));
  const picked: Sentence[] = [];
  for (const m of counted) {
    if (picked.length === MAX_EVIDENCE) break;
    const segment = segments.find((s) => s.source === m.source);
    if (!segment) continue;
    const b = sentenceBounds(segment.text, m.start, m.end);
    if (b.end <= b.start) continue;
    const quote = segment.text.slice(b.start, b.end);
    if (picked.some((p) => p.quote === quote)) continue;
    picked.push({ ...b, source: m.source, quote, harm: false });
  }
  for (const p of picked) {
    p.harm = counted.some(
      (m) => m.kind === 'harm' && m.source === p.source && m.start >= p.start && m.end <= p.end,
    );
  }
  return picked;
}

/** Merges overlapping sentences of one source for display (a match that spans a line break). */
function displayRanges(sentences: Sentence[]): Sentence[] {
  const sorted = [...sentences].sort((a, b) => a.start - b.start);
  const out: Sentence[] = [];
  for (const s of sorted) {
    const last = out.at(-1);
    if (last && s.start < last.end) {
      last.end = Math.max(last.end, s.end);
      last.harm = last.harm || s.harm;
    } else {
      out.push({ ...s });
    }
  }
  return out;
}

function buildBlocks(
  text: string,
  sentences: Sentence[],
  flags: Flag[],
  tone: 'solid' | 'hollow',
): Block[] {
  const clamp = (n: number) => Math.min(Math.max(n, 0), text.length);
  const cuts = new Set([0, text.length]);
  for (const r of [...sentences, ...flags]) {
    cuts.add(clamp(r.start));
    cuts.add(clamp(r.end));
  }
  const points = [...cuts].sort((a, b) => a - b);
  const blocks: Block[] = [];
  let lastOwner: Sentence | null | undefined;
  for (let i = 0; i + 1 < points.length; i++) {
    const start = points[i] as number;
    const end = points[i + 1] as number;
    if (end <= start) continue;
    const inside = (r: Range) => r.start <= start && end <= r.end;
    const owner = sentences.find(inside) ?? null;
    const run: Run = {
      text: text.slice(start, end),
      negated: flags.some((f) => f.flag === 'negated' && inside(f)),
      howTo: flags.some((f) => f.flag === 'howTo' && inside(f)),
    };
    let block = blocks.at(-1);
    if (!block || owner !== lastOwner) {
      block = owner
        ? { kind: 'evidence', tone: owner.harm ? 'solid' : tone, harm: owner.harm, runs: [] }
        : { kind: 'text', runs: [] };
      blocks.push(block);
      lastOwner = owner;
    }
    const prev = block.runs.at(-1);
    if (prev && prev.negated === run.negated && prev.howTo === run.howTo) prev.text += run.text;
    else block.runs.push(run);
  }
  return blocks;
}

function deviceBadge(segments: TextSegment[]): Badge | null {
  const ids = extractDeviceIdentifiers(segments.map((s) => s.text).join('\n'));
  const udi = ids.udis.find((u) => u.valid);
  const parts = [
    udi ? `${udi.issuer} DI ${udi.di}` : '',
    ...ids.lots.map((lot) => `lot ${lot}`),
    udi?.expiry ? `expires ${udi.expiry}` : '',
  ].filter((p) => p.length > 0);
  return parts.length > 0 ? { kind: 'device', text: parts.join(' · ') } : null;
}

function announce(result: RuleResult, evidenceCount: number): string {
  const parts = [`${VERDICT_SENTENCE[result.verdict]}.`];
  if (result.categories.length > 0) parts.push(`Categories: ${result.categories.join(', ')}.`);
  if (result.harmSignal) parts.push('Harm signal.');
  if (result.howTo) parts.push('Phrased as a how-to question.');
  parts.push(
    evidenceCount === 0
      ? 'No evidence sentences.'
      : `${evidenceCount} evidence sentence${evidenceCount === 1 ? '' : 's'}.`,
  );
  return parts.join(' ');
}

export function toView(input: DemoInput): DemoView {
  const raw: TextSegment[] = [];
  if (input.summary !== undefined) raw.push({ source: 'summary', text: clipInput(input.summary) });
  raw.push({ source: 'description', text: clipInput(input.description) });

  const result = screenRules(raw);
  const segments = normalizeSegments(raw); // the text the match offsets index
  const sentences = evidenceSentences(result.matches, segments);
  const tone = result.verdict === 'likely' ? 'solid' : 'hollow';

  const views: SegmentView[] = segments.map((segment) => {
    const flags: Flag[] = result.matches
      .filter((m) => m.negated && m.source === segment.source)
      .map((m) => ({ start: m.start, end: m.end, flag: 'negated' as const }));
    if (result.howTo) {
      const howTo = HOW_TO_RE.exec(segment.text);
      if (howTo)
        flags.push({ start: howTo.index, end: howTo.index + howTo[0].length, flag: 'howTo' });
    }
    const mine = displayRanges(sentences.filter((s) => s.source === segment.source));
    return {
      source: segment.source === 'summary' ? 'summary' : 'description',
      blocks: buildBlocks(segment.text, mine, flags, tone),
    };
  });

  const badges: Badge[] = [];
  if (result.categories.length > 0) {
    badges.push({
      kind: 'categories',
      text: `ISO 13485: ${result.categories.map(capital).join(', ')}`,
    });
  }
  if (result.harmSignal) badges.push({ kind: 'harm', text: 'Harm signal' });
  if (result.howTo) badges.push({ kind: 'howto', text: 'Phrased as a how-to question' });
  const device = deviceBadge(segments);
  if (device) badges.push(device);

  const evidence = sentences.map((s) => (s.quote.length > 300 ? s.quote.slice(0, 300) : s.quote));
  return {
    verdict: result.verdict,
    verdictLabel: VERDICT_LABEL[result.verdict],
    segments: views,
    badges,
    evidence,
    announcement: announce(result, sentences.length),
  };
}
