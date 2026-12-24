import type { CSSProperties } from 'react'
import { domains } from '../data'

const STEPS = [
  {
    title: 'Pick an architecture',
    body: 'A real, opinionated reference design — not a blank canvas.',
  },
  { title: 'Swap a decision', body: 'Click a component and change its tech or strategy.' },
  {
    title: 'See what breaks',
    body: 'Read the authored consequence and watch the downstream cascade.',
  },
]

interface Props {
  /** Enter the app; optionally jump straight into a specific domain. */
  onEnter: (domainId?: string) => void
  /** Open the cross-domain patterns view. */
  onPatterns: () => void
  /** Open the components-101 reference library. */
  onComponents: () => void
  /** Open the build-and-run simulator. */
  onSimulator: () => void
}

export function Landing({ onEnter, onPatterns, onComponents, onSimulator }: Props) {
  return (
    <div className="landing">
      <div className="landing__inner">
        <header className="landing__hero">
          <div className="landing__badge">Interactive · curated · fact-checked</div>
          <h1 className="landing__title">ArchLab</h1>
          <p className="landing__headline">
            Learn system design by taking real architectures <em>apart</em>.
          </p>
          <p className="landing__sub">
            Open a proven design, swap any piece, and watch what breaks — with the trade-offs
            interviewers actually ask about. Hand-written and fact-checked, not AI-guessed.
          </p>
          <div className="landing__cta">
            <button className="landing__btn landing__btn--components" onClick={onComponents}>
              Components
            </button>
            <button className="landing__btn landing__btn--arch" onClick={() => onEnter()}>
              Architectures
            </button>
            <button className="landing__btn landing__btn--patterns" onClick={onPatterns}>
              Patterns
            </button>
            <button className="landing__btn landing__btn--sim" onClick={onSimulator}>
              Simulator
            </button>
          </div>
        </header>

        <div className="landing__how">
          {STEPS.map((s, i) => (
            <div className="how-step" key={s.title}>
              <span className="how-step__n">{i + 1}</span>
              <div>
                <div className="how-step__t">{s.title}</div>
                <div className="how-step__d">{s.body}</div>
              </div>
            </div>
          ))}
        </div>

        <div className="landing__pick">Pick an architecture to start</div>
        <div className="landing__domains">
          {domains.map((d) => (
            <button
              key={d.id}
              className={`landing-card ${d.badge ? 'landing-card--spot' : ''}`}
              style={{ '--accent': d.accent } as CSSProperties}
              onClick={() => onEnter(d.id)}
            >
              {d.badge && (
                <div className="landing-card__badge">
                  <span className="landing-card__star">★</span> {d.badge}
                </div>
              )}
              <div className="landing-card__name">{d.name}</div>
              <div className="landing-card__tag">{d.tagline}</div>
              <div className="landing-card__go">Explore →</div>
            </button>
          ))}
        </div>

        <div className="landing__build">
          <div className="landing__build-k">Or build one yourself</div>
          <p className="landing__build-b">
            The <strong>Simulator</strong> is the other half: place components on a board, wire them
            together, pick each one&rsquo;s variant — then run traffic through it and watch where it
            gives out. Four acts: warm-up, normal load, a spike, and a failure.
          </p>
          <button className="landing__build-go" onClick={onSimulator}>
            Open the Simulator →
          </button>
        </div>

        <div className="landing__features">
          <span>◆ Quiz mode</span>
          <span>◆ Requirements &amp; estimation</span>
          <span>◆ Cross-domain + AI patterns</span>
        </div>
      </div>
    </div>
  )
}
