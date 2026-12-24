import { BaseEdge, getSmoothStepPath, type Edge, type EdgeProps } from '@xyflow/react'

export type FlowEdgeData = {
  /** ok = green, hot = amber, drop = red and the packet dies partway. */
  status: 'idle' | 'ok' | 'hot' | 'drop'
  /** How many packets to put in flight — density reads as throughput. */
  packets: number
  /** Seconds for one packet to travel the edge. */
  duration: number
}

export type SimFlowEdge = Edge<FlowEdgeData, 'flow'>

/**
 * An edge that carries visible traffic.
 *
 * Packet density is throughput and packet colour is health, so the whole board
 * can be read at a glance without looking at a single number: thick green
 * streams are a system doing its job, a red stub that dies halfway down the
 * wire is load being shed.
 */
export function FlowEdge({
  id,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  markerEnd,
  selected,
  data = { status: 'idle', packets: 0, duration: 0 },
}: EdgeProps<SimFlowEdge>) {
  const [path] = getSmoothStepPath({
    sourceX,
    sourceY,
    targetX,
    targetY,
    sourcePosition,
    targetPosition,
    borderRadius: 12,
  })
  const { status, packets, duration } = data

  return (
    <>
      <BaseEdge
        id={id}
        path={path}
        markerEnd={markerEnd}
        className={`fedge fedge--${status} ${selected ? 'fedge--selected' : ''}`}
      />
      {Array.from({ length: packets }, (_, i) => {
        // Evenly spaced in time, so the stream looks steady rather than bunched.
        // Negative, so every packet is already under way: one still waiting for
        // its turn would sit in the corner of the board, not on the wire.
        const timing = {
          dur: `${duration}s`,
          begin: `${-(i * duration) / packets}s`,
          repeatCount: 'indefinite',
        }
        return status === 'drop' ? (
          // Load being shed: the packet gets part-way and evaporates.
          <circle key={i} r={3.4} className="pk pk--drop">
            <animateMotion
              {...timing}
              path={path}
              keyPoints="0;0.58"
              keyTimes="0;1"
              calcMode="linear"
            />
            <animate
              {...timing}
              attributeName="opacity"
              values="0;1;1;0"
              keyTimes="0;0.12;0.7;1"
            />
          </circle>
        ) : (
          <circle key={i} r={status === 'hot' ? 3.6 : 3} className={`pk pk--${status}`}>
            <animateMotion {...timing} path={path} />
          </circle>
        )
      })}
    </>
  )
}
