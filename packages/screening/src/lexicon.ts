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
/** Drugs given to reverse an overdose, a severe low or anaphylaxis. */
const RESCUE_DRUG = 'naloxone|narcan|glucagon|epinephrine|epi-?pens?|dextrose';
/** Glucose guard: a number right after a model, reference or order marker ("model: 450") is not a reading. */
const NOT_AFTER_MARKER = String.raw`(?<!(?:\bmodel|\bref|#|\bno\.?|\bnumber|\border|\bitem|\bsku):?\s?)`;
/** Glucose guard: a number right before a pack unit ("300 count", "50 strips") is not a reading. */
const NOT_BEFORE_COUNT = String.raw`(?!\s?(?:count|ct|packs?|pcs|pieces|strips|lancets|boxes|units)\b)`;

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
  // Lay words for a cannula count too ("a small plastic tube"), but not tubing: kinked tubing is usually routing.
  entry(
    'q.bent',
    'quality',
    String.raw`\bbent\s+(?:needle|cannula|pin|connector)\b|\b(?:needle|cannula)\s+(?:was\s+)?bent\b|\b(?:kinked|folded|crimped)\s+(?:over\s+)?(?:needles?|cannulas?|catheters?)\b|\b(?:needles?|cannulas?|catheters?|(?:(?:soft|little|small|plastic|flexible)\s+){1,2}tubes?)\b[^.!?]{0,30}?\b(?:was|were|is|are|came\s+out|had\s+been)\s+(?:(?:all|partly|slightly|completely|badly)\s+)?(?:bent|kinked|folded|crimped)\b`,
  ),
  // A part that pulled or came away from the part it is fixed to. Not "disconnected from the line".
  entry(
    'q.separated',
    'quality',
    String.raw`\b(?:(?:pulled|came|comes|broke|breaks|popped|pops|worked)\s+(?:free|loose|away)\s+(?:of|from)|(?:separated|detached)\s+from)\s+(?:(?:the|its|their)\s+)?(?:[\w-]+\s+)?(?:${PART})\b`,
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
  // A device that turns itself off, or turns off partway through therapy. Not one "powered off" for storage.
  entry(
    'r.power-off',
    'reliability',
    String.raw`\b(?:pumps?|pods?|devices?|units?|controllers?|receivers?|transmitters?|monitors?|meters?)\s+(?:(?:just|suddenly|then|randomly|unexpectedly|spontaneously)\s+)?(?:powered|switched|turned|shut)\s+(?:itself\s+)?(?:off|down)\b|\b(?:powered|powers|power|shut|shuts|switched|switches|switch|turned|turns|turn)\s+(?:itself\s+)?(?:off|down)\s+(?:mid-?\s?(?:infusion|dose|bolus|delivery|therapy|treatment|run|cycle)|in\s+the\s+middle\s+of|during\s+(?:(?:an?|the|my|his|her)\s+)?(?:infusion|dose|bolus|delivery|therapy|treatment))\b`,
  ),
  // A screen that has gone black or blank. Not one that dims to save power ("goes black after a minute").
  entry(
    'r.blank-screen',
    'reliability',
    String.raw`\b(?:screens?|displays?)\s+(?:(?:is|was|were|are|went|turned|has\s+gone|had\s+gone|stays|stayed|remains|remained|completely|totally|just|suddenly)\s+){0,2}(?:black|blank)\b(?!\s+(?:background|theme|mode|and\s+white)\b)`,
  ),
  // A setup or delivery step that failed. Not "if activation fails" or a parcel "delivery failed".
  entry(
    'r.step-failed',
    'reliability',
    String.raw`\b(?:activation|priming|pairing|calibration|insertion|start-?up|warm-?up|sync(?:ing)?|bolus|infusion)\s+(?:(?:has|had|have)\s+)?(?:failed|failures?|keeps\s+failing|kept\s+failing)\b|\bfail(?:ed|ing)?\s+(?:(?:the|at|during)\s+)?(?:activation|priming|pairing|calibration|insertion|start-?up|warm-?up)\b`,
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
    String.raw`\b(?:lost|losing|loses|drops?|dropped)\s+(?:the\s+)?(?:connection|pairing|bluetooth|signal)\b|\b(?:connection|pairing|bluetooth|signal|(?:sensor|bluetooth|radio|wireless|pod|pump)\s+link)\s+(?:(?:was|is|has|had|keeps|kept|got|gets)\s+)?(?:lost|dropped|dropping|drops|disconnected)\b`,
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
  // Smelling insulin at the site or on clothes is how a slow leak is usually noticed.
  entry(
    'p.leak',
    'performance',
    String.raw`\bleak(?:s|ed|ing|age|y)?\b|\b(?:smell(?:s|ed|ing)?|smelt)\s+(?:(?:of|like)\s+)?insulin\b|\binsulin[-\s]smell(?:s|ing|y)?\b`,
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
  entry(
    'h.hospital',
    'harm',
    String.raw`\bhospitali[sz](?:ed|ation)\b|\b(?:admitted|readmitted)\s+(?:(?:him|her|them|me|us)\s+)?(?:to|into)\b|\b(?:was|were|been|got)\s+(?:re)?admitted\b|\bambulance\b|\bparamedics?\b|\bintensive\s+care\b|\bICU\b`,
  ),
  // Case-sensitive: "ED" and "EMS" are emergency care; "edit", "credit" and "Ed" are not.
  entry('h.er', 'harm', String.raw`\b(?:ER|A&E|ED|EMS)\b`, 'g'),
  entry(
    'h.emergency',
    'harm',
    String.raw`\bemergency\s+(?:room|department|visit|care)\b|\burgent\s+care\b`,
  ),
  entry('h.dka', 'harm', String.raw`\bDKA\b|\bketoacidosis\b`),
  // Ketones that were found, not a question about checking them or a strip order.
  entry(
    'h.ketones',
    'harm',
    String.raw`\b(?:moderate|large|high|elevated|positive|significant)\s+(?:(?:urine|blood)\s+)?ketones?\b|\b(?:with|had|has|have|having|showed|showing|spilling)\s+(?:(?:some|moderate|large|high|elevated)\s+)?ketones\b|\bketones?\s*(?:\+|pos(?:itive)?\b|(?:were|was|are|is)\s+(?:high|elevated|positive|moderate|large)\b)`,
  ),
  // A rescue drug that was given, not one that is ordered or stored.
  entry(
    'h.rescue-drug',
    'harm',
    String.raw`\b(?:gave|give|given|giving|needed|required|received|administered|injected)\s+(?:(?:him|her|them|me|us|the\s+patient)\s+)?(?:(?:a|an|the|some|another|IV|IM|intranasal|emergency)\s+){0,2}(?:(?:dose|doses|shot|injection)\s+of\s+)?(?:${RESCUE_DRUG})\b|\b(?:${RESCUE_DRUG})\s+(?:x\s?\d|(?:was|were)\s+(?:given|administered|needed)|given|administered)\b`,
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
  // Not a pack count ("test strips, 300 count") or a model or order number ("meter model: 450").
  // A range counts when readings sit or climb in it ("stayed in the 300s"), not a price "in the 200s".
  entry(
    'h.high-glucose',
    'harm',
    String.raw`\b(?:${GLUCOSE_WORD})\b[^.\d]{0,25}${NOT_AFTER_MARKER}\b[3-9]\d{2}\b${NOT_BEFORE_COUNT}|\b(?:sat|sitting|stayed|staying|stuck|ran|running|hovered|hovering|climbed|climbing|rose|rising|went|spiked|spiking)\s+(?:up\s+)?(?:in|into)\s+the\s+(?:(?:high|mid|upper)\s+)?[2-5]\d0s\b`,
  ),
  entry(
    'h.low-glucose',
    'harm',
    String.raw`\b(?:${GLUCOSE_WORD})\b[^.\d]{0,25}${NOT_AFTER_MARKER}\b[1-5]\d\b${NOT_BEFORE_COUNT}(?!\s*(?:min|minutes|hours|days|units|%|g\b|grams))`,
  ),
];
