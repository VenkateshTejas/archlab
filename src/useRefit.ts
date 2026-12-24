import { useEffect, useRef } from 'react'
import { useReactFlow, useStore, type FitViewOptions } from '@xyflow/react'

/**
 * Keep the whole diagram in view when its canvas changes size: the window is
 * resized, or a side panel opens or folds away. React Flow measures the canvas
 * itself, so this follows that measurement rather than guessing which UI events
 * might have moved it. Must be called from inside `<ReactFlow>`.
 */
export function useRefitOnResize(options: FitViewOptions) {
  const size = useStore((s) => `${s.width}x${s.height}`)
  const { fitView } = useReactFlow()
  const lastSize = useRef(size)
  const latest = useRef(options)
  latest.current = options

  useEffect(() => {
    if (lastSize.current === size) return
    const firstMeasure = lastSize.current === '0x0'
    lastSize.current = size
    // The first measurement belongs to the canvas's own initial fit.
    if (!firstMeasure) fitView(latest.current)
  }, [size, fitView])
}
