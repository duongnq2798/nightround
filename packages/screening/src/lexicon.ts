import type { LexiconEntry, MatchKind } from './types.js';

const entry = (id: string, kind: MatchKind, source: string, flags = 'gi'): LexiconEntry => ({
  id,
  kind,
  pattern: new RegExp(source, flags),
});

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
    String.raw`\b(?:labels?|box|carton)\b[^.]{0,40}\b(?:doesn't|does\s+not|don't|do\s+not)\s+match\b|\bmismatch(?:ed)?\s+(?:label|lot|expiry)\b|\bwhich\s+(?:one|lot|label)\s+is\s+(?:right|correct)\b`,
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
    String.raw`\b(?:arrived|came|was|were)\s+(?:damaged|broken|defective|dented)\b|\bdamaged\s+(?:on|upon)\s+arrival\b`,
  ),
  entry(
    'q.defective',
    'quality',
    String.raw`\bdefect(?:ive|s)?\b|\bfaulty\b|\bmanufacturing\s+(?:defect|issue|flaw)\b`,
  ),
  entry(
    'q.packaging',
    'quality',
    String.raw`\b(?:packaging|seal|pouch|blister)\s+(?:was\s+|is\s+)?(?:torn|open(?:ed)?|broken|damaged|punctured)\b`,
  ),
  entry(
    'q.missing-part',
    'quality',
    String.raw`\bmissing\s+(?:part|parts|piece|component|cap|needle|tubing)\b`,
  ),
  entry(
    'q.bent',
    'quality',
    String.raw`\bbent\s+(?:needle|cannula|pin|connector)\b|\b(?:needle|cannula)\s+(?:was\s+)?bent\b`,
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
    String.raw`\bbattery\b[^.]{0,30}\b(?:drain(?:s|ed|ing)?|died|dies|dead|only\s+lasts?|swell(?:ing|ed)?)\b`,
  ),
  entry(
    'd.adhesive',
    'durability',
    String.raw`\b(?:adhesive|patch|pod|sensor)\b[^.]{0,30}\b(?:peel(?:s|ed|ing)?\s+off|fell\s+off|falls\s+off|stopped\s+sticking|won't\s+stick|doesn't\s+stick)\b`,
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
    String.raw`\b(?:lost|losing|loses|drops?|dropped)\s+(?:the\s+)?(?:connection|pairing|bluetooth|signal)\b`,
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
  entry('s.shock', 'safety', String.raw`\b(?:electric(?:al)?\s+)?shock(?:ed)?\b`),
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
  entry('p.leak', 'performance', String.raw`\bleak(?:s|ed|ing|age|y)?\b`),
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
    String.raw`\b(?:inaccurate|incorrect|wrong|false|erratic)\s+(?:readings?|results?|values?|doses?|dosing|measurements?)\b|\breadings?\s+(?:are|were|was|is)\s+(?:off|way\s+off|wrong|inaccurate)\b`,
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
    String.raw`\bhospitali[sz](?:ed|ation)\b|\b(?:admitted|readmitted)\s+(?:to|into)\b|\bambulance\b|\bparamedics?\b|\bintensive\s+care\b|\bICU\b`,
  ),
  entry('h.er', 'harm', String.raw`\b(?:ER|A&E)\b`, 'g'),
  entry(
    'h.emergency',
    'harm',
    String.raw`\bemergency\s+(?:room|department|visit|care)\b|\burgent\s+care\b`,
  ),
  entry('h.dka', 'harm', String.raw`\bDKA\b|\bketoacidosis\b`),
  entry(
    'h.glycemia',
    'harm',
    String.raw`\bhyper-?glyc(?:a)?emi(?:a|c)\b|\bhypo-?glyc(?:a)?emi(?:a|c)\b`,
  ),
  entry('h.neuro', 'harm', String.raw`\bseizures?\b|\bunconscious\b|\bpassed\s+out\b|\bfainted\b`),
  entry('h.death', 'harm', String.raw`\b(?:died|death|deceased|fatal(?:ity)?|passed\s+away)\b`),
  entry('h.surgery', 'harm', String.raw`\bsurg(?:ery|ical)\b|\bstitches\b|\bsutures?\b`),
  entry('h.injury', 'harm', String.raw`\binjur(?:y|ies|ed)\b|\bbleeding\b|\bwound\b`),
  entry(
    'h.burn-injury',
    'harm',
    String.raw`\bburn(?:ed|t)?\s+(?:on|to)\s+(?:my|his|her|the|their)\b`,
  ),
  entry(
    'h.high-glucose',
    'harm',
    String.raw`\b(?:blood\s+(?:sugar|glucose)|glucose|BG|sugars?)\b[^.\d]{0,25}\b[3-9]\d{2}\b`,
  ),
  entry(
    'h.low-glucose',
    'harm',
    String.raw`\b(?:blood\s+(?:sugar|glucose)|glucose|BG|sugars?)\b[^.\d]{0,25}\b[1-5]\d\b(?!\s*(?:min|minutes|hours|days|units|%|g\b|grams))`,
  ),
];
