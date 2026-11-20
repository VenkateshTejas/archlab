import { BaseEdge, getSmoothStepPath, type EdgeProps } from '@xyflow/react'

export interface FlowEdgeData {
  /** How many packets to put in flight — density reads as throughput. */
  packets: number
  /** Seconds for one packet to travel the edge. */
  duration: number
  /** ok = green, hot = amber, drop = red and the packet dies partway. */
  status: 'idle' | 'ok' | 'hot' | 'drop'
  label?: string
  [key: string]: unknown
}

/**
 * An edge that carries visible traffic.
 *
 * Packet density is throughput and packet colour is health, so the whole board
 * can be read at a glance without looking at a single number: thick green
 * streams are a system doing its job, a red stub that dies halfway down the
 * wire is load being shed.
 */
export function FlowEdge(props: EdgeProps) {
  const {
    id,
    sourceX,
    sourceY,
    targetX,
    targetY,
    sourcePosition,
    targetPosition,
    markerEnd,
    selected,
  } = props
  const data = (props.data ?? {}) as FlowEdgeData

  const [path] = getSmoothStepPath({
    sourceX,
    sourceY,
    targetX,
    targetY,
    sourcePosition,
    targetPosition,
    borderRadius: 12,
  })

  const status = data.status ?? 'idle'
  const count = status === 'idle' ? 0 : Math.max(1, Math.min(7, data.packets ?? 0))
  const dur = Math.max(0.5, data.duration ?? 2)

  return (
    <>
      <BaseEdge
        id={id}
        path={path}
        markerEnd={markerEnd}
        className={`fedge fedge--${status} ${selected ? 'fedge--selected' : ''}`}
      />
      {Array.from({ length: count }).map((_, i) =>
        status === 'drop' ? (
          // Load being shed: the packet gets part-way and evaporates.
          <circle key={i} r={3.4} className="pk pk--drop">
            <animateMotion
              dur={`${dur}s`}
              begin={`${(i * dur) / count}s`}
              repeatCount="indefinite"
              path={path}
              keyPoints="0;0.58"
              keyTimes="0;1"
              calcMode="linear"
            />
            <animate
              attributeName="opacity"
              values="0;1;1;0"
              keyTimes="0;0.12;0.7;1"
              dur={`${dur}s`}
              begin={`${(i * dur) / count}s`}
              repeatCount="indefinite"
            />
          </circle>
        ) : (
          <circle key={i} r={status === 'hot' ? 3.6 : 3} className={`pk pk--${status}`}>
            <animateMotion
              dur={`${dur}s`}
              begin={`${(i * dur) / count}s`}
              repeatCount="indefinite"
              path={path}
            />
          </circle>
        ),
      )}
    </>
  )
}
