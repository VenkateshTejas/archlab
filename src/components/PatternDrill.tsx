import { useState } from 'react'
import { patterns } from '../data/patterns'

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

/** Every authored instance of every pattern, classic and AI, as a question. */
const CLUES: Clue[] = patterns.flatMap((p) => [
  ...p.instances.map((i) => ({ patternId: p.id, label: i.where, text: i.how, ai: false })),
  ...(p.ai?.instances ?? []).map((i) => ({
    patternId: p.id,
    label: i.system,
    text: i.how,
    ai: true,
  })),
])

/** One clue and four shuffled answers. `avoid` keeps the last clue from repeating. */
function pickQuestion(avoid?: string) {
  const pool = CLUES.filter((c) => c.label !== avoid)
  const clue = pool[Math.floor(Math.random() * pool.length)]
  const distractors = patterns
    .filter((p) => p.id !== clue.patternId)
    .sort(() => Math.random() - 0.5)
    .slice(0, 3)
  const options = [...distractors.map((p) => p.id), clue.patternId].sort(() => Math.random() - 0.5)
  return { clue, options }
}

/**
 * Name that pattern. Recognition, not recall: you're shown one real place a
 * pattern shows up and asked which pattern it is. Every clue is authored data —
 * nothing generated.
 */
export function PatternDrill({ onDone }: { onDone: () => void }) {
  const [q, setQ] = useState(() => pickQuestion())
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
          {picked ? "Filled in — that's the giveaway you were missing." : 'Which pattern is this?'}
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
              setQ(pickQuestion(q.clue.label))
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
