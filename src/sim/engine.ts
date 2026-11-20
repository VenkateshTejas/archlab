import { kitByKind, resolved } from './kit'
import type {
  Capability,
  Challenge,
  Finding,
  GraphQuery,
  NodeMetrics,
  Phase,
  PhaseResult,
  SimGraph,
  SimKind,
  SimNode,
  SimReport,
  Verdict,
} from './types'

// ──────────────────────────────────────────────────────────────────────────
// The simulation engine.
//
// This is a MODEL, not a benchmark. It exists to make four relationships
// visible, because those four are what a learner actually needs:
//
//   1. Capacity is finite and additive. A component has a ceiling; instances
//      raise it. Cross the ceiling and you shed load.
//   2. Latency explodes near saturation. A queue that is 95% full is not 5%
//      slower than one at 50% — it is twenty times slower. That is the
//      M/M/1 waiting-time curve, and it is the single most counter-intuitive
//      fact in capacity planning.
//   3. Caches subtract load multiplicatively. A 90% hit rate on 95% of the
//      traffic does not shave a bit off the database; it removes most of it.
//   4. Queues convert a spike into a backlog. The same traffic that drops
//      requests without a buffer becomes a delay with one.
//
// Everything else — the correctness verdict — is hand-authored in
// challenges.ts and kit.ts. The engine only decides whether those authored
// rules fired.
// ──────────────────────────────────────────────────────────────────────────

/** Traffic flowing along an edge, split so caches can act on reads only. */
interface Flow {
  read: number
  write: number
}

const zero = (): Flow => ({ read: 0, write: 0 })
const total = (f: Flow) => f.read + f.write

/** A node is redundant if it is a resilient variant or has a spare instance. */
function isRedundant(node: SimNode): boolean {
  const { item, variant } = resolved(node.kind, node.variant)
  if (variant.resilient) return true
  return item.scalable && node.instances > 1
}

// ── graph helpers ────────────────────────────────────────────────────────

interface Adj {
  out: Record<string, string[]>
  in: Record<string, string[]>
  byId: Record<string, SimNode>
  edgeId: Record<string, string> // "src>dst" -> edge id
}

function adjacency(graph: SimGraph): Adj {
  const out: Record<string, string[]> = {}
  const inc: Record<string, string[]> = {}
  const byId: Record<string, SimNode> = {}
  const edgeId: Record<string, string> = {}
  for (const n of graph.nodes) {
    out[n.id] = []
    inc[n.id] = []
    byId[n.id] = n
  }
  for (const e of graph.edges) {
    if (!byId[e.source] || !byId[e.target]) continue
    out[e.source].push(e.target)
    inc[e.target].push(e.source)
    edgeId[`${e.source}>${e.target}`] = e.id
  }
  return { out, in: inc, byId, edgeId }
}

/** Kahn's algorithm; nodes caught in a cycle are appended in insertion order. */
function topoOrder(graph: SimGraph, adj: Adj): string[] {
  const indeg: Record<string, number> = {}
  for (const n of graph.nodes) indeg[n.id] = adj.in[n.id].length
  const queue = graph.nodes.filter((n) => indeg[n.id] === 0).map((n) => n.id)
  const order: string[] = []
  const seen = new Set<string>()
  while (queue.length) {
    const id = queue.shift()!
    if (seen.has(id)) continue
    seen.add(id)
    order.push(id)
    for (const next of adj.out[id]) {
      indeg[next] -= 1
      if (indeg[next] === 0) queue.push(next)
    }
  }
  for (const n of graph.nodes) if (!seen.has(n.id)) order.push(n.id)
  return order
}

/** Everything reachable from the client — the part of the board that is live. */
function reachableFromClient(graph: SimGraph, adj: Adj): Set<string> {
  const client = graph.nodes.find((n) => n.kind === 'client')
  const seen = new Set<string>()
  if (!client) return seen
  const stack = [client.id]
  while (stack.length) {
    const id = stack.pop()!
    if (seen.has(id)) continue
    seen.add(id)
    for (const next of adj.out[id]) stack.push(next)
  }
  return seen
}

