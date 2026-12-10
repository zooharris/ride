/** Moved here from src/ui/MapBlock.tsx unchanged (10 Dec), so the watch's frame can name the road without the map. */
/** The road a turn leads onto, from the route's own instruction: "Turn right onto Market St" gives "Market St". Nothing
 *  is returned unless the instruction names the road after "onto" or "on"; a side ("on the Right") or a distance
 *  ("on 12 miles") is never taken for a road. */
export function roadName(text?: string): string | undefined {
  // A full stop after a short form ("St. Mary St.") does not end the name.
  const t = text?.replace(/\b(St|Mt|Ft|Ave|Rd|Dr|Ln|Blvd|Hwy|Pkwy|Ct|Pl|Sq|Ter|N|S|E|W|NE|NW|SE|SW)\.(?=\s|$)/g, '$1');
  const m = t?.match(/\b(?:onto|on to|on)\s+((?:the\s+)?[A-Z0-9][^.,;:!?()]{1,40}?)\s*(?:[.,;:!?(]|$|\s+(?:for|toward|towards|and|then)\b)/);
  const name = m?.[1].trim();
  if (!name || /^(the\s+)?(left|right)$/i.test(name) || /^\d+(\.\d+)?\s*(mi|miles?|km|kilomet(er|re)s?|m|met(er|re)s?|ft|feet|yards?|yd)$/i.test(name)) return undefined;
  return name;
}
