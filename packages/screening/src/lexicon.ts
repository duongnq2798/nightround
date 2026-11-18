import type { LexiconEntry, MatchKind } from './types.js';

const entry = (id: string, kind: MatchKind, source: string, flags = 'gi'): LexiconEntry => ({
  id,
  kind,
  pattern: new RegExp(source, flags),
});

/** Device nouns, without the pronoun `it`. */
const DEVICE_NOUN =
  'batter(?:y|ies)|cartridges?|pumps?|devices?|sensors?|units?|chargers?|transmitters?|receivers?|motors?|screens?|displays?|controllers?|meters?|monitors?|readers?|phones?|apps?';
/** Device nouns and `it`: a death or found-dead phrase right after one of these is about the device. */
const DEVICE_SUBJECT = `${DEVICE_NOUN}|it`;
/** Person nouns, with plural or possessive endings and a child's age. An age followed by a device noun ("a 2-year-old pump") is a device age, not a child. */
const PERSON_NOUN = String.raw`patient|user|wearer|person|child|children|kid|son|daughter|husband|wife|man|men|woman|women|mother|father|mom|dad|baby|boy|girl|resident|client|brother|sister|grandmother|grandfather|grandparent|friend|customer|people|infant|toddler|teen|teenager|adult|individual|someone|lady|ladies|gentleman|gentlemen|relative|parent|spouse|partner|\d{1,3}-year-old(?!\s+(?:${DEVICE_SUBJECT})\b)`;
/** Words that tie a person to a device within about 15 characters. */
const PERSON_DEVICE_LINK = String.raw`on|using|with|wearing|wears|uses|who|that|of|in|connected\s+to|attached\s+to|hooked\s+up\s+to`;
/**
 * Things that can give an electric shock or a burn. Leaves out `it`, apps and phones: "it shocked me
 * how ..." is surprise, and "burned by the app" is figurative.
 */
const SHOCK_SOURCE =
  'pumps?|devices?|units?|chargers?|cables?|cords?|plugs?|wires?|adapters?|batter(?:y|ies)|transmitters?|receivers?|sensors?|meters?|monitors?|controllers?|readers?|electrodes?|outlets?|sockets?|docks?|ports?';
const DETERMINER = 'the|my|his|her|their|our|a|an|this|that';
/** Words that start a new clause: a price noun after one of these ("the pump and the fee") is not the device's price. */
const CLAUSE_BREAK = 'and|or|but|when|while|as|if|so|that|because|after|before|then';
/**
 * A price noun within the 3 words after a device noun ("battery replacement cost"). The window stops at
 * punctuation and at a clause word, so "the charger when I charge my phone" is not a price.
 */
const PRICE_AFTER = String.raw`(?:\s+(?!(?:${CLAUSE_BREAK})\b)[\w-]+){0,2}\s+(?:prices?|pricing|costs?|bills?|fees?|charges?|invoices?|quotes?)\b`;
/**
 * A shock from a device: "shocked by the charger", "the charger shocked me", "a shock from the pump".
 * Not "shocked by the price": a price noun in the same phrase as the device ({@link PRICE_AFTER}) rules it out.
 */
const DEVICE_SHOCK = [
  String.raw`\bshocked\s+(?:by|from)\s+(?:(?:${DETERMINER})\s+)?(?:[\w-]+\s+)?(?:${SHOCK_SOURCE})\b(?!'|${PRICE_AFTER})`,
  String.raw`\b(?:${SHOCK_SOURCE})\s+(?:(?:has|had|just|also|then|again|keeps|kept)\s+)?(?:shocked|shocks|shocking)\s+(?:me|him|her|us|them|my|his|their|our|the|a|an)\b`,
  String.raw`\b(?:${SHOCK_SOURCE})\s+(?:(?:has|had|just|also|then|again)\s+)?(?:gave|gives|give|delivered|delivers)\s+(?:me|him|her|us|them|the\s+\w+)\s+(?:a|an)\s+(?:[\w-]+\s+)?shock\b`,
  String.raw`\bshocks?\s+(?:from|off)\s+(?:(?:${DETERMINER})\s+)?(?:[\w-]+\s+)?(?:${SHOCK_SOURCE})\b(?!')`,
].join('|');
const BURN_DEGREE = String.raw`(?:first|second|third|1st|2nd|3rd)[-\s]degree`;
/** Closures on a device that should stay shut: a cassette door, a battery cover, a belt clip. */
const CLOSURE = 'doors?|latch(?:es)?|covers?|lids?|clips?|clasps?';
/** Parts of a set or a device that can pull away from each other. */
const PART =
  'tubing|tubes?|lines?|sets?|connectors?|spikes?|hubs?|housings?|cannulas?|needles?|cartridges?|caps?|reservoirs?|cassettes?|ports?';
/** Words a glucose value follows: a glucose word, or a fingerstick check ("the fingerstick said 48"). */
const GLUCOSE_WORD = String.raw`blood\s+(?:sugar|glucose)|glucose|BG|sugars?|finger(?:-|\s)?(?:sticks?|pricks?)`;
/** People a rescue drug is given to, or whose readings sit in a range. */
const PATIENT = String.raw`him|her|them|me|us|(?:the\s+)?(?:patient|pt)|(?:my|our|his|her|their)\s+(?:son|daughter|child|kid|baby|husband|wife|partner|mother|father|mom|dad|patient)`;
/**
 * Dextrose followed by a strength ("dextrose 5%") or a route ("through the pump", "via the line", "as
 * an infusion") is a routine infusion, not a rescue dose.
 */
