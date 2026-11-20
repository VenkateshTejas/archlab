// ──────────────────────────────────────────────────────────────────────────
// ArchLab Simulator — type system
//
// The Simulator is the counterpart to the curated architectures: instead of
// taking a proven design apart, you build one yourself and run traffic through
// it. Everything here is a *model*, not a benchmark — capacities and latencies
// are order-of-magnitude figures chosen so the relationships come out right
// (a cache absorbs reads, a queue absorbs spikes, one primary caps writes).
// The verdict prose is hand-authored, like the rest of ArchLab.
//
// Every component has VARIANTS, and a variant is only listed when it changes
// something the simulation can see — throughput, latency, cost, or whether the
// design is still correct. "Write-back cache" and "non-idempotent consumer"
// are not flavour text here: they are how a structurally-correct design still
// loses money.
// ──────────────────────────────────────────────────────────────────────────

import type { NodeCategory } from '../types'

/** Every component kind you can place on the board. */
export type SimKind =
  | 'client'
  | 'cdn'
  | 'lb'
  | 'gateway'
  | 'service'
  | 'worker'
  | 'cache'
  | 'sql'
  | 'replica'
  | 'kv'
  | 'queue'
  | 'blob'
  | 'search'
  | 'realtime'
  | 'payment'
  | 'observability'

/**
 * What a component *gives* the design. Checks are written against capabilities
 * rather than component names, so "you need somewhere to hold an idempotency
 * key" can be satisfied by Redis, DynamoDB or Postgres — which is true. A
 * variant can add or remove capabilities, which is how picking write-back
 * caching quietly costs you durability.
 */
export type Capability =
  | 'entry' // the traffic source
  | 'edge-cache' // serves bytes near the user
  | 'balance' // spreads traffic, drops dead instances
  | 'l7-routing' // routes on path/header; canary, sticky sessions
  | 'authz' // authentication / authorization
  | 'ratelimit' // throttles abusive callers
  | 'compute' // runs your request-path code
  | 'async-compute' // runs work off the request path
  | 'idempotent-work' // safe to receive the same job twice
  | 'memory-cache' // sub-ms key lookups
  | 'lock' // atomic compare-and-set / distributed lock
  | 'transactions' // ACID, unique constraints
  | 'durable' // survives a restart; source of truth
  | 'strong-read' // a read always sees the latest committed write
  | 'read-scale' // extra read capacity
  | 'shard' // scales writes by adding machines
  | 'decouple' // buffers producers from consumers
  | 'dedupe' // suppresses duplicate deliveries
  | 'blob' // large objects (images, video, files)
  | 'direct-upload' // clients upload straight to storage
  | 'search' // text / faceted query
  | 'push' // server → client delivery
  | 'payment' // moves money
  | 'idempotent-charge' // a retried charge does not double-bill
  | 'telemetry' // metrics, logs, traces

/** How a component behaves in the flow model. */
export type FlowRole =
  | 'source' // emits traffic (client)
  | 'forward' // passes the request along (cdn, lb, gateway, service, realtime)
  | 'cache' // absorbs a share of reads, forwards the misses
  | 'store' // terminal: reads and writes land here
  | 'replica' // terminal: reads only
  | 'queue' // buffers: smooths a spike into a backlog instead of drops
  | 'sink' // terminal, off the hot path (observability)

/**
 * One swappable flavour of a component. Numeric fields OVERRIDE the kit item's
 * base figure; capability deltas are applied on top of the base set.
 */
export interface KitVariant {
  id: string
  name: string
  isDefault?: boolean
  /** One line, shown in the variant picker. */
  summary: string
  /** What choosing this buys you. */
  effect: string
  /** What choosing this costs you. There is always something. */
  tradeoff: string
  /**
   * Real products that are this variant — so an abstraction comes with the
   * names you would actually say out loud in an interview.
   */
  vendors: string[]
  capacityRps?: number
  latencyMs?: number
  costPerMonth?: number
  hitRate?: number
  adds?: Capability[]
  removes?: Capability[]
  /** Survives the chaos phase on its own (automatic failover built in). */
  resilient?: boolean
  /**
   * A correctness hazard this variant introduces — surfaced in the report even
   * when the design's *shape* is right. This is the "you still lose money"
   * finding.
   */
  hazard?: {
    /** Only fires when the challenge cares (e.g. money, uniqueness). */
    when: Capability[] | 'always'
    title: string
    body: string
    severity: 'critical' | 'major' | 'minor'
  }
}

/** The authored spec for one component kind. */
export interface KitItem {
  kind: SimKind
  name: string
  /** Reuses the architecture palette so the board matches the diagrams. */
  category: NodeCategory
  /** Links to the Components 101 page for this piece. */
  docId?: string
  /** One line, shown in the palette. */
  blurb: string
  flow: FlowRole
  /** Capabilities every variant has. */
  provides: Capability[]
  /** Requests per second one instance handles before it starts queueing. */
  capacityRps: number
  /** Service time it adds to a request, in ms, when it is not saturated. */
  latencyMs: number
  /** Dollars per month per instance — order of magnitude, for the cost line. */
  costPerMonth: number
  /** Can you add instances? (A single SQL primary cannot be cloned.) */
  scalable: boolean
  /** Off the request path — never adds latency, never drops traffic. */
  offPath?: boolean
  /** Share of reads this absorbs when it is a cache (0–1). */
  hitRate?: number
  /** The honest case for having one. */
  pros: string[]
  /** What you now own because you added it. */
  cons: string[]
  /** At least one; the first marked isDefault is pre-selected. */
  variants: KitVariant[]
}

