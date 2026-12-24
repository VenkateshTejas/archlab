import { useEffect, useMemo, useRef, useState } from 'react'
import { domainById, domains } from '../data'
import { patterns } from '../data/patterns'
import type { Pattern } from '../types'
import { isPhone } from '../viewport'
import { PatternDrill } from './PatternDrill'

const timeless = patterns.filter((p) => !p.aiNative)
const aiNative = patterns.filter((p) => p.aiNative)
// Deck order: the classics first, then what AI adds — same order as the page.
const deck = [...timeless, ...aiNative]

// Only show domains that actually carry a pattern instance as matrix columns,
// so a simple standalone domain (e.g. the URL shortener) doesn't add an empty column.
const matrixDomains = domains.filter((d) =>
  patterns.some((p) => p.instances.some((i) => i.domainId === d.id)),
)

type TabId = 'problem' | 'mechanism' | 'where' | 'ai'

/**
 * The Patterns view has one job: land the idea that a handful of moves run every
 * system, including AI. It used to state that in prose and then print all eleven
 * patterns in full — ~15,000 characters at once, which buries the point it's
 * making. Now the matrix *is* the interface: pick a row, read one pattern, step
 * through the deck. And a drill mode, because the real skill isn't reading a
 * pattern — it's recognising one wearing a costume you haven't seen before.
 */
