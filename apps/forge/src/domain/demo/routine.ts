import { z } from 'zod';
import { intBetween, pick, type Rng } from './prng';

/** A comment before it is dated: `after` is the number of days after the request was created. */
export interface DraftComment {
  text: string;
  internal: boolean;
  after: number;
}

export interface RoutineDraft {
  seedId: string;
  summary: string;
  description: string;
  comments: DraftComment[];
}

const Text = z.string().min(1);
const Texts = z.array(Text).min(1);

const RoutineTemplateSchema = z.strictObject({
  id: z.string().regex(/^[a-z]+(?:-[a-z]+)*$/),
  /** One wording of the request, chosen per request; its summary always matches its description. */
  variants: z
    .array(z.strictObject({ summary: Text, description: Text, reply: Text.optional() }))
    .min(1),
  /** The agent's answer, unless the variant has its own; the request is closed after it. */
  reply: Text,
  /** The customer's thanks, added to some requests. */
  followUp: Texts.optional(),
  /** An agent's internal note, added to some requests. */
  internal: Texts.optional(),
});

export const RoutineFixturesSchema = z.strictObject({
  customers: z.array(z.string().regex(/^\p{Lu}\p{Ll}+$/u)).min(20),
  agents: z.array(z.string().regex(/^\p{Lu}\p{Ll}+$/u)).min(2),
  months: Texts,
  weekdays: Texts,
  products: Texts,
  templates: z.array(RoutineTemplateSchema).min(25),
});

export type RoutineFixtures = z.infer<typeof RoutineFixturesSchema>;
export type RoutineTemplate = z.infer<typeof RoutineTemplateSchema>;

/** Fills `{slot}` markers; a marker with no value throws, so a typo in a template cannot ship. */
export function fillSlots(text: string, slots: Readonly<Record<string, string>>): string {
  return text.replace(/\{(\w+)\}/g, (_, name: string) => {
    const value = slots[name];
    if (value === undefined) throw new Error(`Unknown slot {${name}} in "${text.slice(0, 60)}"`);
    return value;
  });
}

/** A routine request's seed ID: corv-r-0001 to corv-r-9999. */
const routineSeedId = (index: number) => `corv-r-${String(index + 1).padStart(4, '0')}`;

/**
 * `count` routine requests. Templates are used in turn, so each appears about equally often; the
 * wording variant, the names, numbers and months, and the extra comments come from `rng`.
 */
export function generateRoutine(
  fixtures: RoutineFixtures,
  count: number,
  rng: Rng,
): RoutineDraft[] {
  const drafts: RoutineDraft[] = [];
  for (let i = 0; i < count; i++) {
    const template = fixtures.templates[i % fixtures.templates.length] as RoutineTemplate;
    const slots = {
      name: pick(rng, fixtures.customers),
      agent: pick(rng, fixtures.agents),
      order: `CO-${intBetween(rng, 400000, 899999)}`,
      invoice: `INV-${intBetween(rng, 100000, 399999)}`,
      month: pick(rng, fixtures.months),
      weekday: pick(rng, fixtures.weekdays),
      qty: String(intBetween(rng, 2, 6)),
      product: pick(rng, fixtures.products),
    };
    const fill = (texts: readonly string[]) => fillSlots(pick(rng, texts), slots);
    const variant = pick(rng, template.variants);
    const replyAfter = intBetween(rng, 0, 1);
    const comments: DraftComment[] = [
      {
        text: fillSlots(variant.reply ?? template.reply, slots),
        internal: false,
        after: replyAfter,
      },
    ];
    if (template.internal && rng() < 0.5) {
      comments.push({ text: fill(template.internal), internal: true, after: replyAfter });
    }
    if (template.followUp && rng() < 0.35) {
      comments.push({
        text: fill(template.followUp),
        internal: false,
        after: replyAfter + intBetween(rng, 0, 1),
      });
    }
    drafts.push({
      seedId: routineSeedId(i),
      summary: fillSlots(variant.summary, slots),
      description: fillSlots(variant.description, slots),
      comments,
    });
  }
  return drafts;
}
