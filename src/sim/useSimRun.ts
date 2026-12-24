import { useCallback, useEffect, useRef, useState } from 'react'
import { simulate, worstPhaseIndex } from './engine'
import type { Challenge, SimGraph, SimReport } from './types'

/** How long each act of the run plays for. */
export const PHASE_MS = 3600

/** Solves a design, then plays the result back one act at a time. */
export function useSimRun() {
  const [report, setReport] = useState<SimReport | null>(null)
  const [phaseIdx, setPhaseIdx] = useState(0)
  const [playing, setPlaying] = useState(false)
  const timer = useRef<number>()

  const halt = useCallback(() => {
    window.clearInterval(timer.current)
    setPlaying(false)
  }, [])
  useEffect(() => () => window.clearInterval(timer.current), [])

  const play = useCallback(
    (graph: SimGraph, challenge: Challenge) => {
      const result = simulate(graph, challenge)
      window.clearInterval(timer.current)
      setReport(result)
      setPhaseIdx(0)
      setPlaying(true)
      let act = 0
      timer.current = window.setInterval(() => {
        act += 1
        if (act < result.phases.length) {
          setPhaseIdx(act)
          return
        }
        halt()
        // Rest on the act that hurt most, so the board shows the state the
        // verdict is actually talking about. Leaving a calm green frame up
        // next to a report about an outage reads as a bug.
        setPhaseIdx(worstPhaseIndex(result.phases))
      }, PHASE_MS)
    },
    [halt],
  )

  /** Editing the board invalidates the run — the numbers on screen would lie. */
  const invalidate = useCallback(() => {
    halt()
    setReport(null)
  }, [halt])

  /** Jump to one act and stay on it. */
  const showPhase = useCallback(
    (i: number) => {
      halt()
      setPhaseIdx(i)
    },
    [halt],
  )

  return { report, phase: report?.phases[phaseIdx] ?? null, phaseIdx, playing, play, invalidate, showPhase }
}
