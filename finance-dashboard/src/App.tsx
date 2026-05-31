import { ThreeDMarquee } from '@/components/ThreeDMarquee';
import { getFinanceMarqueeRows } from '@/components/finance/FinanceMarqueeContent';
import { useMemo } from 'react';

export default function App() {
  const rows = useMemo(() => getFinanceMarqueeRows(), []);

  return (
    <div className="min-h-screen bg-[#070b14] text-slate-100">
      <header className="border-b border-white/[0.06] bg-[#070b14]/80 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-4 md:px-6">
          <span className="text-sm font-semibold tracking-tight text-white">
            North<span className="text-cyan-400">ledger</span>
          </span>
          <nav className="hidden gap-6 text-sm text-slate-400 md:flex">
            <span className="cursor-default text-white">Overview</span>
            <span className="cursor-default hover:text-slate-200">Accounts</span>
            <span className="cursor-default hover:text-slate-200">Reports</span>
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 pb-16 pt-8 md:px-6 md:pt-10">
        {/* Hero: 3D marquee — does not replace core dashboard below */}
        <section className="mb-12 md:mb-16" aria-labelledby="marquee-heading">
          <div className="mb-6 max-w-2xl">
            <h1
              id="marquee-heading"
              className="text-2xl font-semibold tracking-tight text-white md:text-3xl"
            >
              Visual overview
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-slate-400 md:text-base">
              A live-style strip of financial UI—cash flow, trends, and alerts—mirroring
              the data you track below. Scrolls for context; your real controls stay in the
              dashboard.
            </p>
          </div>

          <div className="-mx-4 overflow-hidden px-0 md:mx-0 md:overflow-visible md:px-0">
            <ThreeDMarquee
              rows={rows}
              durationSec={[46, 54]}
              alternateDirection
              pauseOnHover
              parallaxTilt
              className="py-2 md:py-4"
            />
          </div>
        </section>

        {/* Core dashboard placeholder — unchanged pattern for your real widgets */}
        <section aria-label="Dashboard content" className="grid gap-6 md:grid-cols-2">
          <div className="rounded-2xl border border-white/[0.08] bg-white/[0.03] p-6 backdrop-blur-sm">
            <h2 className="text-sm font-medium text-slate-300">Total balance</h2>
            <p className="mt-2 text-3xl font-semibold text-white">$128,430.00</p>
            <p className="mt-1 text-xs text-slate-500">Core KPI region — wire your data here.</p>
          </div>
          <div className="rounded-2xl border border-white/[0.08] bg-white/[0.03] p-6 backdrop-blur-sm">
            <h2 className="text-sm font-medium text-slate-300">Recent activity</h2>
            <ul className="mt-4 space-y-3 text-sm text-slate-400">
              <li>Your transaction table / charts go here.</li>
              <li>The marquee above is decorative + brand; this block is functional.</li>
            </ul>
          </div>
        </section>
      </main>
    </div>
  );
}
