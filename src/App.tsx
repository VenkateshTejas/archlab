import { useCallback, useEffect, useState } from 'react'

import { defaultOption, isSwapped } from './archNode'
import { ArchitectureView } from './components/ArchitectureView'
import { ComponentsView } from './components/ComponentsView'
import { Landing } from './components/Landing'
import { PatternsView } from './components/PatternsView'
import { SimulatorView } from './components/SimulatorView'
import { domainById, domains } from './data'
import type { Choices, Domain, NodeCategory } from './types'

type View = 'landing' | 'architecture' | 'components' | 'patterns' | 'simulator'

/** One browser-history entry: which screen is showing, and what is on it. */
interface Nav {
  view: View
  domainId: string
  /** The Components 101 page to open on, when another screen linked to one. */
  docId?: string
}

const HOME: Nav = { view: 'landing', domainId: domains[0].id }

/** History can hand back anything, including entries an older build wrote. */
const isNav = (state: unknown): state is Nav =>
  typeof state === 'object' && state !== null && 'view' in state

const NAV_TABS = [
  { view: 'components', label: 'Components', hint: 'Learn the building blocks' },
  { view: 'patterns', label: 'Patterns', hint: 'See the recurring patterns' },
  { view: 'simulator', label: 'Simulator', hint: 'Build a design and run traffic through it' },
] as const

/** Default selection for every decision node in a domain (the reference choice). */
function defaultChoices(domain: Domain): Choices {
  return Object.fromEntries(
    domain.nodes.flatMap((n) => (n.decision ? [[n.id, defaultOption(n.decision).id]] : [])),
  )
}

export function App() {
  const [nav, setNav] = useState<Nav>(HOME)
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null)
  const [selectedCategory, setSelectedCategory] = useState<NodeCategory | null>(null)
  const [quizMode, setQuizMode] = useState(false)
  const [panelCollapsed, setPanelCollapsed] = useState(false)
  const [choicesByDomain, setChoicesByDomain] = useState<Record<string, Choices>>(() =>
    Object.fromEntries(domains.map((d) => [d.id, defaultChoices(d)])),
  )

  const { view } = nav
  const domain = domainById[nav.domainId]
  const choices = choicesByDomain[domain.id]
  // Has the user swapped anything away from the reference design?
  const isModified = domain.nodes.some((n) => isSwapped(n, choices[n.id]))

  const clearSelection = useCallback(() => {
    setSelectedNodeId(null)
    setSelectedCategory(null)
  }, [])

  // ── Browser-history navigation: Back/Forward move between top-level views ──
  const show = useCallback(
    (next: Nav) => {
      setNav(next)
      clearSelection()
    },
    [clearSelection],
  )

  function go(to: View, params: Partial<Omit<Nav, 'view'>> = {}) {
    const next: Nav = { view: to, domainId: domain.id, ...params }
    window.history.pushState(next, '')
    show(next)
  }

  useEffect(() => {
    // Seed the first entry (the landing screen) so Back has somewhere to return to.
    window.history.replaceState(HOME, '')
    const onPop = (e: PopStateEvent) => show(isNav(e.state) ? e.state : HOME)
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [show])

  function selectNode(id: string) {
    setSelectedNodeId(id)
    setSelectedCategory(null)
    setPanelCollapsed(false) // reopen the pane when a component is clicked
  }

  function selectCategory(cat: NodeCategory) {
    setSelectedCategory((cur) => (cur === cat ? null : cat))
    setSelectedNodeId(null)
    setPanelCollapsed(false)
  }

  // Jump from a pattern instance to the exact node in its domain.
  function jumpToNode(domainId: string, nodeId: string) {
    go('architecture', { domainId })
    selectNode(nodeId)
  }

  function updateChoices(change: (current: Choices) => Choices) {
    setChoicesByDomain((prev) => ({ ...prev, [domain.id]: change(prev[domain.id]) }))
  }

  if (view === 'landing') {
    return (
      <Landing
        onEnter={(domainId) => go('architecture', domainId ? { domainId } : {})}
        onPatterns={() => go('patterns')}
        onComponents={() => go('components')}
        onSimulator={() => go('simulator')}
      />
    )
  }

  return (
    <div className="app">
      <header className="topbar">
        <button className="brand" onClick={() => go('landing')} title="Back to the intro">
          <span className="brand__name">ArchLab</span>
          <span className="brand__tag">swap a component, see what breaks</span>
        </button>
        <nav className="domains">
          {/* The architecture picker and swap controls only belong to the canvas. */}
          {view === 'architecture' && (
            <label className="domain-select">
              <span className="domain-select__caption">Architecture</span>
              <select
                className="domain-select__input"
                value={domain.id}
                onChange={(e) => go('architecture', { domainId: e.target.value })}
              >
                {domains.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          {/* The other places to go — one segmented control, not free-floating
              pills competing with the architecture picker. */}
          <div className="navtabs">
            {NAV_TABS.map((tab) => {
              const on = view === tab.view
              return (
                <button
                  key={tab.view}
                  className={`navtab navtab--${tab.view} ${on ? 'navtab--on' : ''}`}
                  onClick={() => go(on ? 'architecture' : tab.view)}
                  aria-pressed={on}
                  title={on ? 'Back to the architecture' : tab.hint}
                >
                  {tab.label}
                </button>
              )
            })}
          </div>
        </nav>
        {view === 'architecture' && (
          <div className="actions">
            <button
              className={`action ${quizMode ? 'action--on' : ''}`}
              onClick={() => setQuizMode((q) => !q)}
              title="Hide the answers and predict what breaks before revealing"
            >
              {quizMode ? '◉' : '○'}{' '}
              <span className="action__text">Quiz{quizMode ? ' on' : ' mode'}</span>
            </button>
            <button
              className="action"
              onClick={() => updateChoices(() => defaultChoices(domain))}
              disabled={!isModified}
              title="Reset all swaps to the reference design"
            >
              ↺ <span className="action__text">Reset swaps</span>
            </button>
          </div>
        )}
      </header>

      {view === 'architecture' && (
        <ArchitectureView
          domain={domain}
          choices={choices}
          selectedNode={domain.nodes.find((n) => n.id === selectedNodeId) ?? null}
          selectedCategory={selectedCategory}
          quizMode={quizMode}
          panelCollapsed={panelCollapsed}
          onSelectNode={selectNode}
          onSelectCategory={selectCategory}
          onClearSelection={clearSelection}
          onSelectOption={(nodeId, optionId) =>
            updateChoices((current) => ({ ...current, [nodeId]: optionId }))
          }
          onTogglePanel={() => setPanelCollapsed((c) => !c)}
        />
      )}
      {view === 'components' && <ComponentsView initialId={nav.docId} />}
      {view === 'patterns' && <PatternsView onJump={jumpToNode} />}
      {view === 'simulator' && (
        <SimulatorView onOpenDoc={(docId) => go('components', { docId })} />
      )}
    </div>
  )
}