const DEXTROSE_RESCUE = String.raw`dextrose(?!\s*\d|[^.;!?]{0,30}\b(?:(?:through|via)\s+(?:(?:the|a|an|our|his|her|their)\s+)?\w|(?:infusion|drip)\b))`;
/** Drugs given to reverse an overdose, a severe low or anaphylaxis. */
const RESCUE_DRUG = `naloxone|narcan|glucagon|epinephrine|epi-?pens?|D50|D10|${DEXTROSE_RESCUE}`;
/** Rescue drugs that count with no person named ("naloxone x1"). Plain dextrose needs a person. */
const RESCUE_DRUG_NAMED = 'naloxone|narcan|glucagon|epinephrine|epi-?pens?|D50|D10';
/**
 * A dose of a rescue drug after the verb: "IV dextrose", "a shot of glucagon". Not a supply or a lesson
 * ("a glucagon kit", "glucagon refills", "glucagon samples", "glucagon training").
 */
const RESCUE_DOSE = String.raw`(?:(?:a|an|the|some|another|IV|IM|intranasal|emergency)\s+){0,2}(?:(?:dose|doses|shot|injection)\s+of\s+)?(?:${RESCUE_DRUG})\b(?!\s+(?:kits?|boxes?|pens?\s+(?:for|to)|prescriptions?|refills?|orders?|supplies|training|cases?|samples?|spares?|stock)\b)`;
/**
 * Glucose guard: a number right after a model, reference or order marker, or a currency ("model: 450",
 * "$45", "USD 30"), is not a reading.
 */
const NOT_AFTER_MARKER = String.raw`(?<!(?:\bmodel|\bref|#|\bno\.?|\bnumber|\border|\bitem|\bsku|\$|\bUSD|£|€):?\s?)`;
/**
 * Glucose guard: a glucose word that names a supply ("finger prick lancets", "glucose test strips") is not
 * followed by a reading. A meter still is ("glucose meter read 41").
 */
const NOT_SUPPLY = String.raw`(?!\s+(?:test\s+)?(?:lancets?|strips?|needles?|supplies)\b)`;
/**
 * Month names, full or short, that can follow a day ("ordered on 14 March"). Not "may": after a number it is
 * usually the modal ("BG 22 may be a meter error").
 */
const MONTH_AFTER_DAY =
  'jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?';
/** Month names, full or short, that can come before a day ("the March 15 log", "May 3"). */
const MONTH = `${MONTH_AFTER_DAY}|may`;
/**
 * Glucose guard: a day of the month ("on 14 March", "for March 15") is not a reading. Only 1 to 31 can be a
 * day, and "may" after a number is the modal, so "BG 45 may be sensor lag" and "BG 22 may be a meter
 * error" still count.
 */
const NOT_A_DATE = String.raw`(?<!\b(?:${MONTH})\.?\s)(?!(?:[12]\d|3[01])\b\s*(?:${MONTH_AFTER_DAY})\b)`;
/** Glucose guard: part of a numeric date or a time ("12/03/2025", "10:30", "12.03.2025") is not a reading. */
const NOT_DATE_OR_TIME = String.raw`(?![/:]\d|\.\d{1,2}\.\d)`;
/**
 * Glucose guard: a number right before a pack unit, a needle gauge or a price ("300 count", "50 strips",
 * "33-gauge", "30 dollars") is not a reading.
 */
const NOT_BEFORE_COUNT = String.raw`(?!\s?(?:count|ct|packs?|pcs|pieces|strips|lancets|boxes|units|dollars?)\b|[\s-]?(?:gauge|ga)\b)`;
/**
 * Glucose guard: a number right before a duration or a frequency ("10 times every day", "12 a day", "for 15
 * years") is not a reading. "Each" or "every" alone is not a frequency: "drops to 40 every day" is a reading.
 */
const NOT_BEFORE_DURATION = String.raw`(?!\s*(?:min|mins|minutes|hours?|hrs?|days?|weeks?|wks?|months?|years?|yrs?|times|x\b|(?:a|per)\s+(?:day|week|month)\b))`;
/** A word in any letter case, for a case-sensitive pattern ("To the ED", "TO THE ED"). */
const anyCase = (words: string) =>
  words.replace(/[a-z]/gi, (c) => `[${c.toLowerCase()}${c.toUpperCase()}]`);
/**
 * Words after a shutdown that say it was not expected ("shut off mid-dose", "turned off on its own", "shut
 * off, no alarm", "powered off twice", "shut off while infusing", "shut off on me", "powered down overnight").
 * Not "no alarm will sound" in a how-to or "turned off overnight alerts".
 */