/**
 * Components a user is NOT waiting on, because every route to them from the
 * client crosses a queue.
 *
 * This distinction is the entire argument for putting a queue in front of
 * something slow. On the synchronous path, more work arriving than a component
 * can take means requests are refused — the user gets an error. Behind a
 * queue, the same overload means the work waits. Treating those two as the
 * same thing would teach exactly the wrong lesson, so the model walks the
 * synchronous path explicitly and everything it cannot reach is "behind a
 * queue".
 */
function behindQueue(graph: SimGraph, adj: Adj, live: Set<string>): Set<string> {
  const client = graph.nodes.find((n) => n.kind === 'client')
  const sync = new Set<string>()
  if (client) {
    const stack = [client.id]
    while (stack.length) {
      const id = stack.pop()!
      if (sync.has(id)) continue
      sync.add(id)
      const node = adj.byId[id]
      // Do not walk past a queue: anything it feeds is asynchronous.
      if (node && kitByKind[node.kind].flow === 'queue') continue
      for (const next of adj.out[id]) stack.push(next)
    }
  }
  return new Set([...live].filter((id) => !sync.has(id)))
}

// ── the flow solve ───────────────────────────────────────────────────────

/**
 * How much slower a component gets as it fills up.
 *
 * Waiting time blows up near saturation, but how sharply depends on how many
 * servers are sharing the load. One server at 80% really is five times slower
 * than an idle one (M/M/1: time in system = S/(1-rho)); thirty servers at 80%
 * are barely slower at all, because an arriving request almost always finds a
 * free one. Pretending otherwise would punish exactly the designs that scale
 * out properly.
 *
 * `1 + rho^c / (1 - rho)` is the Erlang-C-shaped approximation of that: it is
 * exactly M/M/1 when c = 1, and flattens as c grows.
 */
function queueFactor(utilization: number, servers: number): number {
  const u = Math.min(Math.max(utilization, 0), 0.985)
  const c = Math.max(1, servers)
  return 1 + Math.pow(u, c) / (1 - u)
}