/** A component the user has placed on the board. */
export interface SimNode {
  id: string
  kind: SimKind
  /** Which variant is selected. */
  variant: string
  /** How many copies — multiplies capacity and cost. */
  instances: number
  position: { x: number; y: number }
}

export interface SimEdge {
  id: string
  source: string
  target: string
}

export interface SimGraph {
  nodes: SimNode[]
  edges: SimEdge[]
}

// ── Scenario ─────────────────────────────────────────────────────────────

/** The four acts of a run. Each one re-solves the flow model. */
export type PhaseId = 'warmup' | 'normal' | 'spike' | 'chaos'

export interface Phase {
  id: PhaseId
  name: string
  /** Shown in the HUD while this phase runs. */
  caption: string
  /** Multiplier on the challenge's base traffic. */
  load: number
  /** A component kind that is down for this phase — the chaos act. */
  kill?: SimKind
}

/** One hand-written requirement the design is judged against. */
export interface Check {
  id: string
  /** What the design must do, in the user's language. */
  must: string
  /** 'critical' failures break correctness; 'major' break at scale. */
  severity: 'critical' | 'major' | 'minor'
  /** True when the built graph satisfies this. */
  test: (g: GraphQuery) => boolean
  /** Prose shown when it passes — teaches *why* it was right. */
  pass: string
  /** Prose shown when it fails — names the failure mode, not just the gap. */
  fail: string
}

/** The read-only view of a design that checks are written against. */
export interface GraphQuery {
  /** Is at least one component of this kind on the board? */
  has: (kind: SimKind) => boolean
  /** How many of this kind (counting instances)? */
  count: (kind: SimKind) => number
  /** Is a component providing this capability reachable from the client? */
  provides: (cap: Capability) => boolean
  /** Is there a directed path between these two kinds? */
  path: (from: SimKind, to: SimKind) => boolean
  /** Does any component of `from` connect directly to one of `to`? */
  wired: (from: SimKind, to: SimKind) => boolean
  /** Is any live component of this kind running this variant? */
  variant: (kind: SimKind, variantId: string) => boolean
  /** Kinds that sit on a path from the client — i.e. actually in the design. */
  live: Set<SimKind>
}

export interface Challenge {
  id: string
  name: string
  /** Accent colour — matches the sibling domain's card on the landing page. */
  accent: string
  tagline: string
  /** The situation, in two or three sentences. */
  brief: string
  /** The hard part, named explicitly. */
  theHardPart: string
  /** Bullet requirements, mirroring the interview framework. */
  requirements: string[]
  /** Base traffic at steady state. */
  traffic: {
    readRps: number
    writeRps: number
    /** Share of reads that repeat often enough to be cacheable (0–1). */
    cacheability: number
    /** Reads that are large static objects (images, video) — CDN territory. */
    staticShare: number
    /** The latency budget users actually feel, in ms (p99). */
    p99BudgetMs: number
  }
  /**
   * What this challenge is sensitive to. A variant hazard only fires when its
   * `when` list intersects these — a write-back cache is a shrug for a URL
   * shortener and a catastrophe for a ledger.
   */
  sensitivities: Capability[]
  phases: Phase[]
  checks: Check[]
  /** The curated answer — revealed on demand, as a teaching move. */
  reference: {
    nodes: { kind: SimKind; variant?: string; instances?: number }[]
    /** Edges by kind pair, in the order the request flows. */
    edges: [SimKind, SimKind][]
    /** One paragraph on why this is the shape. */
    note: string
  }
  /** The transferable lesson, shown after a run. */
  lesson: { title: string; body: string }
}

// ── Simulation results ───────────────────────────────────────────────────

export interface NodeMetrics {
  id: string
  /** Requests per second arriving. */
  inRps: number
  /** Requests per second it can actually take. */
  capacityRps: number
  /** inRps / capacityRps — above 1 means it is shedding load. */
  utilization: number
  /** Requests per second it cannot serve, and that are lost. */
  droppedRps: number
  /**
   * Requests per second it cannot serve *yet*. Work behind a queue is not
   * dropped when the consumer falls behind — it waits. This is the whole
   * reason to put a queue there, so the model has to tell the two apart.
   */
  backlogRps: number
  /** Service time including queueing blowup. */
  latencyMs: number
  /** Down for this phase (chaos). */
  down: boolean
  /** Receives no traffic — wired wrong, or wired to nothing. */
  orphan: boolean
}

export interface PhaseResult {
  phase: Phase
  nodes: Record<string, NodeMetrics>
  /** Per-edge requests per second — drives packet density in the animation. */
  edgeRps: Record<string, number>
  offeredRps: number
  servedRps: number
  droppedRps: number
  p99Ms: number
  /** The component that gave out first, if any. */
  bottleneck: string | null
}

export type FindingKind = 'breaks' | 'holds' | 'tradeoff' | 'missing'

export interface Finding {
  kind: FindingKind
  /** Headline — the claim, in the user's language. */
  title: string
  /** The explanation. */
  body: string
  /** Component id this is about, for highlighting on the board. */
  nodeId?: string
  severity?: 'critical' | 'major' | 'minor'
}

export type Verdict = 'ships' | 'holds-but' | 'breaks'

export interface SimReport {
  verdict: Verdict
  /** One line summarising the verdict. */
  headline: string
  phases: PhaseResult[]
  findings: Finding[]
  /** Headline numbers, taken from the worst phase the design survived. */
  stats: {
    p99Ms: number
    p99BudgetMs: number
    peakServedRps: number
    peakOfferedRps: number
    dropPct: number
    costPerMonth: number
  }
  /** 0–100, for the score dial. */
  score: number
}
