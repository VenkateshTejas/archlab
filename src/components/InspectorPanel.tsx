import { useEffect, useState } from 'react'
import type { ArchNode, SwapOption } from '../types'

type TabId = 'break' | 'trade' | 'why'

/** The three angles on a decision, as tabs — one visible at a time. */
const CONSEQUENCE_TABS: { id: TabId; label: string; field: keyof SwapOption }[] = [
  { id: 'break', label: 'What breaks', field: 'whatBreaks' },
  { id: 'trade', label: 'Tradeoffs', field: 'tradeoffs' },
  { id: 'why', label: 'Why pick it', field: 'why' },
]

interface Props {
  node: ArchNode
  activeOptionId: string | undefined
  quizMode: boolean
  onSelectOption: (nodeId: string, optionId: string) => void
  onClose: () => void
}

// The decision deep-dive (interview steps 3–4). In quiz mode the consequence
// text is hidden until you commit a prediction — active recall.
export function InspectorPanel({
  node,
  activeOptionId,
  quizMode,
  onSelectOption,
  onClose,
}: Props) {
  const [revealed, setRevealed] = useState(false)
  const [tab, setTab] = useState<TabId>('break')

  // Reset the reveal whenever the node or the chosen option changes. A new
  // choice always opens on "what breaks" — that's the payoff of the swap.
  useEffect(() => {
    setRevealed(false)
    setTab('break')
  }, [node.id, activeOptionId])

  const decision = node.decision
  const activeOption = decision?.options.find((o) => o.id === activeOptionId)
  const showConsequence = !quizMode || revealed

  return (
    <aside className="inspector">
      <button className="inspector__close" onClick={onClose} aria-label="Close">
        ×
      </button>
      <div className="inspector__role">
        <div className="inspector__nodename">{node.label.replace(/\s*\(.*\)$/, '')}</div>
      </div>

      <div className="istep">
        <div className="istep__label">① What this component does</div>
        <p className="istep__body">{node.role}</p>
      </div>

      {!decision && (
        <p className="inspector__hint">
          You can't change this one — its job is described above. The parts you <em>can</em> change
          are the boxes marked <span className="tag">⇆ swap</span>.
        </p>
      )}

      {decision && (
        <>
          <div className="istep">
            <div className="istep__label">② Pick an approach</div>
            <h3 className="inspector__question">{decision.question}</h3>
          </div>

          <div className="inspector__options">
            {decision.options.map((opt) => {
              const isActive = opt.id === activeOptionId
              return (
                <button
                  key={opt.id}
                  className={`opt ${isActive ? 'opt--active' : ''}`}
                  onClick={() => onSelectOption(node.id, opt.id)}
                >
                  <div className="opt__head">
                    <span className="opt__label">{opt.label}</span>
                    {opt.isDefault && <span className="opt__badge">recommended</span>}
                  </div>
                  <div className="opt__summary">{opt.summary}</div>
                  {isActive && opt.vendors && opt.vendors.length > 0 && (
                    <div className="opt__vendors">
                      <span className="opt__vendors-label">In the real world</span>
                      {opt.vendors.map((v) => (
                        <span key={v} className="vendor-pill">
                          {v}
                        </span>
                      ))}
                    </div>
                  )}
                </button>
              )
            })}
          </div>

          <div className="istep istep--tight">
            <div className="istep__label">③ See what it costs you</div>
          </div>

          {activeOption && quizMode && !revealed && (
            <div className="quiz-gate">
              <p className="quiz-gate__prompt">
                <strong>Predict first.</strong> With <em>{activeOption.label}</em> selected — what
                breaks downstream, what's the tradeoff, and why would anyone choose it? Decide, then
                check yourself.
              </p>
              <button className="quiz-gate__btn" onClick={() => setRevealed(true)}>
                Reveal answer
              </button>
            </div>
          )}

          {activeOption && showConsequence && (
            <div className="consequence">
              {/* One answer at a time. The three angles are the same three the
                  data always carried — reading them as a wall buried the point. */}
              <div className="ctabs" role="tablist">
                {CONSEQUENCE_TABS.map((t) => (
                  <button
                    key={t.id}
                    role="tab"
                    aria-selected={tab === t.id}
                    className={`ctab ctab--${t.id} ${tab === t.id ? 'ctab--on' : ''}`}
                    onClick={() => setTab(t.id)}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
              <p className={`ctab__body ctab__body--${tab}`} role="tabpanel">
                {activeOption[CONSEQUENCE_TABS.find((t) => t.id === tab)!.field]}
              </p>
              {tab === 'break' && activeOption.affects.length > 0 && (
                <p
                  className={`consequence__cascade ${
                    activeOption.isDefault ? '' : 'consequence__cascade--impact'
                  }`}
                >
                  {activeOption.isDefault
                    ? `Lit up on the canvas: ${activeOption.affects.length} component${activeOption.affects.length > 1 ? 's' : ''} this touches.`
                    : `⚠ Breaking downstream: ${activeOption.affects.length} component${activeOption.affects.length > 1 ? 's' : ''}, pulsing red on the canvas.`}
                </p>
              )}
            </div>
          )}
        </>
      )}
    </aside>
  )
}