const UNEXPECTED_AFTER = String.raw`by\s+itself|on\s+its\s+own|mid-?\s?(?:infusion|dose|bolus|delivery|therapy|treatment|run|cycle)|in\s+the\s+middle\s+of|during\s+(?:(?:an?|the|my|his|her|our|their)\s+)?(?:infusion|dose|bolus|delivery|therapy|treatment|night|run)|randomly|for\s+no\s+(?:apparent\s+)?reason|without\s+(?:any\s+)?(?:warning|alarm|alert)|with\s+no\s+(?:warning|alarm|alert)|no\s+(?:[\w-]+\s+)?(?:warning|alarm|alert)s?\b(?!\s+(?:will|would|should)\b)|while\s+(?:infusing|running|delivering|in\s+use)|twice|again|(?:\d+|two|three|four|five|several|many|multiple)\s+times|overnight\b(?!\s+(?:alerts?|alarms?|notifications?|reminders?|mode|settings?)\b)|while\s+I\s+was\s+(?:asleep|sleeping)|on\s+me`;
/** Joins a shutdown to the words after it: a space, or a comma ("shut off, no alarm"). */
const CUE_JOIN = String.raw`(?:\s+|\s*,\s*)`;
/** An event form of a shutdown: past or third person, not a base form ("to turn off"). */
const POWER_OFF = String.raw`(?:powered|powers|shut|shuts|switched|switches|turned|turns)\s+(?:itself\s+)?(?:off|down)`;
/**
 * A question or a modal up to three words before a shutdown ("Does the pump shut down…", "Will it shut
 * off…"). "Why did" and "why does" still report a shutdown, and so does a perception verb ("we can see the
 * pump shut off", "I could hear it shut down").
 */
const NOT_AFTER_QUESTION = String.raw`(?<!(?<!\bwhy\s)\b(?:will|would|should|can|could|may|might|must|does|do|did)\s+(?!(?:see|saw|hear|heard|tell|notice|noticed|watch|watched)\b)(?:[\w'-]+\s+){0,3})`;
/** Setup and delivery steps that can fail ("priming failed", "a pairing failure"). */
const SETUP_STEP =
  'activation|priming|pairing|calibration|insertion|start-?up|warm-?up|sync(?:ing)?|bolus|infusion';
/** An account, licence or website step is not a device step ("account activation failed", "portal sync failed"). */
const NOT_ACCOUNT_STEP = String.raw`(?<!\b(?:account|licen[cs]e|portal|e-?mail|subscription|website)\s+)`;
/** Places an insulin smell points to a leak. */
const LEAK_PLACE = String.raw`(?:infusion\s+)?(?:sites?|patch(?:es)?|pods?|cannulas?|adhesive)`;

