// "Sync stock to list": what changed on the grocery list once it was rebuilt
// against today's kitchen stock and the staples you always have.

export interface SyncLine {
  name: string;
  quantity: number;
  unit: string;
  isCustom?: boolean;
}

export interface ListSyncSummary {
  /** Lines that dropped off because the kitchen or the always-have staples cover them. */
  removed: string[];
  /** Lines that stay but now buy less. */
  reduced: string[];
  /** Lines that came back or now buy more, e.g. a staple you no longer always have. */
  added: string[];
}

const shortName = (name: string) => name.split('(')[0].trim();

/** Compares the generated lines before and after a sync. Your own custom lines are never touched, so they are left out. */
export function summariseListSync(before: SyncLine[], after: SyncLine[]): ListSyncSummary {
  const prev = new Map(before.filter((l) => !l.isCustom).map((l) => [l.name, l]));
  const next = new Map(after.filter((l) => !l.isCustom).map((l) => [l.name, l]));
  const removed: string[] = [];
  const reduced: string[] = [];
  const added: string[] = [];
  for (const [name, old] of prev) {
    const now = next.get(name);
    if (!now) removed.push(name);
    else if (now.unit === old.unit && now.quantity < old.quantity - 0.001) reduced.push(name);
    else if (now.unit === old.unit && now.quantity > old.quantity + 0.001) added.push(name);
  }
  for (const name of next.keys()) if (!prev.has(name)) added.push(name);
  return { removed: removed.sort(), reduced: reduced.sort(), added: added.sort() };
}

function names(list: string[], max = 3): string {
  const shown = list.slice(0, max).map(shortName);
  const rest = list.length - shown.length;
  return rest > 0 ? `${shown.join(', ')} and ${rest} more` : shown.join(', ');
}

const items = (n: number) => (n === 1 ? '1 item' : `${n} items`);

/** One plain sentence about what the sync did, for the status line under the button. */
export function listSyncMessage(s: ListSyncSummary): string {
  const parts: string[] = [];
  if (s.removed.length) parts.push(`took off ${items(s.removed.length)} you have (${names(s.removed)})`);
  if (s.reduced.length) parts.push(`buys less of ${items(s.reduced.length)} (${names(s.reduced)})`);
  if (s.added.length) parts.push(`now buys ${items(s.added.length)} you no longer have (${names(s.added)})`);
  if (parts.length === 0) return 'Your grocery list already matches your stock.';
  const joined = parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;
  return `Your grocery list ${joined}.`;
}