function runPhase(
  graph: SimGraph,
  challenge: Challenge,
  phase: Phase,
  adj: Adj,
  order: string[],
  live: Set<string>,
  asyncNodes: Set<string>,
): PhaseResult {
  const t = challenge.traffic
  const offered: Flow = {
    read: t.readRps * phase.load,
    write: t.writeRps * phase.load,
  }

  const inflow: Record<string, Flow> = {}
  const metrics: Record<string, NodeMetrics> = {}
  const edgeRps: Record<string, number> = {}
  /** Probability a request survives this node — multiplied along the path. */
  const passRate: Record<string, number> = {}
  /** Accumulated latency of the worst path reaching this node. */
  const pathMs: Record<string, number> = {}
  const pathPass: Record<string, number> = {}

  for (const n of graph.nodes) inflow[n.id] = zero()

  const client = graph.nodes.find((n) => n.kind === 'client')
  if (client) inflow[client.id] = { ...offered }

  const send = (from: string, to: string, f: Flow) => {
    if (!inflow[to]) return
    inflow[to].read += f.read
    inflow[to].write += f.write
    const id = adj.edgeId[`${from}>${to}`]
    if (id) edgeRps[id] = (edgeRps[id] ?? 0) + total(f)
  }

  for (const id of order) {
    const node = adj.byId[id]
    if (!node) continue
    const spec = resolved(node.kind, node.variant)
    const item = spec.item
    const isLive = live.has(id)
    const down = phase.kill === node.kind && !isRedundant(node)

    const arriving = inflow[id]
    const arrivingTotal = total(arriving)
    const capacity = item.offPath
      ? Number.POSITIVE_INFINITY
      : down
        ? 0
        : spec.capacityRps * Math.max(1, node.instances)

    // A queue does not drop a spike — it holds it. Outflow is capped by what
    // the consumers downstream can take; the rest becomes backlog (delay).
    const isQueue = item.flow === 'queue'
    let servedTotal: number
    if (item.offPath) {
      servedTotal = arrivingTotal
    } else if (isQueue && !down) {
      const consumerCap = adj.out[id]
        .map((cid) => adj.byId[cid])
        .filter(Boolean)
        .reduce((sum, c) => {
          const cs = resolved(c.kind, c.variant)
          return sum + cs.capacityRps * Math.max(1, c.instances)
        }, 0)
      servedTotal = Math.min(arrivingTotal, Math.max(consumerCap, capacity))
    } else {
      servedTotal = Math.min(arrivingTotal, capacity)
    }

    // Overload behind a queue is a backlog, not a loss: the work waits its
    // turn instead of being refused, and nobody is sitting on a request.
    const async = asyncNodes.has(id)
    const shortfall = Math.max(0, arrivingTotal - servedTotal)
    const droppedRps = async ? 0 : shortfall
    const backlogRps = async ? shortfall : 0

    const ratio = arrivingTotal > 0 ? servedTotal / arrivingTotal : 1
    const served: Flow = { read: arriving.read * ratio, write: arriving.write * ratio }
    const utilization =
      capacity === Number.POSITIVE_INFINITY
        ? 0
        : capacity > 0
          ? arrivingTotal / capacity
          : arrivingTotal > 0
            ? 99
            : 0

    const latencyMs = item.offPath
      ? 0
      : spec.latencyMs * queueFactor(utilization, node.instances)

    metrics[id] = {
      id,
      inRps: arrivingTotal,
      capacityRps: capacity === Number.POSITIVE_INFINITY ? arrivingTotal : capacity,
      utilization,
      droppedRps,
      backlogRps,
      latencyMs,
      down,
      orphan: isLive && arrivingTotal === 0 && node.kind !== 'client',
    }
    // A backlog does not fail the user's request, so it must not reduce the
    // success rate the report quotes.
    passRate[id] = async ? 1 : ratio

    // Worst-case path latency reaching this node (the p99 path is the slow one).
    if (node.kind === 'client') {
      pathMs[id] = latencyMs
      pathPass[id] = ratio
    } else {
      let worstMs = 0
      let worstPass = 1
      for (const p of adj.in[id]) {
        const ms = (pathMs[p] ?? 0) + latencyMs
        if (ms > worstMs) {
          worstMs = ms
          worstPass = (pathPass[p] ?? 1) * ratio
        }
      }
      pathMs[id] = worstMs || latencyMs
      pathPass[id] = worstPass
    }

    if (down || servedTotal <= 0) continue

    // ── route what survived to the children ──────────────────────────────
    const children = adj.out[id].map((cid) => adj.byId[cid]).filter(Boolean)
    if (!children.length) continue

    const group = (test: (n: SimNode) => boolean) =>
      children.filter((c) => test(c))
    const flowOf = (n: SimNode) => kitByKind[n.kind].flow

    const caches = group((c) => flowOf(c) === 'cache')
    const replicas = group((c) => flowOf(c) === 'replica')
    const queues = group((c) => flowOf(c) === 'queue')
    const sinks = group((c) => flowOf(c) === 'sink')
    const forwards = group((c) => flowOf(c) === 'forward')
    const stores = group((c) => flowOf(c) === 'store')

    // A cache only passes on what it could not answer. Without this a CDN
    // would forward the whole read stream to the bucket behind it.
    let read = item.flow === 'cache' ? served.read * (1 - spec.hitRate) : served.read
    const write = served.write

    // 1. Caches take their eligible slice off the top and answer most of it.
    for (const c of caches) {
      const cs = resolved(c.kind, c.variant)
      // A CDN is only eligible for the static bytes; a memory cache for the
      // share of reads that actually repeat.
      const share = c.kind === 'cdn' ? t.staticShare : t.cacheability
      const eligible = read * share
      if (eligible <= 0) continue
      send(id, c.id, { read: eligible, write: 0 })
      read -= eligible
      const miss = eligible * (1 - cs.hitRate)
      // A cache wired to its own backing store sends misses there; otherwise
      // the miss rejoins this node's own store path (classic cache-aside).
      if (adj.out[c.id].length === 0) read += miss
    }

    // 2. Read replicas serve the remaining reads if there are any.
    if (replicas.length) {
      const each = read / replicas.length
      for (const r of replicas) send(id, r.id, { read: each, write: 0 })
      read = 0
    }

    // 3. Stores. Split by what each kind is actually for.
    if (stores.length) {
      const payments = stores.filter((s) => s.kind === 'payment')
      const blobs = stores.filter((s) => s.kind === 'blob')
      const searches = stores.filter((s) => s.kind === 'search')
      const primary = stores.filter(
        (s) => s.kind !== 'payment' && s.kind !== 'blob' && s.kind !== 'search',
      )
      for (const p of payments) send(id, p.id, { read: 0, write })
      // Behind a CDN the bucket IS the backing store, so it takes the whole
      // miss stream. Hanging off a service alongside a database, it only gets
      // the large-object share.
      const blobTakesAll = stores.length === blobs.length
      for (const b of blobs)
        send(
          id,
          b.id,
          blobTakesAll
            ? { read: read / blobs.length, write: write / blobs.length }
            : { read: read * t.staticShare, write: write * t.staticShare },
        )
      for (const s of searches) send(id, s.id, { read: read * 0.1, write: write * 0.3 })
      if (primary.length) {
        const r = (read * (blobs.length ? 1 - t.staticShare : 1)) / primary.length
        const w = write / primary.length
        for (const s of primary) send(id, s.id, { read: r, write: w })
      }
    }

    // 4. Queues take the writes — this is the asynchronous branch.
    for (const q of queues) send(id, q.id, { read: 0, write })

    // 5. Forward hops carry the request onward.
    if (forwards.length) {
      const each = { read: read / forwards.length, write: write / forwards.length }
      for (const f of forwards) send(id, f.id, each)
    } else if (isQueue) {
      // A queue with no forward children still drains into whatever it feeds.
      const drains = children.filter((c) => !sinks.includes(c))
      for (const d of drains) if (!stores.includes(d)) send(id, d.id, served)
    }

    // 6. Telemetry trickle, so observability shows activity without cost.
    for (const s of sinks) send(id, s.id, { read: total(served) * 0.02, write: 0 })
  }

  // Overall success = the worst survival probability across the live terminals.
  // Only the synchronous path counts: a user waits on the request, not on the
  // worker that drains the queue afterwards.
  const terminals = graph.nodes.filter(
    (n) =>
      live.has(n.id) &&
      !asyncNodes.has(n.id) &&
      !kitByKind[n.kind].offPath &&
      metrics[n.id]?.inRps > 0,
  )
  let successRate = 1
  let p99Ms = 0
  for (const n of terminals) {
    successRate = Math.min(successRate, pathPass[n.id] ?? 1)
    p99Ms = Math.max(p99Ms, pathMs[n.id] ?? 0)
  }
  if (!terminals.length) {
    successRate = 0
    p99Ms = 0
  }

  const offeredRps = total(offered)
  const servedRps = offeredRps * successRate
  // p99 sits above the mean path time; 1.6x is the usual rough multiplier.
  p99Ms = Math.round(p99Ms * 1.6)

  let bottleneck: string | null = null
  let worst = 0.75
  for (const n of graph.nodes) {
    const m = metrics[n.id]
    if (!m || !live.has(n.id) || kitByKind[n.kind].offPath) continue
    if (m.utilization > worst) {
      worst = m.utilization
      bottleneck = n.id
    }
  }

  return {
    phase,
    nodes: metrics,
    edgeRps,
    offeredRps,
    servedRps,
    droppedRps: Math.max(0, offeredRps - servedRps),
    p99Ms,
    bottleneck,
  }
}

