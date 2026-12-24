import type { CSSProperties } from 'react'
import { challenges } from '../sim/challenges'

const STEPS = [
  { title: 'Build', body: 'Drop components on a board and connect them.' },
  {
    title: 'Choose',
    body: 'Each component has variants, and the variant is usually the decision.',
  },
  { title: 'Run', body: 'Four acts: warm-up, normal load, a spike, and a failure.' },
  { title: 'Learn', body: 'A verdict with what breaks, what holds, and what it cost you.' },
]

/** The simulator's front door: what it is, and which problem to take on. */
export function ChallengePicker({ onPick }: { onPick: (challengeId: string) => void }) {
  return (
    <div className="simpick">
      <div className="simpick__inner">
        <div className="simpick__badge">Build it yourself</div>
        <h1 className="simpick__title">Simulator</h1>
        <p className="simpick__lead">
          The architectures show you a design that works. This is the other half: you place the
          components, wire them together, pick each one's variant — then run real traffic through
          it and watch exactly where it gives out.
        </p>
        <div className="simpick__steps">
          {STEPS.map((s, i) => (
            <div className="simpick__step" key={s.title}>
              <span className="simpick__n">{i + 1}</span>
              <div>
                <div className="simpick__st">{s.title}</div>
                <div className="simpick__sd">{s.body}</div>
              </div>
            </div>
          ))}
        </div>

        <div className="simpick__pick">Pick a challenge</div>
        <div className="simpick__cards">
          {challenges.map((c) => (
            <button
              key={c.id}
              className="simcard"
              style={{ '--accent': c.accent } as CSSProperties}
              onClick={() => onPick(c.id)}
            >
              <div className="simcard__name">{c.name}</div>
              <div className="simcard__tag">{c.tagline}</div>
              <div className="simcard__hard">{c.theHardPart}</div>
              <div className="simcard__go">Build it →</div>
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}
