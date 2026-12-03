import type { GroceryItem, Plan } from '../types/chowkart';
import { formatNaira, recalculateGroceryTotals, formatQtyUnit } from './plannerEngine';

export function formatGroceryListForShare(plan: Plan, items: GroceryItem[]): string {
  const totals = recalculateGroceryTotals(items, plan.totalBudget);
  const grouped = new Map<string, GroceryItem[]>();
  for (const item of items) {
    const arr = grouped.get(item.category) || [];
    arr.push(item);
    grouped.set(item.category, arr);
  }

  const lines: string[] = [
    `*ChowKart Grocery List — ${plan.title}*`,
    `Market: ${plan.marketName} (${plan.locationArea})`,
    `Budget: ${formatNaira(plan.totalBudget)} | Est. Range: ${formatNaira(totals.estimatedMinTotal)} – ${formatNaira(totals.estimatedMaxTotal)}`,
    `Remaining at max estimate: ${formatNaira(totals.remainingAtMaxEstimate)}`,
    '',
  ];

  for (const [category, catItems] of grouped) {
    lines.push(`*${category}*`);
    for (const item of catItems) {
      const check = item.isPurchased ? '[x]' : '[ ]';
      lines.push(
        `${check} ${item.name} — ${formatQtyUnit(item.quantity, item.unit)} (${formatNaira(item.lineTotalMin)}–${formatNaira(item.lineTotalMax)})`
      );
    }
    lines.push('');
  }

  lines.push('Note: Local market prices vary by seller; bargain where possible.');
  lines.push('Planned with ChowKart — Structure makes good food effortless.');
  return lines.join('\n');
}

export function buildWhatsAppShareUrl(text: string): string {
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

export const EXPORT_IMAGE_WIDTH = 900;
const HEADER_HEIGHT = 230;
const ROW_HEIGHT = 58;
const FOOTER_HEIGHT = 130;

export function computeExportImageHeight(itemCount: number): number {
  return HEADER_HEIGHT + Math.max(0, itemCount) * ROW_HEIGHT + FOOTER_HEIGHT;
}

export function downloadGroceryListImage(plan: Plan, items: GroceryItem[]): void {
  const totals = recalculateGroceryTotals(items, plan.totalBudget);
  const width = EXPORT_IMAGE_WIDTH;
  const headerHeight = HEADER_HEIGHT;
  const rowHeight = ROW_HEIGHT;
  const height = computeExportImageHeight(items.length);

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  // Warm cream background
  ctx.fillStyle = '#F8F0E4';
  ctx.fillRect(0, 0, width, height);

  // Header band
  ctx.fillStyle = '#416B45';
  ctx.fillRect(0, 0, width, 150);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 34px system-ui, -apple-system, sans-serif';
  ctx.fillText('ChowKart Grocery List', 44, 58);

  ctx.font = '18px system-ui, -apple-system, sans-serif';
  ctx.fillStyle = '#E8F3E9';
  ctx.fillText(`${plan.title}  •  ${plan.marketName} (${plan.locationArea})`, 44, 96);
  ctx.fillText(
    `Budget: ${formatNaira(plan.totalBudget)}  •  Est. Total: ${formatNaira(totals.estimatedMinTotal)} – ${formatNaira(totals.estimatedMaxTotal)}`,
    44,
    126
  );

  // Notice bar
  ctx.fillStyle = '#FFFDF9';
  ctx.fillRect(36, 170, width - 72, 42);
  ctx.strokeStyle = '#E2D3BE';
  ctx.strokeRect(36, 170, width - 72, 42);
  ctx.fillStyle = '#76513C';
  ctx.font = '15px system-ui, -apple-system, sans-serif';
  ctx.fillText(
    'Price Notice: Ranges reflect sample/recorded market estimates. Bargain at the market; actual prices may vary.',
    52,
    196
  );

  // Rows — render every item without truncation
  let y = headerHeight;
  items.forEach((item, index) => {
    ctx.fillStyle = index % 2 === 0 ? '#FFFDF9' : '#F4EADF';
    ctx.fillRect(36, y, width - 72, rowHeight - 6);
    ctx.strokeStyle = '#E2D3BE';
    ctx.strokeRect(36, y, width - 72, rowHeight - 6);

    // Checkbox
    ctx.strokeStyle = item.isPurchased ? '#416B45' : '#76513C';
    ctx.lineWidth = 2;
    ctx.strokeRect(54, y + 15, 22, 22);
    if (item.isPurchased) {
      ctx.fillStyle = '#416B45';
      ctx.fillRect(58, y + 19, 14, 14);
    }

    ctx.fillStyle = '#1E1B18';
    ctx.font = 'bold 18px system-ui, -apple-system, sans-serif';
    ctx.fillText(item.name.slice(0, 36), 92, y + 26);

    ctx.fillStyle = '#5E5349';
    ctx.font = '14px system-ui, -apple-system, sans-serif';
    ctx.fillText(`${formatQtyUnit(item.quantity, item.unit)}  •  ${item.category}  •  ${item.priceSource}`, 92, y + 44);

    ctx.fillStyle = '#1E1B18';
    ctx.font = 'bold 17px monospace';
    const priceText = `${formatNaira(item.lineTotalMin)}–${formatNaira(item.lineTotalMax)}`;
    const textWidth = ctx.measureText(priceText).width;
    ctx.fillText(priceText, width - 56 - textWidth, y + 32);

    y += rowHeight;
  });

  // Footer
  ctx.fillStyle = '#416B45';
  ctx.font = 'bold 20px system-ui, -apple-system, sans-serif';
  ctx.fillText(
    `Remaining at max estimate: ${formatNaira(totals.remainingAtMaxEstimate)}  (${items.length} items)`,
    44,
    height - 70
  );
  ctx.fillStyle = '#5E5349';
  ctx.font = '15px system-ui, -apple-system, sans-serif';
  ctx.fillText('ChowKart — Structure makes good food effortless. Available offline in Market Mode.', 44, height - 38);

  const link = document.createElement('a');
  link.download = `chowkart-list-${plan.id}.png`;
  link.href = canvas.toDataURL('image/png');
  link.click();
}
