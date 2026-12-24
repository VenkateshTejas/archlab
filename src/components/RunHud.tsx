import { fmtRps } from '../sim/format'
import type { PhaseResult } from '../sim/types'
import { PHASE_MS } from '../sim/useSimRun'

interface Props {
  phases: PhaseResult[]
  phaseIdx: number
  playing: boolean
  p99BudgetMs: number
  /** Display name of the component that gave out first, if one did. */
  bottleneck?: string
  /** Jump to one act and stay on it. */
  onShowPhase: (i: number) => void
}

/** The live readout over the board while — and after — a run plays. */
export function RunHud({ phases, phaseIdx, playing, p99BudgetMs, bottleneck, onShowPhase }: Props) {
  const { phase, offeredRps, servedRps, droppedRps, p99Ms } = phases[phaseIdx]
  return (
    <div className={`hud hud--${phase.id}`}>
      <div className="hud__top">
        <span className="hud__act">
          Act {phaseIdx + 1}/{phases.length}
        </span>
        <span className="hud__name">{phase.name}</span>
        {phase.load !== 1 && <span className="hud__load">{formatLoad(phase.load)}</span>}
      </div>
      <div className="hud__caption">{phase.caption}</div>
      <div className="hud__stats">
        <HudStat label="offered" value={fmtRps(offeredRps)} />
        <HudStat label="served" value={fmtRps(servedRps)} bad={servedRps < offeredRps * 0.95} />
        <HudStat label="dropped" value={fmtRps(droppedRps)} bad={droppedRps > 0} />
        <HudStat label="p99" value={`${p99Ms}ms`} bad={p99Ms > p99BudgetMs} />
      </div>
      {bottleneck && <div className="hud__bottleneck">bottleneck: {bottleneck}</div>}
      {playing && (
        <div className="hud__progress">
          <div
            className="hud__progress-fill"
            key={phaseIdx}
            style={{ animationDuration: `${PHASE_MS}ms` }}
          />
        </div>
      )}
      <div className="hud__scrub">
        {phases.map((p, i) => (
          <button
            key={p.phase.id}
            className={`hud__dot ${i === phaseIdx ? 'hud__dot--on' : ''}`}
            onClick={() => onShowPhase(i)}
            title={p.phase.name}
          >
            {p.phase.name}
          </button>
        ))}
      </div>
    </div>
  )
}

/** `bad` colours the figure red or green; leave it off for a neutral one. */
function HudStat({ label, value, bad }: { label: string; value: string; bad?: boolean }) {
  const tone = bad === undefined ? '' : bad ? 'hud__stat--bad' : 'hud__stat--good'
  return (
    <div className={`hud__stat ${tone}`}>
      <span className="hud__stat-v">{value}</span>
      <span className="hud__stat-k">{label}</span>
    </div>
  )
}

function formatLoad(load: number): string {
  return load < 1 ? `${Math.round(load * 100)}% load` : `${load}× load`
}
