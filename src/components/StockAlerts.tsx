import React from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, ArrowRight, Clock, PackageMinus } from 'lucide-react';
import { useStock } from '../context/StockContext';
import { daysUntil } from '../lib/kitchenStock';

const short = (name: string) => name.split('(')[0].trim();

/** Home page card: food that's expired, about to expire or running low. Hidden when all is well. */
export const StockAlerts: React.FC = () => {
  const { alerts, loading } = useStock();
  const { expired, expiring, low } = alerts;
  if (loading || expired.length + expiring.length + low.length === 0) return null;

  const rows = [
    ...expired.map((g) => ({
      key: `x-${g.itemName}`,
      icon: AlertTriangle,
      tone: 'text-[var(--ck-danger)]',
      text: `${short(g.itemName)} has expired. Check it and remove it from stock`,
    })),
    ...expiring.map((g) => {
      const d = daysUntil(g.nextExpiry);
      return {
        key: `e-${g.itemName}`,
        icon: Clock,
        tone: 'text-[var(--ck-accent)]',
        text: `${short(g.itemName)}: use ${d === 0 ? 'today' : d === 1 ? 'by tomorrow' : `within ${d} days`}. Your next plan cooks it first`,
      };
    }),
    ...low.map((g) => ({
      key: `l-${g.itemName}`,
      icon: PackageMinus,
      tone: 'text-[var(--ck-warn-text)]',
      text: `${short(g.itemName)} is running low (${g.total} ${g.unit} left)`,
    })),
  ];

  return (
    <section aria-label="Kitchen stock alerts" className="ck-panel rounded-3xl p-5 space-y-3">
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-editorial font-bold text-lg">Kitchen stock needs attention</h2>
        <Link
          to="/kitchen-stock"
          className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--ck-primary)] hover:underline whitespace-nowrap"
        >
          Open stock <ArrowRight className="w-3.5 h-3.5" />
        </Link>
      </div>
      <ul className="space-y-2">
        {rows.slice(0, 6).map(({ key, icon: Icon, tone, text }) => (
          <li key={key} className="flex items-start gap-2 text-sm">
            <Icon className={`w-4 h-4 mt-0.5 shrink-0 ${tone}`} />
            <span>{text}</span>
          </li>
        ))}
      </ul>
      {rows.length > 6 && <p className="text-xs text-[var(--ck-text-muted)]">+{rows.length - 6} more</p>}
    </section>
  );
};
