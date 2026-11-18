const LOT_RE =
  /\b(?:lot|batch)(?:\s*(?:no\.?|number|num\.?|#))?\s*[:#]?\s*((?=[A-Z0-9-]*\d)[A-Z0-9][A-Z0-9-]{2,19})\b/gi;

export function findLotMentions(text: string): string[] {
  const lots: string[] = [];
  for (const match of text.matchAll(LOT_RE)) {
    const lot = match[1]?.toUpperCase();
    if (lot && !lots.includes(lot)) lots.push(lot);
  }
  return lots;
}
