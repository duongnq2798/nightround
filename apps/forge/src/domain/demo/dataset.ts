import { CATEGORIES, type Category, TRI, type Tri } from '@nightround/contract';
import { z } from 'zod';
import devicesJson from '../../../fixtures/corvane/devices.json';
import handWrittenJson from '../../../fixtures/corvane/hand-written.json';
import templatesJson from '../../../fixtures/corvane/routine-templates.json';
import { DEMO_SEED, intBetween, mulberry32, type Rng, shuffle } from './prng';
import { type DraftComment, generateRoutine, RoutineFixturesSchema } from './routine';

/**
 * The Corvane Medical demo data (spec §7, Plan 4 R14). Corvane Medical, its devices and every
 * person in these requests are fictional.
 *
 * The 4 "harm not caused by the device" traps are kept on purpose: the spec §15 harm floor never lets
 * the model alone clear a mention of harm, so the Night round shows them in a separate group for a
 * person to confirm. A correct LLM therefore leaves 7 hidden complaints plus these 4 held harm
 * mentions out of the 412 closed requests.
 */

export type DemoRole =
  | 'determined'
  | 'hidden-complaint'
  | 'trap'
  | 'routine'
  | 'open'
  | 'main-demo';

export interface DemoComment {
  text: string;
  daysAgo: number;
  internal: boolean;
}

export interface DemoTicket {
  /** Stable, e.g. "corv-h-03" or "corv-r-0217"; becomes `nightround-seed.id`. */
  seedId: string;
  role: DemoRole;
  /** True for every closed request. */
  historical: boolean;
  /** 412 true, 6 false. */
  closed: boolean;
  summary: string;
  /** Plain text; the loader turns it into ADF. */
  description: string;
  comments: DemoComment[];
  /** Story age. Spec §7 date limitation: Jira stamps the load date. */
  daysAgo: number;
  /** Only for role 'determined': the record the loader writes as the user. */
  determination?: {
    allegationQuote: string;
    categories: Category[];
    ae: { death: Tri; seriousInjury: Tri; malfunction: Tri };
    dayZeroDaysAgo: number;
    rationale: string;
  };
}

export interface DemoDevices {
  products: { udiDi: string; name: string; model: string; fdaCode: string; markets: string }[];
  lots: { lot: string; udiDi: string; manufactured: string; expiry: string; quantity: number }[];
}

export const DEMO_PROJECT = {
  key: 'CORV',
  name: 'Corvane Support',
  template: 'com.atlassian.servicedesk:simplified-external-service-desk',
} as const;

/** Routine requests made from templates, on top of the hand-written ones. */
export const GENERATED_ROUTINE = 376;
/** Story ages of the closed requests other than the determined ones: oldest first, newest last. */
const OLDEST_DAYS = 95;
const NEWEST_DAYS = 10;
/** The roles whose story age is written in the fixture rather than taken from the scan order. */
const FIXED_AGE: readonly DemoRole[] = ['determined', 'open', 'main-demo'];

const IsoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const DevicesSchema = z.strictObject({
  products: z.array(
    z.strictObject({
      udiDi: z.string().regex(/^\d{14}$/),
      name: z.string().min(1),
      model: z.string().min(1),
      fdaCode: z.string().regex(/^[A-Z]{3}$/),
      markets: z.string().min(1),
    }),
  ),
  lots: z.array(
    z.strictObject({
      lot: z.string().min(1),
      udiDi: z.string().regex(/^\d{14}$/),
      manufactured: IsoDate,
      expiry: IsoDate,
      quantity: z.number().int().positive(),
    }),
  ),
});

const HandWrittenSchema = z
  .strictObject({
    seedId: z.string().regex(/^corv-[a-z]-\d{2,4}$/),
    role: z.enum(['determined', 'hidden-complaint', 'trap', 'routine', 'open', 'main-demo']),
    /** Why the request is in the set. For readers of the fixture only; never loaded into Jira. */
    note: z.string().min(1),
    daysAgo: z.number().int().min(0).optional(),
    summary: z.string().min(1),
    description: z.string().min(1),
    comments: z.array(
      z.strictObject({
        text: z.string().min(1),
        internal: z.boolean(),
        after: z.number().int().min(0),
      }),
    ),
    determination: z
      .strictObject({
        allegationQuote: z.string().min(1).max(300),
        categories: z.array(z.enum(CATEGORIES)).min(1),
        ae: z.strictObject({
          death: z.enum(TRI),
          seriousInjury: z.enum(TRI),
          malfunction: z.enum(TRI),
        }),
        dayZeroDaysAgo: z.number().int().min(0),
        rationale: z.string().min(1).max(2000),
      })
      .optional(),
  })
  .superRefine((t, ctx) => {
    if (FIXED_AGE.includes(t.role) !== (t.daysAgo !== undefined)) {
      ctx.addIssue({
        code: 'custom',
        message: `${t.seedId}: only determined and open requests carry daysAgo`,
      });
    }
    if ((t.role === 'determined') !== (t.determination !== undefined)) {
      ctx.addIssue({
        code: 'custom',
        message: `${t.seedId}: only determined requests carry a determination`,
      });
    }
  });