// ── the graph query the authored checks are written against ──────────────

function buildQuery(graph: SimGraph, adj: Adj, live: Set<string>): GraphQuery {
  const liveNodes = graph.nodes.filter((n) => live.has(n.id))
  const liveKinds = new Set<SimKind>(liveNodes.map((n) => n.kind))
  const caps = new Set<Capability>()
  for (const n of liveNodes) for (const c of resolved(n.kind, n.variant).provides) caps.add(c)

  const idsOf = (kind: SimKind) => liveNodes.filter((n) => n.kind === kind).map((n) => n.id)

  const pathExists = (from: SimKind, to: SimKind) => {
    const targets = new Set(idsOf(to))
    for (const start of idsOf(from)) {
      const stack = [start]
      const seen = new Set<string>()
      while (stack.length) {
        const id = stack.pop()!
        if (seen.has(id)) continue
        seen.add(id)
        if (targets.has(id) && id !== start) return true
        for (const nx of adj.out[id]) stack.push(nx)
      }
    }
    return false
  }

  return {
    has: (kind) => liveKinds.has(kind),
    count: (kind) => liveNodes.filter((n) => n.kind === kind).reduce((s, n) => s + n.instances, 0),
    provides: (cap) => caps.has(cap),
    path: pathExists,
    wired: (from, to) => {
      const targets = new Set(idsOf(to))
      return idsOf(from).some((id) => adj.out[id].some((c) => targets.has(c)))
    },
    variant: (kind, variantId) =>
      liveNodes.some((n) => n.kind === kind && n.variant === variantId),
    live: liveKinds,
  }
}

