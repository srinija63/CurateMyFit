import type { ReactNode } from 'react';
import type { ThreeDMarqueeRow } from '@/components/ThreeDMarquee';

const glass =
  'rounded-2xl border border-white/[0.08] bg-white/[0.04] p-4 shadow-[0_20px_50px_-20px_rgba(0,0,0,0.55)] backdrop-blur-md md:p-5';

function MiniBars() {
  const h = [40, 65, 45, 80, 55, 70, 50];
  return (
    <div className="flex h-16 items-end gap-1.5">
      {h.map((pct, i) => (
        <div
          key={i}
          className="w-2 rounded-sm bg-gradient-to-t from-cyan-500/30 to-emerald-400/90"
          style={{ height: `${pct}%` }}
        />
      ))}
    </div>
  );
}

function IncomeExpenseSpark() {
  return (
    <svg viewBox="0 0 120 48" className="h-12 w-full text-emerald-400/90" aria-hidden>
      <defs>
        <linearGradient id="g1" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="rgb(52 211 153)" stopOpacity="0.35" />
          <stop offset="100%" stopColor="rgb(52 211 153)" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path
        d="M0 38 L20 28 L40 32 L60 12 L80 22 L100 8 L120 14 L120 48 L0 48 Z"
        fill="url(#g1)"
      />
      <path
        d="M0 38 L20 28 L40 32 L60 12 L80 22 L100 8 L120 14"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
      />
    </svg>
  );
}

function CardShell({
  title,
  subtitle,
  children,
  className = '',
}: {
  title: string;
  subtitle?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={`${glass} w-[220px] md:w-[260px] ${className}`}>
      <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
        {title}
      </p>
      {subtitle ? (
        <p className="mt-0.5 text-xs text-slate-400">{subtitle}</p>
      ) : null}
      <div className="mt-3">{children}</div>
    </div>
  );
}

/** Finance-themed nodes for the 3D marquee (all React nodes, no image URLs). */
export function getFinanceMarqueeRows(): ThreeDMarqueeRow[] {
  const rowA = [
    <CardShell key="a1" title="Cash flow" subtitle="Last 30 days">
      <div className="flex items-baseline justify-between">
        <span className="text-2xl font-semibold tracking-tight text-white">$48.2k</span>
        <span className="text-xs font-medium text-emerald-400/90">+12.4%</span>
      </div>
      <MiniBars />
    </CardShell>,
    <CardShell key="a2" title="Income vs expense" subtitle="Weekly trend">
      <IncomeExpenseSpark />
      <div className="mt-2 flex justify-between text-[10px] text-slate-500">
        <span>Income</span>
        <span className="text-emerald-400/80">Expense</span>
      </div>
    </CardShell>,
    <CardShell key="a3" title="Transactions" subtitle="Pending review">
      <ul className="space-y-2 text-xs">
        {[
          ['Stripe payout', '+ $2,400'],
          ['AWS', '- $184'],
          ['Payroll', '- $18.2k'],
        ].map(([a, b]) => (
          <li
            key={a}
            className="flex justify-between border-b border-white/[0.06] pb-2 last:border-0"
          >
            <span className="text-slate-300">{a}</span>
            <span className="font-mono text-slate-200">{b}</span>
          </li>
        ))}
      </ul>
    </CardShell>,
    <CardShell key="a4" title="Analytics" subtitle="Conversion">
      <div className="flex gap-3">
        <div className="flex-1 rounded-xl bg-white/[0.06] p-3 text-center">
          <p className="text-lg font-semibold text-white">3.8%</p>
          <p className="text-[10px] text-slate-500">CTR</p>
        </div>
        <div className="flex-1 rounded-xl bg-white/[0.06] p-3 text-center">
          <p className="text-lg font-semibold text-white">$1.02</p>
          <p className="text-[10px] text-slate-500">ARPU</p>
        </div>
      </div>
    </CardShell>,
    <CardShell key="a5" title="Budget" subtitle="Q1 marketing">
      <div className="space-y-2">
        <div className="flex justify-between text-xs text-slate-400">
          <span>Used</span>
          <span className="font-mono text-slate-200">72%</span>
        </div>
        <div className="h-2 overflow-hidden rounded-full bg-white/[0.08]">
          <div className="h-full w-[72%] rounded-full bg-gradient-to-r from-violet-500 to-cyan-400" />
        </div>
      </div>
    </CardShell>,
  ];

  const rowB = [
    <CardShell key="b1" title="Card spend" subtitle="Team cards">
      <div className="flex items-center gap-3">
        <div className="flex h-11 w-16 items-center justify-center rounded-lg bg-gradient-to-br from-slate-600 to-slate-800 text-[10px] text-slate-300">
          VISA
        </div>
        <div>
          <p className="font-mono text-sm text-white">•••• 4821</p>
          <p className="text-[10px] text-slate-500">$3,240 this month</p>
        </div>
      </div>
    </CardShell>,
    <CardShell key="b2" title="Invoices" subtitle="Outstanding">
      <p className="text-2xl font-semibold text-white">$14,900</p>
      <p className="mt-1 text-[10px] text-amber-400/90">4 due this week</p>
    </CardShell>,
    <CardShell key="b3" title="Runway" subtitle="At burn">
      <p className="text-2xl font-semibold text-white">18 mo</p>
      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/[0.08]">
        <div className="h-full w-[62%] rounded-full bg-emerald-500/80" />
      </div>
    </CardShell>,
    <CardShell key="b4" title="Revenue" subtitle="MRR snapshot">
      <IncomeExpenseSpark />
      <p className="mt-2 text-right text-xs font-medium text-emerald-400">$284k MRR</p>
    </CardShell>,
    <CardShell key="b5" title="Alerts" subtitle="Risk monitor">
      <div className="rounded-xl border border-amber-500/20 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-200/90">
        Unusual transfer flagged — review in queue
      </div>
    </CardShell>,
  ];

  return [rowA, rowB];
}