type HandWritten = z.infer<typeof HandWrittenSchema>;

/** A request before it is dated. */
interface Draft {
  seedId: string;
  role: DemoRole;
  summary: string;
  description: string;
  comments: DraftComment[];
  determination?: DemoTicket['determination'];
}

export const CORVANE_DEVICES: DemoDevices = DevicesSchema.parse(devicesJson);

function draftOf({ note: _note, daysAgo: _daysAgo, ...rest }: HandWritten): Draft {
  return rest;
}

function dated(draft: Draft, daysAgo: number): DemoTicket {
  const closed = draft.role !== 'open' && draft.role !== 'main-demo';
  return {
    seedId: draft.seedId,
    role: draft.role,
    historical: closed,
    closed,
    summary: draft.summary,
    description: draft.description,
    comments: draft.comments.map((c) => ({
      text: c.text,
      daysAgo: Math.max(0, daysAgo - c.after),
      internal: c.internal,
    })),
    daysAgo,
    ...(draft.determination ? { determination: draft.determination } : {}),
  };
}

/**
 * Puts one hidden complaint in each of `hidden.length` equal stretches of the list, between 10
 * and about 15 requests short of the stretch's end, so they are spread through the scan.
 */
function spread<T>(rng: Rng, others: readonly T[], hidden: readonly T[]): T[] {
  const total = others.length + hidden.length;
  const stretch = total / hidden.length;
  // Each hidden request lands 10 to stretch-15 places into its own stretch, so a stretch needs room.
  if (stretch < 26)
    throw new Error(`spread needs at least 26 requests per hidden one, got ${stretch}`);
  const slots = new Set(
    hidden.map((_, i) => Math.floor(i * stretch) + intBetween(rng, 10, Math.floor(stretch) - 15)),
  );
  const out: T[] = [];
  let h = 0;
  let o = 0;
  for (let at = 0; at < total; at++) {
    out.push((slots.has(at) ? hidden[h++] : others[o++]) as T);
  }
  return out;
}

/**
 * The 418 demo requests, the same on every call. Closed requests come first, in the order the loader
 * creates them: the hand-written traps and routine requests shuffled in among the generated ones,
 * with the hidden complaints spread through, then the two determined complaints (day 0 at 9 and 4
 * days before the load). The open requests come last, the main demo request at the very end.
 * Closed story ages fall from 95 to 10 days along the list. The wizard loads up to three batches
 * at once, so the keys of closed requests follow the story dates only roughly; it loads the last
 * batch alone, after the others, so the main demo request always gets the highest key.
 */
export function corvaneDataset(): DemoTicket[] {
  const rng = mulberry32(DEMO_SEED);
  const hand = HandWrittenSchema.array().parse(handWrittenJson);
  const of = (role: DemoRole) => hand.filter((t) => t.role === role);
  const generated = generateRoutine(
    RoutineFixturesSchema.parse(templatesJson),
    GENERATED_ROUTINE,
    rng,
  ).map((d): Draft => ({ ...d, role: 'routine' }));

  const others = shuffle(rng, [
    ...of('trap').map(draftOf),
    ...of('routine').map(draftOf),
    ...generated,
  ]);
  const scanned = spread(rng, others, shuffle(rng, of('hidden-complaint').map(draftOf)));
  const span = OLDEST_DAYS - NEWEST_DAYS;
  const closed = [
    ...scanned.map((d, i) => dated(d, OLDEST_DAYS - Math.round((i * span) / (scanned.length - 1)))),
    ...of('determined').map((t) => dated(draftOf(t), t.daysAgo ?? 0)),
  ];
  const open = [...of('open')]
    .sort((a, b) => (b.daysAgo ?? 0) - (a.daysAgo ?? 0))
    .concat(of('main-demo'))
    .map((t) => dated(draftOf(t), t.daysAgo ?? 0));
  return [...closed, ...open];
}
