import { useEffect } from 'react'
import {
  ReactFlow,
  Background,
  Controls,
  type FitViewOptions,
} from '@xyflow/react'

import type { ArchNode, Choices, Domain, NodeCategory } from '../types'
import { useArchGraph } from '../useArchGraph'
import { useRefitOnResize } from '../useRefit'
import { isPhone } from '../viewport'
import { CategoryInfo } from './CategoryInfo'
import { ComponentNode } from './ComponentNode'
import { DomainBrief } from './DomainBrief'
import { InspectorPanel } from './InspectorPanel'
import { Legend } from './Legend'

const nodeTypes = { component: ComponentNode }
const defaultEdgeOptions = {
  type: 'smoothstep' as const,
  pathOptions: { borderRadius: 10 },
  labelBgPadding: [4, 3] as [number, number],
  labelBgBorderRadius: 5,
}

// Room to leave around the diagram. The bottom is deeper so nothing slides
// under the legend, which is pinned there — two rows of it on a phone, where
// the tall TB graphs are the ones that reach that far down. The sides stay
// slim: a wide LR graph is limited by width, so every pixel there is zoom.
const FIT_PADDING: Record<'LR' | 'TB', FitViewOptions['padding']> = {
  LR: { top: '24px', right: '24px', bottom: '72px', left: '24px' },
  TB: { top: '20px', right: '24px', bottom: '104px', left: '24px' },
}

interface Props {
  domain: Domain
  choices: Choices
  selectedNode: ArchNode | null
  selectedCategory: NodeCategory | null
  quizMode: boolean
  panelCollapsed: boolean
  onSelectNode: (id: string) => void
  onSelectCategory: (cat: NodeCategory) => void
  /** Drop whatever is selected and go back to the domain brief. */
  onClearSelection: () => void
  onSelectOption: (nodeId: string, optionId: string) => void
  onTogglePanel: () => void
}

/** A reference architecture on a canvas, with a side panel explaining it. */
export function ArchitectureView({
  domain,
  choices,
  selectedNode,
  selectedCategory,
  quizMode,
  panelCollapsed,
  onSelectNode,
  onSelectCategory,
  onClearSelection,
  onSelectOption,
  onTogglePanel,
}: Props) {
  const { nodes, edges } = useArchGraph({ domain, choices, selectedNode, selectedCategory })
  const padding = FIT_PADDING[domain.layout ?? 'LR']
  const selectedId = selectedNode?.id

  // On phones the details panel sits below the canvas — scroll to it on select.
  useEffect(() => {
    if (selectedId && isPhone()) {
      document.querySelector('.inspector')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }
  }, [selectedId])

  return (
    <div className="main">
      <div className="canvas">
        <ReactFlow
          key={domain.id}
          nodes={nodes}
          edges={edges}
          nodeTypes={nodeTypes}
          defaultEdgeOptions={defaultEdgeOptions}
          defaultMarkerColor="context-stroke" // arrowheads match their wire
          onNodeClick={(_, node) => onSelectNode(node.id)}
          onPaneClick={onClearSelection}
          nodesDraggable={false}
          fitView
          fitViewOptions={{ padding }}
          minZoom={0.15}
          maxZoom={1.5}
          proOptions={{ hideAttribution: true }}
        >
          <Background gap={20} />
          <Controls showInteractive={false} position="top-right" />
          <FitView padding={padding} />
        </ReactFlow>
        <Legend active={selectedCategory} onSelect={onSelectCategory} />
      </div>

      <button
        className="panel-toggle"
        onClick={onTogglePanel}
        title={panelCollapsed ? 'Show details panel' : 'Collapse details panel'}
        aria-label={panelCollapsed ? 'Show details panel' : 'Collapse details panel'}
      >
        {panelCollapsed ? '‹' : '›'}
      </button>

      {!panelCollapsed &&
        (selectedNode ? (
          <InspectorPanel
            node={selectedNode}
            activeOptionId={choices[selectedNode.id]}
            quizMode={quizMode}
            onSelectOption={onSelectOption}
            onClose={onClearSelection}
          />
        ) : selectedCategory ? (
          <CategoryInfo category={selectedCategory} domain={domain} onClose={onClearSelection} />
        ) : (
          <DomainBrief domain={domain} />
        ))}
    </div>
  )
}

/** Keeps the diagram framed as the window is resized or the panel folds away. */
function FitView({ padding }: { padding: FitViewOptions['padding'] }) {
  useRefitOnResize({ padding, duration: 200 })
  return null
}
