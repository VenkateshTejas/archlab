import { useEffect, useMemo, useRef, useState } from 'react'
import type { Pattern } from '../types'
import { patterns } from '../data/patterns'
import { domains } from '../data'

// Short label + accent per domain (accent matches the landing cards) so the
// same pattern shows visibly spanning several colored domains.
const DOMAIN_META: Record<string, { short: string; col: string; accent: string }> = {
  ticketing: { short: 'Ticketing', col: 'Ticketing', accent: '#e0a52a' },
  social: { short: 'Social', col: 'Social', accent: '#22c3d6' },
  ecommerce: { short: 'E-commerce', col: 'E-comm', accent: '#3fb950' },
  betting: { short: 'Betting', col: 'Betting', accent: '#b07cff' },
}

const AI_ACCENT = '#7cc4ff'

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

  const timeless = useMemo(() => patterns.filter((p) => !p.aiNative), [])
  const native = useMemo(() => patterns.filter((p) => p.aiNative), [])
  // Deck order: the classics first, then what AI adds — same order as the page.
  const deck = useMemo(() => [...timeless, ...native], [timeless, native])
  const [selected, setSelected] = useState(0)

  // Only show domains that actually carry a pattern instance as matrix columns,
  // so a simple standalone domain (e.g. the URL shortener) doesn't add an empty column.
  const matrixDomains = domains.filter((d) =>
    patterns.some((p) => p.instances.some((i) => i.domainId === d.id)),
  )

  const current = deck[selected]

  // On a phone the card sits *above* the pattern list, so a tap further down
  // would update something off-screen. Bring it into view, the same way
  // selecting a node scrolls the inspector into view on the canvas.
  const firstPaint = useRef(true)
  useEffect(() => {
    if (firstPaint.current) {
      firstPaint.current = false
      return
    }
    if (!window.matchMedia('(max-width: 760px)').matches) return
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
          <span className="patterns__hl">AI adds {native.length}.</span>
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
        <Drill onDone={() => setMode('map')} />
      ) : (
        <>
          {/* Coverage matrix — the meta-lesson made visual, and the page's nav. */}
          <div className="pmatrix">
            <div className="pmatrix__row pmatrix__row--head">
              <div className="pmatrix__pcell">Pattern</div>
              {matrixDomains.map((d) => (
                <div
                  key={d.id}
                  className="pmatrix__dhead"
                  style={{ color: DOMAIN_META[d.id]?.accent }}
                >
                  {DOMAIN_META[d.id]?.col ?? d.name}
                </div>
              ))}
              <div className="pmatrix__dhead" style={{ color: AI_ACCENT }}>
                AI
              </div>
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
                          title={`${p.name} → ${DOMAIN_META[d.id]?.short}: ${inst.where}`}
                        >
                          <span
                            className="pmatrix__dot"
                            style={{ background: DOMAIN_META[d.id]?.accent }}
                          />
                          {/* Shown only on phones, where the column headers are gone. */}
                          <span className="pmatrix__clabel">{DOMAIN_META[d.id]?.short}</span>
                        </button>
                      )
                    })}
                    <button
                      type="button"
                      className="pmatrix__cell pmatrix__cell--ai"
                      title={`${p.name} in AI systems`}
                      onClick={() => setSelected(i)}
                    >
                      {p.ai ? <span className="pmatrix__ai">✦</span> : null}
                      {p.ai ? <span className="pmatrix__clabel">AI</span> : null}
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
                    style={{ color: DOMAIN_META[inst.domainId]?.accent }}
                  >
                    {DOMAIN_META[inst.domainId]?.short ?? inst.domainId}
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
                    <span className="instance__domain" style={{ color: AI_ACCENT }}>
                      {inst.system}
                    </span>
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

// ── Name that pattern ──────────────────────────────────────────────────────
// Recognition, not recall: you're shown one real place a pattern shows up and
// asked which pattern it is. Every clue is authored data — nothing generated.

interface Clue {
  patternId: string
  label: string
  text: string
  ai: boolean
}

const NAME_STOPWORDS = new Set([
  'the',
  'a',
  'at',
  'of',
  'in',
  'to',
  'and',
  'via',
  'on',
  'then',
  'with',
  'it',
  'safe',
  'read',
  'miss',
  'source',
  'single',
  'meter',
  // Prepositions that appear in a pattern name but give nothing away — blanking
  // them only mangles the sentence ("kept in sync ████ the main catalog").
  'from',
  'into',
  'that',
  'when',
])

/** Distinctive words in a pattern's name — the ones that would give it away. */
function tellWords(name: string): string[] {
  return name
    .toLowerCase()
    .replace(/[^a-z ]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 3 && !NAME_STOPWORDS.has(w))
}

/**
 * Half the authored clues contain their own pattern's name, which would make
 * this a word-search instead of a quiz. Split the text around those words so
 * they can be hidden while you're guessing and filled back in once you've
 * answered — the reveal is where the phrasing actually sticks.
 */
