import { useState } from 'react'
import type { Challenge, Finding, SimReport as Report } from '../sim/types'
import { kitByKind } from '../sim/kit'

interface Props {
  challenge: Challenge
  report: Report
  /** Highlight the component a finding is about. */
  onFocusNode: (nodeId: string | null) => void
  onLoadReference: () => void
  onRerun: () => void
}

const VERDICT_COPY = {
  ships: { label: 'Ships it', tone: 'good' },
  'holds-but': { label: 'Holds, with caveats', tone: 'warn' },
  breaks: { label: 'This breaks', tone: 'bad' },
} as const

/**
 * The payoff screen. Three groups, in the order a reviewer would read them:
 * what is actually broken, what you got right (and why it was right), and the
 * trade-offs you signed up for without necessarily noticing.
 */
export function SimReport({ challenge, report, onFocusNode, onLoadReference, onRerun }: Props) {
  const [showRef, setShowRef] = useState(false)
  const v = VERDICT_COPY[report.verdict]

  const breaks = report.findings
    .filter((f) => f.kind === 'breaks')
    .sort((a, b) => rank(a) - rank(b))
  const holds = report.findings.filter((f) => f.kind === 'holds')
  const tradeoffs = report.findings.filter((f) => f.kind === 'tradeoff')

  const { stats } = report
  const overBudget = stats.p99Ms > stats.p99BudgetMs

  return (
    <aside className="sim-panel sim-panel--report">
      <div className={`verdict verdict--${v.tone}`}>
        <div className="verdict__row">
          <span className="verdict__label">{v.label}</span>
          <span className="verdict__score">
            {report.score}
            <small>/100</small>
          </span>
        </div>
        <p className="verdict__headline">{report.headline}</p>
        <div className="verdict__track">
          <div
            className={`verdict__fill verdict__fill--${v.tone}`}
            style={{ width: `${report.score}%` }}
          />
        </div>
      </div>

      <div className="sim-stats">
        <Stat
          v={`${stats.p99Ms}ms`}
          k="p99 latency"
          sub={`budget ${stats.p99BudgetMs}ms`}
          bad={overBudget}
        />
        <Stat v={`${stats.dropPct}%`} k="requests dropped" sub="at worst" bad={stats.dropPct > 5} />
        <Stat
          v={fmt(stats.peakServedRps)}
          k="peak served"
          sub={`of ${fmt(stats.peakOfferedRps)} offered`}
        />
        <Stat v={`$${fmt(stats.costPerMonth)}`} k="per month" sub="order of magnitude" />
      </div>

      {breaks.length > 0 && (
        <Section title="What breaks" tone="bad" count={breaks.length}>
          {breaks.map((f, i) => (
            <FindingCard key={i} f={f} onFocusNode={onFocusNode} />
          ))}
        </Section>
      )}

      {holds.length > 0 && (
        <Section title="What holds up" tone="good" count={holds.length}>
          {holds.map((f, i) => (
            <FindingCard key={i} f={f} onFocusNode={onFocusNode} />
          ))}
        </Section>
      )}

      {tradeoffs.length > 0 && (
        <Section title="Trade-offs you have taken on" tone="warn" count={tradeoffs.length}>
          {tradeoffs.map((f, i) => (
            <FindingCard key={i} f={f} onFocusNode={onFocusNode} />
          ))}
        </Section>
      )}

      <div className="sim-lesson">
        <div className="sim-lesson__k">The transferable lesson</div>
        <h3 className="sim-lesson__t">{challenge.lesson.title}</h3>
        <p className="sim-lesson__b">{challenge.lesson.body}</p>
      </div>

      <div className="sim-ref">
        <button className="sim-btn sim-btn--quiet" onClick={() => setShowRef((s) => !s)}>
          {showRef ? 'Hide the reference design' : 'Show how it is usually done'}
        </button>
        {showRef && (
          <div className="sim-ref__body">
            <p className="sim-ref__note">{challenge.reference.note}</p>
            <div className="sim-ref__parts">
              {challenge.reference.nodes.map((n) => {
                const item = kitByKind[n.kind]
                const variant = n.variant
                  ? item.variants.find((x) => x.id === n.variant)?.name
                  : undefined
                return (
                  <span key={n.kind} className="sim-ref__part">
                    <span className={`legend__dot legend__dot--${item.category}`} />
                    {item.name}
                    {variant && <em>{variant}</em>}
                    {n.instances && n.instances > 1 && <b>×{n.instances}</b>}
                  </span>
                )
              })}
            </div>
            <button className="sim-btn" onClick={onLoadReference}>
              Load it onto the board
            </button>
          </div>
        )}
      </div>

      <button className="sim-btn sim-btn--run" onClick={onRerun}>
        ▶ Run again
      </button>
      <p className="sim-disclaimer">
        A teaching model, not a benchmark. Capacities, latencies and costs are order-of-magnitude
        figures chosen so the relationships are honest — a cache really does remove most of the read
        load, and a queue really does turn a spike into a delay.
      </p>
    </aside>
  )
}

function rank(f: Finding): number {
  return f.severity === 'critical' ? 0 : f.severity === 'major' ? 1 : 2
}

function Section({
  title,
  tone,
  count,
  children,
}: {
  title: string
  tone: string
  count: number
  children: React.ReactNode
}) {
  const [open, setOpen] = useState(tone !== 'warn')
  return (
    <div className={`sim-sec sim-sec--${tone}`}>
      <button className="sim-sec__head" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        <span className="sim-sec__dot" />
        <span className="sim-sec__title">{title}</span>
        <span className="sim-sec__count">{count}</span>
        <span className={`sim-sec__chev ${open ? 'sim-sec__chev--open' : ''}`}>›</span>
      </button>
      {open && <div className="sim-sec__body">{children}</div>}
    </div>
  )
}

function FindingCard({
  f,
  onFocusNode,
}: {
  f: Finding
  onFocusNode: (id: string | null) => void
}) {
  const linked = Boolean(f.nodeId)
  return (
    <div
      className={`finding finding--${f.kind} ${f.severity ? `finding--${f.severity}` : ''} ${
        linked ? 'finding--linked' : ''
      }`}
      onMouseEnter={() => linked && onFocusNode(f.nodeId!)}
      onMouseLeave={() => linked && onFocusNode(null)}
    >
      <div className="finding__title">
        {f.severity === 'critical' && <span className="finding__sev">critical</span>}
        {f.title}
      </div>
      <p className="finding__body">{f.body}</p>
    </div>
  )
}

function Stat({ v, k, sub, bad }: { v: string; k: string; sub?: string; bad?: boolean }) {
  return (
    <div className={`sim-stat ${bad ? 'sim-stat--bad' : ''}`}>
      <span className="sim-stat__v">{v}</span>
      <span className="sim-stat__k">{k}</span>
      {sub && <span className="sim-stat__s">{sub}</span>}
    </div>
  )
}

function fmt(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`
  if (n >= 1_000) return `${Math.round(n / 1000)}k`
  return `${Math.round(n)}`
}
