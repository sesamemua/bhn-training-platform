/**
 * Order of the menu's main sections, per person. Pure and client-safe:
 * the sidebar sorts with it and the preferences API validates with it.
 */
export const MENU_SECTIONS = ["engage", "experience", "equip", "workspace"] as const;
export type MenuSection = (typeof MENU_SECTIONS)[number];

/** Known ids only, each once. */
export function cleanSections(raw: unknown): MenuSection[] {
  return Array.isArray(raw) ? MENU_SECTIONS.filter((s) => raw.includes(s)).sort((a, b) => raw.indexOf(a) - raw.indexOf(b)) : [];
}

/** Saved sections first in their saved order, then the rest as usual. */
export function orderSections(shown: readonly MenuSection[], saved: readonly string[] = []): MenuSection[] {
  const rank = (s: MenuSection) => (saved.includes(s) ? saved.indexOf(s) : saved.length + shown.indexOf(s));
  return [...shown].sort((a, b) => rank(a) - rank(b));
}

/** Swap a section with its neighbour (-1 up, 1 down). */
export function moveSection(shown: readonly MenuSection[], id: MenuSection, by: -1 | 1): MenuSection[] {
  const next = [...shown];
  const from = next.indexOf(id);
  const to = from + by;
  if (from < 0 || to < 0 || to >= next.length) return next;
  [next[from], next[to]] = [next[to], next[from]];
  return next;
}