function splitOnTells(text: string, tells: string[]): { t: string; tell: boolean }[] {
  if (!tells.length) return [{ t: text, tell: false }]
  // Match on the stem so plurals and -ing forms go too ("retries", "retrying").
  // tellWords() strips everything but a-z, so these are safe to inline.
  const stems = tells.map((w) => w.slice(0, Math.max(4, w.length - 2)))
  const re = new RegExp(`\\b(?:${stems.join('|')})\\w*`, 'gi')
  const out: { t: string; tell: boolean }[] = []
  let last = 0
  for (const m of text.matchAll(re)) {
    if (m.index > last) out.push({ t: text.slice(last, m.index), tell: false })
    out.push({ t: m[0], tell: true })
    last = m.index + m[0].length
  }
  if (last < text.length) out.push({ t: text.slice(last), tell: false })
  return out
}

/**
 * The clue, with the give-away words blanked while you're guessing and filled
 * in — highlighted — once you've answered. Blanks are a fixed width so the
 * length of the hidden word isn't itself a hint.
 */
function ClueText({
  text,
  tells,
  revealed,
}: {
  text: string
  tells: string[]
  revealed: boolean
}) {
  return (
    <>
      {splitOnTells(text, tells).map((seg, i) =>
        !seg.tell ? (
          <span key={i}>{seg.t}</span>
        ) : revealed ? (
          <mark key={i} className="drill__reveal">
            {seg.t}
          </mark>
        ) : (
          <span key={i} className="drill__blank" title="hidden until you answer">
            ████
          </span>
        ),
      )}
    </>
  )
}

function buildClues(): Clue[] {
  const out: Clue[] = []
  for (const p of patterns) {
    for (const i of p.instances)
      out.push({ patternId: p.id, label: i.where, text: i.how, ai: false })
    for (const i of p.ai?.instances ?? [])
      out.push({ patternId: p.id, label: i.system, text: i.how, ai: true })
  }
  return out
}

function pickQuestion(clues: Clue[], avoid?: string) {
  const pool = clues.filter((c) => c.label !== avoid)
  const clue = pool[Math.floor(Math.random() * pool.length)]
  const distractors = patterns
    .filter((p) => p.id !== clue.patternId)
    .sort(() => Math.random() - 0.5)
    .slice(0, 3)
  const options = [...distractors.map((p) => p.id), clue.patternId].sort(() => Math.random() - 0.5)
  return { clue, options }
}

function Drill({ onDone }: { onDone: () => void }) {
  const clues = useMemo(buildClues, [])
  const [q, setQ] = useState(() => pickQuestion(clues))
  const [picked, setPicked] = useState<string | null>(null)
  const [score, setScore] = useState({ right: 0, asked: 0 })
  const [streak, setStreak] = useState(0)

  const answer = patterns.find((p) => p.id === q.clue.patternId)!
  const tells = tellWords(answer.name)
  const correct = picked === answer.id

  function choose(id: string) {
    if (picked) return
    setPicked(id)
    const ok = id === answer.id
    setScore((s) => ({ right: s.right + (ok ? 1 : 0), asked: s.asked + 1 }))
    setStreak((s) => (ok ? s + 1 : 0))
  }

  return (
    <div className="drill">
      <div className="drill__bar">
        <span className="drill__score">
          {score.right} / {score.asked}
        </span>
        {streak > 1 && <span className="drill__streak">🔥 {streak} in a row</span>}
        <button className="drill__exit" onClick={onDone}>
          Back to the map
        </button>
      </div>

      <div className="drill__clue">
        <div className={`drill__where ${q.clue.ai ? 'drill__where--ai' : ''}`}>
          {q.clue.ai ? 'In an AI system' : 'In a classic system'} ·{' '}
          <ClueText text={q.clue.label} tells={tells} revealed={!!picked} />
        </div>
        <p className="drill__text">
          <ClueText text={q.clue.text} tells={tells} revealed={!!picked} />
        </p>
        <div className="drill__ask">
          {picked ? 'Filled in — that\'s the giveaway you were missing.' : 'Which pattern is this?'}
        </div>
      </div>

      <div className="drill__options">
        {q.options.map((id) => {
          const p = patterns.find((x) => x.id === id)!
          const state = !picked
            ? ''
            : id === answer.id
              ? 'drill__opt--right'
              : id === picked
                ? 'drill__opt--wrong'
                : 'drill__opt--muted'
          return (
            <button key={id} className={`drill__opt ${state}`} onClick={() => choose(id)}>
              {p.name}
            </button>
          )
        })}
      </div>

      {picked && (
        <div className={`drill__result ${correct ? 'drill__result--right' : ''}`}>
          <div className="drill__verdict">{correct ? 'Right.' : `It's ${answer.name}.`}</div>
          <p className="drill__essence">{answer.essence}</p>
          <button
            className="drill__next"
            onClick={() => {
              setQ(pickQuestion(clues, q.clue.label))
              setPicked(null)
            }}
          >
            Next clue →
          </button>
        </div>
      )}
    </div>
  )
}