// ── findings and verdict ─────────────────────────────────────────────────

function fmtRps(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M/s`
  if (n >= 10_000) return `${Math.round(n / 1000)}k/s`
  if (n >= 1_000) return `${(n / 1000).toFixed(1)}k/s`
  return `${Math.round(n)}/s`
}

export function simulate(graph: SimGraph, challenge: Challenge): SimReport {
  const adj = adjacency(graph)
  const order = topoOrder(graph, adj)
  const live = reachableFromClient(graph, adj)
  const findings: Finding[] = []

  const client = graph.nodes.find((n) => n.kind === 'client')
  const connected = graph.nodes.filter((n) => live.has(n.id)).length

  // ── structural problems come first: without them nothing else is meaningful
  if (!client) {
    findings.push({
      kind: 'breaks',
      severity: 'critical',
      title: 'There is no client, so no traffic enters the system',
      body:
        'Every design needs exactly one Client — it is the traffic source the simulation runs from. Add one and wire it into your first component.',
    })
  } else if (connected <= 1) {
    findings.push({
      kind: 'breaks',
      severity: 'critical',
      title: 'Nothing is wired to the client',
      body:
        'Components only count when traffic can reach them. Drag from the dot on the right of the Client to the component that should receive requests first.',
    })
  }

  const asyncNodes = behindQueue(graph, adj, live)
  const phases = challenge.phases.map((p) =>
    runPhase(graph, challenge, p, adj, order, live, asyncNodes),
  )
  const q = buildQuery(graph, adj, live)

  // ── authored checks ────────────────────────────────────────────────────
  for (const check of challenge.checks) {
    let ok = false
    try {
      ok = check.test(q)
    } catch {
      ok = false
    }
    findings.push(
      ok
        ? { kind: 'holds', title: check.must, body: check.pass }
        : { kind: 'breaks', severity: check.severity, title: check.must, body: check.fail },
    )
  }

  // ── variant hazards: the design is the right shape and still wrong ─────
  const sens = new Set(challenge.sensitivities)
  for (const node of graph.nodes) {
    if (!live.has(node.id)) continue
    const { variant, item } = resolved(node.kind, node.variant)
    const hz = variant.hazard
    if (!hz) continue
    const fires = hz.when === 'always' || hz.when.some((c) => sens.has(c))
    if (!fires) continue
    findings.push({
      kind: hz.severity === 'minor' ? 'tradeoff' : 'breaks',
      severity: hz.severity,
      nodeId: node.id,
      title: hz.title,
      body: `${item.name} — ${variant.name}. ${hz.body}`,
    })
  }

  // ── capacity: what actually gave out, and in which act ─────────────────
  const reported = new Set<string>()
  for (const pr of phases) {
    for (const node of graph.nodes) {
      const m = pr.nodes[node.id]
      if (!m || !live.has(node.id) || m.utilization <= 1 || reported.has(node.id)) continue
      if (m.down) continue
      reported.add(node.id)
      const item = kitByKind[node.kind]
      const load =
        `It receives ${fmtRps(m.inRps)} against a ceiling of ${fmtRps(m.capacityRps)} ` +
        `(${Math.round(m.utilization * 100)}% utilised). `
      const fix = item.scalable
        ? 'Add instances, or take load off it with a cache or a queue.'
        : 'This component does not scale by adding copies — the fix is to change its variant, or to stop sending it this traffic.'

      if (m.backlogRps > 0) {
        // Behind a queue: a delay, not an outage. Worth knowing, not a failure.
        findings.push({
          kind: 'tradeoff',
          nodeId: node.id,
          title: `${item.name} falls behind during "${pr.phase.name}"`,
          body:
            load +
            `It sits behind a queue, so the extra ${fmtRps(m.backlogRps)} waits in the backlog ` +
            `rather than being refused — which is exactly what the queue is for. The work still ` +
            `gets done, just later, and a backlog this size is only invisible if nobody is ` +
            `watching queue depth. ` +
            fix,
        })
      } else {
        findings.push({
          kind: 'breaks',
          severity: pr.phase.id === 'normal' || pr.phase.id === 'warmup' ? 'critical' : 'major',
          nodeId: node.id,
          title: `${item.name} runs out of capacity during "${pr.phase.name}"`,
          body: load + `So it sheds ${fmtRps(m.droppedRps)}. ` + fix,
        })
      }
    }
  }

  // ── the chaos act ──────────────────────────────────────────────────────
  const chaos = phases.find((p) => p.phase.kill)
  if (chaos?.phase.kill) {
    const kind = chaos.phase.kill
    const victims = graph.nodes.filter((n) => n.kind === kind && live.has(n.id))
    const item = kitByKind[kind]
    if (!victims.length) {
      findings.push({
        kind: 'tradeoff',
        title: `Nothing to fail: you have no ${item.name}`,
        body: `This challenge tests what happens when the ${item.name} goes down. You did not build one, so the failure had nothing to hit — which is not the same as surviving it.`,
      })
    } else if (victims.every((v) => asyncNodes.has(v.id))) {
      // Shielded by a queue: the outage becomes a backlog nobody is waiting on.
      findings.push({
        kind: 'holds',
        nodeId: victims[0].id,
        title: `An outage at the ${item.name} does not fail requests`,
        body:
          `You put it behind a queue, so when it went away during "${chaos.phase.name}" the work ` +
          `piled up instead of erroring. Users kept getting answers; the backlog drains when the ` +
          `${item.name} comes back. This is the single best reason to make a slow, unreliable ` +
          `dependency asynchronous.`,
      })
    } else if (victims.every((v) => !isRedundant(v))) {
      findings.push({
        kind: 'breaks',
        severity: 'major',
        nodeId: victims[0].id,
        title: `Losing the ${item.name} takes the system down`,
        body:
          `During "${chaos.phase.name}" the ${item.name} went away and there was nothing behind it. ` +
          `Throughput fell to ${fmtRps(chaos.servedRps)} of ${fmtRps(chaos.offeredRps)} offered. ` +
          (item.scalable
            ? `Run more than one instance so losing one is a blip.`
            : `Pick a variant with automatic failover.`),
      })
    } else {
      findings.push({
        kind: 'holds',
        nodeId: victims[0].id,
        title: `Survives losing the ${item.name}`,
        body: `You had redundancy where the failure landed, so "${chaos.phase.name}" cost throughput rather than causing an outage.`,
      })
    }
  }

  // ── orphans: on the board, doing nothing ───────────────────────────────
  const normal = phases.find((p) => p.phase.id === 'normal') ?? phases[phases.length - 1]
  for (const node of graph.nodes) {
    const item = kitByKind[node.kind]
    if (node.kind === 'client') continue
    if (!live.has(node.id)) {
      findings.push({
        kind: 'tradeoff',
        nodeId: node.id,
        title: `${item.name} is not connected to anything`,
        body: 'No traffic can reach it, so it costs money and contributes nothing. Wire it up or remove it.',
      })
    } else if (!item.offPath && (normal?.nodes[node.id]?.inRps ?? 0) === 0) {
      findings.push({
        kind: 'tradeoff',
        nodeId: node.id,
        title: `${item.name} receives no traffic`,
        body: 'It is reachable but nothing routes to it in this design — check which component should be sending it work.',
      })
    }
  }

  // ── the trade-offs you took on by choosing these pieces ────────────────
  const seenKinds = new Set<SimKind>()
  for (const node of graph.nodes) {
    if (!live.has(node.id) || seenKinds.has(node.kind)) continue
    seenKinds.add(node.kind)
    const { item, variant } = resolved(node.kind, node.variant)
    if (!item.cons.length) continue
    findings.push({
      kind: 'tradeoff',
      nodeId: node.id,
      title: `${item.name} · ${variant.name}`,
      body: `${variant.tradeoff} ${item.cons.join(' ')}`,
    })
  }

  // ── numbers ────────────────────────────────────────────────────────────
  const costPerMonth = graph.nodes
    .filter((n) => live.has(n.id))
    .reduce((sum, n) => sum + resolved(n.kind, n.variant).costPerMonth * Math.max(1, n.instances), 0)

  const peakOfferedRps = Math.max(...phases.map((p) => p.offeredRps))
  const peakServedRps = Math.max(...phases.map((p) => p.servedRps))
  const scored = phases.filter((p) => p.phase.id !== 'warmup')
  const worstDropPct = Math.max(
    ...scored.map((p) => (p.offeredRps > 0 ? (p.droppedRps / p.offeredRps) * 100 : 0)),
  )
  // Which act it fell over in — the headline is much more useful when it says
  // "during the spike" than "at worst".
  const worstPhase = scored.reduce((a, b) => {
    const la = a.offeredRps > 0 ? a.droppedRps / a.offeredRps : 0
    const lb = b.offeredRps > 0 ? b.droppedRps / b.offeredRps : 0
    return lb >= la ? b : a
  }, scored[0])
  const spikeP99 = Math.max(
    ...phases.filter((p) => p.phase.id === 'normal' || p.phase.id === 'spike').map((p) => p.p99Ms),
  )

  // ── verdict ────────────────────────────────────────────────────────────
  const criticals = findings.filter((f) => f.kind === 'breaks' && f.severity === 'critical').length
  const majors = findings.filter((f) => f.kind === 'breaks' && f.severity === 'major').length
  const overBudget = spikeP99 > challenge.traffic.p99BudgetMs

  let score = 100
  score -= criticals * 24
  score -= majors * 11
  score -= findings.filter((f) => f.kind === 'breaks' && f.severity === 'minor').length * 3
  if (worstDropPct > 25) score -= 18
  else if (worstDropPct > 5) score -= 9
  if (overBudget) score -= 10
  score = Math.max(0, Math.min(100, Math.round(score)))

  let verdict: Verdict = 'ships'
  // Shedding half your traffic in any act is an outage, whatever else passed.
  if (criticals > 0 || worstDropPct >= 50) verdict = 'breaks'
  else if (majors > 0 || worstDropPct > 5 || overBudget) verdict = 'holds-but'

  const headline =
    verdict === 'breaks'
      ? criticals === 0
        ? `It loses ${Math.round(worstDropPct)}% of its traffic during "${worstPhase.phase.name}".`
        : criticals === 1
          ? 'One thing in here is genuinely broken.'
          : `${criticals} things in here are genuinely broken.`
      : verdict === 'holds-but'
        ? 'Correct, but it will hurt under load.'
        : 'This design holds up. Every requirement met, through the spike and the failure.'

  return {
    verdict,
    headline,
    phases,
    findings,
    stats: {
      p99Ms: spikeP99,
      p99BudgetMs: challenge.traffic.p99BudgetMs,
      peakServedRps,
      peakOfferedRps,
      dropPct: Math.round(worstDropPct * 10) / 10,
      costPerMonth: Math.round(costPerMonth),
    },
    score,
  }
}