export function PatternsView({ onJump }: { onJump: (domainId: string, nodeId: string) => void }) {
  const [mode, setMode] = useState<'map' | 'drill'>('map')
  const [selected, setSelected] = useState(0)
  const current = deck[selected]

  // On a phone the card sits *above* the pattern list, so a tap further down
  // would update something off-screen. Bring it into view, the same way
  // selecting a node scrolls the inspector into view on the canvas.
  const shown = useRef(selected)
  useEffect(() => {
    if (shown.current === selected) return
    shown.current = selected
    if (!isPhone()) return
    // The card is keyed on the pattern, so selecting one replaces the node and
    // changes its height; scroll on the next frame, once that has settled.
    requestAnimationFrame(() => {
      document.querySelector('.pattern')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    })
  }, [selected])

  return (
    <div className="patterns">
      <div className="patterns__intro">
        <h1>
          {timeless.length} moves run every system.{' '}
          <span className="patterns__hl">AI adds {aiNative.length}.</span>
        </h1>
        <p>
          You don't memorise 50 systems — you learn a few patterns and spot them in different
          costumes. Pick a row to read one. Tap a dot to see it running in a real design.
        </p>
        <div className="pv-modes" role="tablist">
          <button
            role="tab"
            aria-selected={mode === 'map'}
            className={`pv-mode ${mode === 'map' ? 'pv-mode--on' : ''}`}
            onClick={() => setMode('map')}
          >
            Explore
          </button>
          <button
            role="tab"
            aria-selected={mode === 'drill'}
            className={`pv-mode ${mode === 'drill' ? 'pv-mode--on' : ''}`}
            onClick={() => setMode('drill')}
          >
            Name that pattern
          </button>
        </div>
      </div>

      {mode === 'drill' ? (
        <PatternDrill onDone={() => setMode('map')} />
      ) : (
        <>
          {/* Coverage matrix — the meta-lesson made visual, and the page's nav. */}
          <div className="pmatrix">
            <div className="pmatrix__row pmatrix__row--head">
              <div className="pmatrix__pcell">Pattern</div>
              {matrixDomains.map((d) => (
                <div key={d.id} className="pmatrix__dhead" style={{ color: d.accent }}>
                  {d.columnName ?? d.shortName}
                </div>
              ))}
              <div className="pmatrix__dhead pmatrix__dhead--ai">AI</div>
            </div>
            {deck.map((p, i) => {
              const byDomain = new Map(p.instances.map((inst) => [inst.domainId, inst]))
              return (
                <div key={p.id} className="pmatrix__group">
                  {/* The AI-native rows are empty across the classic columns on
                      purpose — that emptiness *is* the point, so label it rather
                      than let it read as missing data. */}
                  {i === timeless.length && (
                    <div className="pmatrix__band">What AI adds — no classic analog</div>
                  )}
                  <div className={`pmatrix__row ${i === selected ? 'pmatrix__row--on' : ''}`}>
                    <div className="pmatrix__pcell">
                      <button
                        className="pmatrix__pick"
                        onClick={() => setSelected(i)}
                        aria-pressed={i === selected}
                      >
                        {p.name}
                      </button>
                    </div>
                    {matrixDomains.map((d) => {
                      const inst = byDomain.get(d.id)
                      if (!inst)
                        return <div key={d.id} className="pmatrix__cell pmatrix__cell--empty" />
                      return (
                        <button
                          key={d.id}
                          className="pmatrix__cell"
                          onClick={() => onJump(inst.domainId, inst.nodeId)}
                          title={`${p.name} → ${d.shortName}: ${inst.where}`}
                        >
                          <span className="pmatrix__dot" style={{ background: d.accent }} />
                          {/* Shown only on phones, where the column headers are gone. */}
                          <span className="pmatrix__clabel">{d.shortName}</span>
                        </button>
                      )
                    })}
                    <button
                      type="button"
                      className="pmatrix__cell pmatrix__cell--ai"
                      title={`${p.name} in AI systems`}
                      onClick={() => setSelected(i)}
                    >
                      {p.ai && (
                        <>
                          <span className="pmatrix__ai">✦</span>
                          <span className="pmatrix__clabel">AI</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              )
            })}
          </div>

          {/* One pattern at a time, stepped through like a deck. */}
          <div className="pv-deck">
            <button
              className="pv-step"
              onClick={() => setSelected((s) => (s - 1 + deck.length) % deck.length)}
              aria-label="Previous pattern"
            >
              ‹
            </button>
            <span className="pv-deck__count">
              {selected + 1} / {deck.length}
            </span>
            <button
              className="pv-step"
              onClick={() => setSelected((s) => (s + 1) % deck.length)}
              aria-label="Next pattern"
            >
              ›
            </button>
          </div>

          <PatternCard key={current.id} p={current} onJump={onJump} />
        </>
      )}
    </div>
  )
}

/** One pattern, its four angles behind tabs rather than stacked as an essay. */
function PatternCard({
  p,
  onJump,
}: {
  p: Pattern
  onJump: (domainId: string, nodeId: string) => void
}) {
  const tabs = useMemo(() => {
    const t: { id: TabId; label: string }[] = [
      { id: 'problem', label: 'Problem' },
      { id: 'mechanism', label: 'How it works' },
    ]
    if (p.instances.length) t.push({ id: 'where', label: `Where (${p.instances.length})` })
    if (p.ai) t.push({ id: 'ai', label: p.aiNative ? 'In practice' : 'In AI' })
    return t
  }, [p])

  const [tab, setTab] = useState<TabId>('problem')
  const active = tabs.some((t) => t.id === tab) ? tab : 'problem'

  return (
    <section className={`pattern ${p.aiNative ? 'pattern--ai' : ''}`}>
      <div className="pattern__head">
        <h2 className="pattern__name">{p.name}</h2>
        {p.aiNative ? (
          <span className="pattern__count pattern__count--ai">AI-native</span>
        ) : (
          <span className="pattern__count">{p.instances.length} systems</span>
        )}
      </div>
      {p.aka && <div className="pattern__aka">{p.aka}</div>}
      <p className="pattern__essence">{p.essence}</p>

      <div className="pv-tabs" role="tablist">
        {tabs.map((t) => (
          <button
            key={t.id}
            role="tab"
            aria-selected={active === t.id}
            className={`pv-tab ${active === t.id ? 'pv-tab--on' : ''}`}
            onClick={() => setTab(t.id)}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="pv-panel" role="tabpanel">
        {active === 'problem' && <p className="pv-prose">{p.problem}</p>}
        {active === 'mechanism' && <p className="pv-prose">{p.mechanism}</p>}

        {active === 'where' && (
          <div className="instances">
            {p.instances.map((inst) => (
              <button
                key={`${inst.domainId}-${inst.nodeId}`}
                className="instance"
                onClick={() => onJump(inst.domainId, inst.nodeId)}
              >
                <div className="instance__head">
                  <span
                    className="instance__domain"
                    style={{ color: domainById[inst.domainId].accent }}
                  >
                    {domainById[inst.domainId].shortName}
                  </span>
                  <span className="instance__where">{inst.where}</span>
                  <span className="instance__go">→</span>
                </div>
                <div className="instance__how">{inst.how}</div>
              </button>
            ))}
          </div>
        )}

        {active === 'ai' && p.ai && (
          <>
            {p.ai.bridge && <p className="pattern__bridge">{p.ai.bridge}</p>}
            <div className="instances">
              {p.ai.instances.map((inst, i) => (
                <div key={i} className="instance instance--ai">
                  <div className="instance__head">
                    <span className="instance__domain">{inst.system}</span>
                  </div>
                  <div className="instance__how">{inst.how}</div>
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </section>
  )
}