/** Bump RULES_VERSION in version.ts whenever this list changes. */
export const LEXICON: readonly LexiconEntry[] = [
  // identity
  entry(
    'id.wrong-label',
    'identity',
    String.raw`\b(?:wrong|incorrect|missing)\s+(?:label|labell?ing|expiry|expiration(?:\s+date)?|lot\s+number|size)\b`,
  ),
  entry('id.mislabeled', 'identity', String.raw`\bmis-?label(?:l?ed|l?ing)?\b`),
  entry(
    'id.mismatch',
    'identity',
    String.raw`\b(?:labels?|box|carton|expiry|expiration|lot\s+(?:numbers?|codes?)|serial\s+numbers?)\b[^.]{0,40}\b(?:doesn't|does\s+not|don't|do\s+not)\s+match\b|\bmismatch(?:ed)?\s+(?:label|lot|expiry)\b|\bwhich\s+(?:one|lot|label)\s+is\s+(?:right|correct)\b`,
  ),
  entry(
    'id.wrong-device',
    'identity',
    String.raw`\b(?:different|wrong)\s+(?:device|product|model|item)\s+(?:in|inside)\s+the\s+(?:box|package|carton)\b`,
  ),
  entry(
    'id.counterfeit',
    'identity',
    String.raw`\b(?:counterfeit|fake)\s+(?:device|product|sensor|cartridge|pump)s?\b`,
  ),
  // quality
  entry('q.crack', 'quality', String.raw`\bcrack(?:ed|s|ing)?\b`),
  entry(
    'q.particles',
    'quality',
    String.raw`\b(?:particles?|particulates?|debris|foreign\s+(?:material|matter|object))\b`,
  ),
  entry(
    'q.contamination',
    'quality',
    String.raw`\b(?:contaminat(?:ed|ion)|mou?ldy?|discolou?r(?:ed|ation))\b`,
  ),
  entry(
    'q.damaged',
    'quality',
    String.raw`\b(?:arrived|came|was|were)\s+(?:damaged|broken|defective|dented)\b|\b(?:${DEVICE_SUBJECT})(?:'s|\b(?:\s+[\w'-]+){0,3}?\s+(?:is|are))\s+(?:damaged|broken(?!\s+(?:into|up|down|out)\b)|defective|dented)\b|\bdamaged\s+(?:on|upon)\s+arrival\b`,
  ),
  entry(
    'q.defective',
    'quality',
    String.raw`\bdefect(?:ive|s)?\b|\bfaulty\b|\bmanufacturing\s+(?:defect|issue|flaw)\b`,
  ),
  entry(
    'q.packaging',
    'quality',
    String.raw`\b(?:packaging|seals?|pouch(?:es)?|blisters?|lidding|foil)\s+(?:(?:was|is|were|are|had|has|have)\s+)?(?:(?:partly|partially|slightly|already)\s+)?(?:torn|open(?:ed)?|broken|damaged|punctured|peeling|lifted|lifting|unsealed|compromised)\b`,
  ),
  entry(
    'q.missing-part',
    'quality',
    String.raw`\bmissing\s+(?:part|parts|piece|component|cap|needle|tubing)\b`,
  ),
  // A needle, cannula or catheter only, not tubing or a tube: kinked tubing is usually routing.
  entry(
    'q.bent',
    'quality',
    String.raw`\bbent\s+(?:needle|cannula|pin|connector)\b|\b(?:needle|cannula)\s+(?:was\s+)?bent\b|\b(?:kinked|folded|crimped)\s+(?:over\s+)?(?:needles?|cannulas?|catheters?)\b|\b(?:needles?|cannulas?|catheters?)\b[^.!?]{0,30}?\b(?:was|were|is|are|came\s+out|had\s+been)\s+(?:(?:all|partly|slightly|completely|badly)\s+)?(?:bent|kinked|folded|crimped)\b`,
  ),
  // A part that pulled or came away from the part it is fixed to. The subject is a part, so a person who
  // "detached from the tubing" for a shower does not count.
  entry(
    'q.separated',
    'quality',
    String.raw`\b(?:${PART}|patch(?:es)?|pods?)\s+(?:(?:had|has|have|was|were|been|just|then|completely|partly|partially)\s+){0,2}(?:(?:pulled|came|comes|broke|breaks|popped|pops|worked)\s+(?:free|loose|away)\s+(?:of|from)|(?:separated|detached)\s+from)\s+(?:(?:the|its|their)\s+)?(?:[\w-]+\s+)?(?:${PART})\b`,
  ),
  // durability
  entry('d.wore-out', 'durability', String.raw`\b(?:wore|worn)\s+out\b`),
  entry(
    'd.broke-after',
    'durability',
    String.raw`\b(?:broke|snapped|fell\s+apart|came\s+apart|split)\b[^.]{0,40}\b(?:after|within)\b`,
  ),
  entry(
    'd.battery',
    'durability',
    String.raw`\bbatter(?:y|ies)\b[^.]{0,30}\b(?:drain(?:s|ed|ing)?|died|dies|dead|only\s+lasts?|swell(?:ing|ed)?)\b`,
  ),
  entry(
    'd.adhesive',
    'durability',
    String.raw`\b(?:adhesive|patch|pod|sensor)\b[^.]{0,30}\b(?:peel(?:s|ed|ing)?\s+off|fell\s+off|falls\s+off|stopped\s+sticking|won't\s+stick|doesn't\s+stick)\b`,
  ),
  // A closure that no longer stays shut, or opens by itself.
  entry(
    'd.latch',
    'durability',
    String.raw`\b(?:${CLOSURE})\b[^.!?]{0,40}?\b(?:(?:won't|will\s+not|doesn't|does\s+not|didn't|did\s+not|no\s+longer|can't|cannot)\s+(?:latch|snap\s+(?:shut|closed)|stay\s+(?:shut|closed)|click\s+(?:shut|closed|into\s+place))|(?:popped|pops|popping|came|comes|flew|flies|swung|swings)\s+open)\b`,
  ),
  entry(
    'd.deteriorate',
    'durability',
    String.raw`\bdeteriorat(?:ed|es|ing|ion)\b|\bdegrad(?:ed|es|ing)\b`,
  ),
  // reliability
  entry(
    'r.stopped',
    'reliability',
    String.raw`\bstopped\s+(?:working|functioning|responding|delivering|reading)\b`,
  ),
  // The match starts at the device noun, so the negator inside it does not negate the match.
  // A device noun (not `it`) may be followed directly by "not working", as in a summary line.
  entry(
    'r.not-working',
    'reliability',
    String.raw`\b(?:${DEVICE_NOUN})\s+not\s+working\b|\b(?:${DEVICE_SUBJECT})(?:'s\s+not\s+working|\b(?:\s+[\w'-]+){0,3}?\s+(?:(?:is|are|was|were)\s+(?:not|no\s+longer)\s+working|(?:isn't|aren't|wasn't|weren't)\s+working|(?:does|do|did)\s+not\s+work|(?:doesn't|don't|didn't)\s+work|no\s+longer\s+works?))\b`,
  ),
  entry(
    'r.device-died',
    'reliability',
    String.raw`\b(?:pumps?|devices?|sensors?|units?|chargers?|transmitters?|receivers?|motors?|screens?|displays?|controllers?|meters?|monitors?|readers?|apps?)\s+(?:(?:has|had|have|just|completely|suddenly|already|then)\s+)?died\b|\b(?:it|pods?|pumps?|devices?|sensors?|units?|transmitters?|receivers?|controllers?|meters?|monitors?|readers?|screens?|displays?)\s+(?:(?:has|had|just|completely|suddenly|then)\s+)?(?:went|gone|goes)\s+dead\b`,
  ),
  // A shutdown that was not expected: "suddenly shut down", "powered off mid-dose", "shut off, no alarm",
  // "kept turning off for no reason". Not a base form ("to turn off during the infusion"), a question ("does
  // the pump shut down during the night?") or a device someone keeps powered off.
  entry(
    'r.power-off',
    'reliability',
    String.raw`\b(?:suddenly|unexpectedly|spontaneously|randomly)\s+${POWER_OFF}\b|\b(?<!\bto\s)${NOT_AFTER_QUESTION}(?<!\b(?:keep|keeps|kept|keeping|leave|leaves|leaving)\s+(?:[\w'-]+\s+){0,3})${POWER_OFF}${CUE_JOIN}(?:${UNEXPECTED_AFTER})\b|\b(?:keeps|kept)\s+(?:powering|shutting|switching|turning)\s+(?:itself\s+)?(?:off|down)${CUE_JOIN}(?:${UNEXPECTED_AFTER})\b`,
  ),
  // A screen that has gone black or blank. Not one that dims to save power ("goes black after a minute").
  entry(
    'r.blank-screen',
    'reliability',
    String.raw`\b(?:screens?|displays?)\s+(?:(?:is|was|were|are|went|turned|has\s+gone|had\s+gone|stays|stayed|remains|remained|completely|totally|just|suddenly)\s+){0,2}(?:black|blank)\b(?!\s+(?:background|theme|mode|and\s+white)\b)`,
  ),
  // A setup or delivery step that failed, or a failure with a cue that it happened ("another priming
  // failure", "activation failure x3", "pairing failure again"). Not "if activation fails", an FAQ on
  // "pairing failures" or "what causes an activation failure on the pod", a parcel "delivery failed", or an
  // account, licence or portal step ("account activation failed").
  entry(
    'r.step-failed',
    'reliability',
    String.raw`\b${NOT_ACCOUNT_STEP}(?:${SETUP_STEP})\s+(?:(?:has|had|have)\s+)?(?:failed|keeps\s+failing|kept\s+failing)\b|\bfail(?:ed|ing)?\s+(?:(?:the|at|during)\s+)?(?:activation|priming|pairing|calibration|insertion|start-?up|warm-?up)\b|\b(?:another|repeated|two|three|four|five|several|multiple|\d+|got|had|keep\s+getting|kept\s+getting)\s+(?:(?:an?|more)\s+)?(?:${SETUP_STEP})\s+failures?\b|(?<!\b(?:causes?|prevent(?:ing)?|avoid(?:ing)?|handl(?:e|ing)|if\s+(?:you|i|we)\s+get)\s+(?:(?:an?|the)\s+)?)\b${NOT_ACCOUNT_STEP}(?:${SETUP_STEP})\s+failures?\s+(?:x\s?\d|again\b|(?:on|with)\s+(?:my|the|this|today['’]s)\b)`,
  ),
  entry(
    'r.keeps',
    'reliability',
    String.raw`\b(?:keeps|kept|keep)\s+(?:rebooting|restarting|resetting|shutting\s+(?:off|down)|turning\s+off|freezing|crashing|going\s+off|alarming|beeping|disconnecting)\b`,
  ),
  entry(
    'r.intermittent',
    'reliability',
    String.raw`\bintermittent(?:ly)?\b|\brandomly\s+(?:shuts?|turns?|powers?|switch(?:es)?)\s+(?:itself\s+)?(?:off|down)\b`,
  ),
  entry(
    'r.wont',
    'reliability',
    String.raw`\b(?:won't|will\s+not|wouldn't|would\s+not|doesn't|does\s+not|didn't|did\s+not|can't|cannot)\s+(?:turn\s+on|power\s+on|power\s+up|start|boot|charge|pair|connect|sync|prime)\b`,
  ),
  entry(
    'r.error-code',
    'reliability',
    String.raw`\berror\s+(?:code\s+)?[A-Z]?-?\d{1,4}\b|\b(?:system|pump|device)\s+error\b`,
  ),
  entry(
    'r.crash',
    'reliability',
    String.raw`\b(?:crash(?:ed|es|ing)?|froze|freezes|frozen|unresponsive)\b`,
  ),
  entry(
    'r.connection',
    'reliability',
    String.raw`\b(?:lost|losing|loses|drops?|dropped)\s+(?:the\s+)?(?:connection|pairing|bluetooth|signal)\b|\b(?:connection|pairing|bluetooth|signal)\s+(?:(?:was|is|has|had|keeps|kept|got|gets)\s+)?(?:lost|dropped|dropping|drops|disconnected)\b`,
  ),
  // usability
  entry(
    'u.confusing',
    'usability',
    String.raw`\b(?:confusing|unclear|hard\s+to\s+(?:read|understand|use|see|tell))\b`,
  ),
  entry(
    'u.display',
    'usability',
    String.raw`\b(?:display|screen)\b[^.]{0,20}\b(?:too\s+dim|unreadable|hard\s+to\s+read|can't\s+read|cannot\s+read)\b`,
  ),
  entry(
    'u.instructions',
    'usability',
    String.raw`\b(?:instructions|manual|ifu)\b[^.]{0,20}\b(?:wrong|unclear|confusing|incorrect|misleading|contradict\w*)\b`,
  ),
  entry(
    'u.wrong-button',
    'usability',
    String.raw`\b(?:pressed|hit|selected|entered)\s+the\s+wrong\b|\buse\s+error\b|\bmisread\b`,
  ),
  // safety
  entry('s.burn', 'safety', String.raw`\bburn(?:ed|t|s|ing)?\b`),
  // Bare "shocked" is left out: it is usually surprise ("shocked by the price").
  entry(
    's.shock',
    'safety',
    String.raw`\belectric(?:al)?\s+shocks?\b|\bshock\b|\belectrocut(?:ed|ion)\b|${DEVICE_SHOCK}`,
  ),
  entry(
    's.overheat',
    'safety',
    String.raw`\b(?:overheat(?:ed|ing|s)?|too\s+hot\s+to\s+touch|melt(?:ed|ing)|sparks?|smoke|smoking|smoked)\b`,
  ),
  entry('s.sharp', 'safety', String.raw`\bsharp\s+edges?\b`),
  entry(
    's.skin',
    'safety',
    String.raw`\b(?:rash|blister(?:s|ed)?|skin\s+(?:irritation|reaction)|allergic\s+reaction)\b`,
  ),
  // performance
  entry(
    'p.occlusion',
    'performance',
    String.raw`\bocclu(?:sion|ded)\b|\bblockage\b|\bclog(?:ged|s)?\b`,
  ),
  // Smelling insulin is how a slow leak is usually noticed: "I can smell insulin", or an insulin smell at or
  // near the site, patch or pod. Not a question about what insulin smells like or what an insulin smell means.
  entry(
    'p.leak',
    'performance',
    String.raw`\bleak(?:s|ed|ing|age|y)?\b|\b(?:i|we)\s+(?:(?:can|could|still|keep|kept|also)\s+)?(?:smell|smelled|smelt|smelling)\s+insulin\b|\b(?:insulin[-\s]smell\b(?!\s+(?:like|of)\b)|smell(?:s|ed|ing)?\s+(?:of|like)\s+insulin\b)[^.!?]{0,30}?\b(?:at|around|near|on|from|under)\s+(?:(?:the|my|his|her|their|each|every)\s+)?${LEAK_PLACE}\b|\b${LEAK_PLACE}\b(?:(?!\b(?:what|why|how|whether|ask|asking|wondering|does|do|did|can|could|would|will|should)\b)[^.!?]){0,45}?(?<!\b(?:does|do|did|can|could|would|will|should)\s)\binsulin[-\s]smell\b(?!\s+(?:like|of)\b)`,
  ),
  entry(
    'p.alarm-failed',
    'performance',
    String.raw`\b(?:alarms?|alerts?)\s+(?:did\s+not|didn't|failed\s+to|never|does\s+not|doesn't)\s+(?:sound|go\s+off|trigger|activate|work)\b|\bno\s+(?:alarm|alert)\s+(?:sounded|went\s+off|was\s+triggered)\b|\b(?:alarms?|alerts?)\s+never\s+(?:sounded|sounds|went\s+off|goes\s+off|triggered|activated|worked|beeped)\b`,
  ),
  entry(
    'p.no-alarm-verb',
    'performance',
    String.raw`\b(?:did\s+not|didn't|failed\s+to|never)\s+(?:alarm|alert|beep|warn)\b`,
  ),
  entry(
    'p.inaccurate',
    'performance',
    String.raw`\b(?:inaccurate|incorrect|wrong|false|erratic)\s+(?:readings?|results?|values?|doses?|dosing|measurements?)\b|\breadings?\s+(?:are|were|was|is)\s+(?:off|way\s+off|wrong|inaccurate)\b|\b(?:readings?|results?|values?|doses?|suggestions?|calculations?)\s+(?:(?:still|just|often|sometimes)\s+)?(?:doesn't|does\s+not|don't|do\s+not|didn't|did\s+not|never)\s+match\b`,
  ),
  entry(
    'p.dose',
    'performance',
    String.raw`\b(?:over|under)[-\s]?(?:dos(?:e|ed|ing)|deliver(?:y|ed)|infus(?:ion|ed))\b|\b(?:too\s+much|too\s+little)\s+(?:insulin|medication|drug|fluid)\b`,
  ),
  entry(
    'p.not-delivered',
    'performance',
    String.raw`\b(?:failed\s+to|did\s+not|didn't)\s+(?:deliver|infuse|dispense|inject)\b|\b(?:insulin|medication|drug|dose|bolus)\s+(?:was\s+)?not\s+(?:delivered|infused|given)\b`,
  ),
  entry(
    'p.component-failed',
    'performance',
    String.raw`\b(?:sensor|cartridge|pod|reservoir|pump|infusion\s+set|cannula|motor)\s+(?:failed|failure|malfunction(?:ed|ing)?)\b|\bmalfunction(?:ed|ing|s)?\b`,
  ),
  entry(
    'p.faster',
    'performance',
    String.raw`\b(?:faster|slower)\s+than\s+(?:programmed|prescribed|set|expected)\b`,
  ),
  // harm
  // Hospital care. Not an admission of fault ("admitted to dropping the pump"), but an "-ing" place name
  // before a facility noun is a hospital ("admitted to Kettering General", "to Reading Hospital").
  entry(
    'h.hospital',
    'harm',
    String.raw`\bhospitali[sz](?:ed|ation)\b|\b(?:admitted|readmitted)\s+(?:(?:him|her|them|me|us)\s+)?(?:to|into)\b(?!\s+(?!nursing\b)\w+ing\b(?!['’]|\s+(?:hospital|general|infirmary|royal|memorial|medical|county|university|regional|clinic|cent(?:re|er))\b))|\b(?:was|were|been|got)\s+(?:re)?admitted\b|\bambulance\b|\bparamedics?\b|\bintensive\s+care\b|\bICU\b`,
  ),
  // Case-sensitive: "ER", "EMS" and "ED" are emergency care; "edit", "credit" and "Ed" are not. "ED" also names
  // a department that orders supplies, so it counts only as a place someone went ("to the ED") or a visit, not a
  // delivery point ("the ED loading dock"). "EMS" is also a courier and an agency, so it counts only as a call
  // or a crew that came ("called EMS", "EMS arrived", "taken by EMS", a terse "EMS called"). Not "EMS called
  // to confirm the delivery window".
  entry(
    'h.er',
    'harm',
    String.raw`\b(?:ER|A&E)\b|(?<=\b(?:${anyCase('called|calling|phoned|dialed|dialled|rang')})\s+(?:${anyCase('the')}\s+)?|\b(?:${anyCase('taken|transported|brought')})\s+${anyCase('by')}\s+)EMS\b|\bEMS\s+(?:${anyCase('came|arrived|took|transported|responded')}|(?:${anyCase('was|were')})\s+${anyCase('called')}|${anyCase('called')}(?!\s+(?:${anyCase('to')}\s+(?!(?:${anyCase('the|a|an|scene|our|my|his|her|their')})\b)[a-zA-Z]+|${anyCase('about|back')})\b))\b|(?<=\b(?:${anyCase('to|in|at|from|into')})\s+(?:${anyCase('the')}\s+)?)\bED\b(?!\s+(?:${anyCase('loading|dock|entrance|reception|receiving|address')})\b)|\bED\s+(?:${anyCase('visits?|trips?|admissions?')})\b`,
    'g',
  ),
  entry(
    'h.emergency',
    'harm',
    String.raw`\bemergency\s+(?:room|department|visit|care)\b|\burgent\s+care\b`,
  ),
  entry('h.dka', 'harm', String.raw`\bDKA\b|\bketoacidosis\b`),
  // Ketones that were found, not a question ("what if I have ketones?"), a check or a strip order.
  entry(
    'h.ketones',
    'harm',
    String.raw`\b(?:moderate|large|high|elevated|positive|significant)\s+(?:(?:urine|blood)\s+)?ketones?\b|\b(?:with|had|showed|showing|spilling)\s+(?:(?:some|moderate|large|high|elevated)\s+)?ketones\b|\bketones?\s*(?:\+|pos(?:itive)?\b|(?:were|was|are|is)\s+(?:high|elevated|positive|moderate|large)\b)`,
  ),
  // A rescue drug given to a person ("gave her glucagon", "was given naloxone") or written as given
  // ("naloxone x1"). Not one that is received, ordered or taught ("how to give him glucagon", "was given a
  // glucagon kit"). "Had to give her glucagon" still counts.
  entry(
    'h.rescue-drug',
    'harm',
    String.raw`(?<!(?<!\b(?:had|needed)\s)\bto\s)\b(?:gave|give|given|giving|administered|injected)\s+(?:${PATIENT})\s+${RESCUE_DOSE}|\b(?:was|were|been|got)\s+given\s+${RESCUE_DOSE}|\b(?:${RESCUE_DRUG_NAMED})\s+(?:x\s?\d|(?:was|were)\s+(?:given|administered|needed)|given|administered)\b`,
  ),
  entry(
    'h.glycemia',
    'harm',
    String.raw`\bhyper-?glyc(?:a)?emi(?:a|c)\b|\bhypo-?glyc(?:a)?emi(?:a|c)\b`,
  ),
  entry('h.neuro', 'harm', String.raw`\bseizures?\b|\bunconscious\b|\bpassed\s+out\b|\bfainted\b`),
  entry(
    'h.death',
    'harm',
    String.raw`\b(?:death|deceased|passed\s+away)\b|\b(?=found\s+dead\b)(?<!\b(?:${DEVICE_SUBJECT})\s+(?:(?:was|were|is|are)\s+)?)found\s+dead\b(?!\s+(?:pixels?|batter(?:y|ies)|cells?)\b)|\b(?=found\s+dead\b)(?<=\b(?:${PERSON_NOUN})(?:'s|s'|s)?(?![a-z])[^.!?\n]{0,15}\b(?:${PERSON_DEVICE_LINK})\b[^.!?\n]{0,40})found\s+dead\b(?!\s+(?:pixels?|batter(?:y|ies)|cells?)\b)|\b(?=died\b)(?<=\b(?:${PERSON_NOUN})(?:'s|s'|s)?(?![a-z])[^.!?\n]{0,15}\b(?:${PERSON_DEVICE_LINK})\b[^.!?\n]{0,40})died\b|\b(?=died\b)(?<!\b(?:${DEVICE_SUBJECT})\s+(?:(?:has|had|have|just|completely|suddenly|already|then)\s+)?)died\b|\bfatal(?:ity)?\b(?!\s+(?:error|errors|exception|fault|crash|bug)\b)`,
  ),
  entry(
    'h.surgery',
    'harm',
    String.raw`\bsurgery\b|\bsurgical\s+(?:removal|intervention|procedure|repair|revision|explant|excision|correction|treatment|extraction|site\s+infection|debridement|drainage|complications?|emergency)\b|\bsurgically\s+(?:removed|repaired|revised|explanted|excised|extracted|drained|treated)\b|\b(?:removed|explanted|excised|extracted|repaired|revised|drained|taken\s+out)\s+surgically\b|\bsurgically\s+taken\s+out\b|\bpost-?surgical\b|\bstitches\b|\bsutures?\b`,
  ),
  entry(
    'h.injury',
    'harm',
    String.raw`\binjur(?:y|ies|ed)\b|\bbleeding\b|\bwound\b(?!\s+(?:around|round|up|onto|into|tight|tightly|back)\b)`,
  ),
  entry(
    'h.burn-injury',
    'harm',
    String.raw`\bburn(?:ed|t)?\s+(?:on|to)\s+(?:my|his|her|the|their)\b`,
  ),
  // Injury forms only: a burn someone got or has, not "burns out", "burn cream" or "burn rate".
  // "In", "down" and "through" rule it out only when no possessive or article follows ("a burn in my arm" counts).
  // "Got burned by" counts only when a device follows ("by the pump", not "by the price increase"),
  // with no price noun in the same phrase ("by the battery replacement cost", "by the pump's price").
  entry(
    'h.burn',
    'harm',
    String.raw`\b(?:got|get|gets|getting|have|has|had|having|suffered|suffers|suffering|sustained|sustains|received)\s+(?:(?:a|an|some|several|multiple|two|three|small|minor|mild|bad|severe|serious|nasty|painful|deep|blistering|chemical|thermal|electrical|${BURN_DEGREE})\s+){0,3}burns?\b(?!-in\b|\s+(?:marks?|rate|cream|gel|ointment|notice|out|(?:in|down|through)\b(?!\s+(?:my|his|her|their|the|your)\b))\b)|\b${BURN_DEGREE}\s+burns?\b|\b(?:i|he|she|we|they)\s+(?:got|get|gets|was|were|have\s+been|has\s+been|had\s+been)\s+burn(?:ed|t)\b(?:(?!\s+(?:out|by)\b)|\s+by\s+(?:(?:${DETERMINER})\s+)?(?:[\w-]+\s+)?(?:${SHOCK_SOURCE})\b(?!(?:'s?)?${PRICE_AFTER}))`,
  ),
  // Injury forms only: a shock someone got from a device, not surprise at a price.
  entry(
    'h.shock',
    'harm',
    String.raw`\b(?:got|get|gets|getting|received|receive|receives|felt|feel|feels|suffered|suffers|had|have|has|took|takes|(?:gave|gives|give|giving)\s+(?:me|him|her|us|them))\s+(?:(?:a|an|another|several|multiple|repeated|some|two|three|small|minor|mild|slight|bad|strong|painful|nasty|severe)\s+){0,2}electric(?:al)?\s+shocks?\b|\belectrocut(?:ed|ion)\b|${DEVICE_SHOCK}`,
  ),
  // Not a pack count ("test strips, 300 count"), a model or order number ("meter model: 450") or a
  // frequency ("fingersticks 300 times"). A range counts when a glucose word or a person sits or climbs in it
  // ("he stayed in the 300s"), not costs that "went up into the 200s".
  entry(
    'h.high-glucose',
    'harm',
    String.raw`\b(?:${GLUCOSE_WORD})\b${NOT_SUPPLY}[^.\d]{0,25}${NOT_AFTER_MARKER}\b[3-9]\d{2}\b${NOT_DATE_OR_TIME}${NOT_BEFORE_COUNT}${NOT_BEFORE_DURATION}|\b(?:${GLUCOSE_WORD}|i|he|she|they|we|(?:my|our|his|her|their)\s+(?:son|daughter|child|kid|baby|husband|wife|partner|patient)|(?:the\s+)?(?:patient|pt))(?:'ve|'s|'d|'m|'re)?\s+(?:(?:has|have|had|was|were|is|are|been|kept|just|then)\s+){0,2}(?:sat|sitting|stayed|staying|stuck|ran|running|hovered|hovering|climbed|climbing|rose|rising|went|spiked|spiking)\s+(?:up\s+)?(?:in|into)\s+the\s+(?:(?:high|mid|upper)\s+)?[2-5]\d0s\b`,
  ),
  entry(
    'h.low-glucose',
    'harm',
    String.raw`\b(?:${GLUCOSE_WORD})\b${NOT_SUPPLY}[^.\d]{0,25}${NOT_AFTER_MARKER}${NOT_A_DATE}\b[1-5]\d\b${NOT_DATE_OR_TIME}${NOT_BEFORE_COUNT}${NOT_BEFORE_DURATION}(?!\s*(?:units|%|g\b|grams))`,
  ),
];
