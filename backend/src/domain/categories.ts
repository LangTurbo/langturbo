/**
 * The Category taxonomy: Apple Podcasts' top-level categories, vendored as a
 * frozen list so our shelves don't move if Apple restructures theirs
 * (ADR-0001).
 *
 * Top-level only. A subcategory volunteered by a source may be stored on a
 * Show, but it is not a browse axis.
 */
export const CATEGORIES = [
  "Arts",
  "Business",
  "Comedy",
  "Education",
  "Fiction",
  "Government",
  "Health & Fitness",
  "History",
  "Kids & Family",
  "Leisure",
  "Music",
  "News",
  "Religion & Spirituality",
  "Science",
  "Society & Culture",
  "Sports",
  "TV & Film",
  "Technology",
  "True Crime",
] as const;

export type Category = (typeof CATEGORIES)[number];

const KNOWN = new Set<string>(CATEGORIES);

export function isCategory(value: string): value is Category {
  return KNOWN.has(value);
}
