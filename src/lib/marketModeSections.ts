/** Market Mode groups the list by where things are bought, in shopping order. */
export interface SectionGroup<T> {
  section: string;
  key: string;
  items: T[];
}

/** Keeps the incoming order (already sorted by section, then name) and splits it into sections. */
export function groupBySection<T extends { category: string }>(items: T[]): SectionGroup<T>[] {
  const groups: SectionGroup<T>[] = [];
  for (const item of items) {
    const section = item.category || 'Other Essentials';
    let group = groups.find((g) => g.section === section);
    if (!group) {
      group = { section, key: section.toLowerCase().replace(/[^a-z0-9]+/g, '-'), items: [] };
      groups.push(group);
    }
    group.items.push(item);
  }
  return groups;
}
