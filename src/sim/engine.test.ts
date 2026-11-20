import { describe, expect, it } from 'vitest'

import { simulate } from './engine'
import { challenges, challengeById } from './challenges'
import { defaultVariant, kitByKind } from './kit'
import type { Challenge, SimGraph, SimKind, SimNode } from './types'

// ──────────────────────────────────────────────────────────────────────────
// Regression tests for the simulation engine.
//
// Two jobs. First, the reference designs must keep scoring 100 — they are the
// answers the Simulator teaches toward, and a model that fails its own worked
// examples teaches the wrong lesson. Second, each characteristic mistake must
// keep producing the finding that names it: these assertions are the only
// thing standing between "a tuning change" and "the double-charge lesson
// silently stopped firing".
//
// The numbers are a teaching model, not measurements, so these tests assert
// *relationships and verdicts*, never exact latencies.
// ──────────────────────────────────────────────────────────────────────────

/** Build a challenge's reference design as a runnable graph. */
function reference(c: Challenge, mutate: (g: SimGraph) => SimGraph = (g) => g): SimGraph {
  const ids: Partial<Record<SimKind, string>> = {}
  const nodes: SimNode[] = c.reference.nodes.map((spec, i) => {
    const id = `${spec.kind}-${i}`
    ids[spec.kind] = id
    return {
      id,
      kind: spec.kind,
      variant: spec.variant ?? defaultVariant(spec.kind),
      instances: spec.instances ?? 1,
      position: { x: 0, y: 0 },
    }
  })
  const edges = c.reference.edges
    .map(([from, to], i) => ({ id: `e${i}`, source: ids[from] ?? '', target: ids[to] ?? '' }))
    .filter((e) => e.source && e.target)
  return mutate({ nodes, edges })
}

// ── graph mutations, used to build the "characteristic mistake" cases ─────

const withVariant =
  (kind: SimKind, variant: string) =>
  (g: SimGraph): SimGraph => ({
    ...g,
    nodes: g.nodes.map((n) => (n.kind === kind ? { ...n, variant } : n)),
  })

const withInstances =
  (kind: SimKind, instances: number) =>
  (g: SimGraph): SimGraph => ({
    ...g,
    nodes: g.nodes.map((n) => (n.kind === kind ? { ...n, instances } : n)),
  })

const without =
  (...kinds: SimKind[]) =>
  (g: SimGraph): SimGraph => {
    const gone = new Set(g.nodes.filter((n) => kinds.includes(n.kind)).map((n) => n.id))
    return {
      nodes: g.nodes.filter((n) => !gone.has(n.id)),
      edges: g.edges.filter((e) => !gone.has(e.source) && !gone.has(e.target)),
    }
  }

/** Titles of every finding the engine classed as broken. */
const breaks = (g: SimGraph, c: Challenge) =>
  simulate(g, c)
    .findings.filter((f) => f.kind === 'breaks')
    .map((f) => `${f.severity}: ${f.title}`)

const criticals = (g: SimGraph, c: Challenge) =>
  simulate(g, c).findings.filter((f) => f.kind === 'breaks' && f.severity === 'critical')

// ══════════════════════════════════════════════════════════════════════════

describe('reference designs', () => {
  it.each(challenges.map((c) => [c.name, c] as const))(
    '%s: the worked answer ships with a perfect score',
    (_name, c) => {
      const report = simulate(reference(c), c)
      expect(report.verdict).toBe('ships')
      expect(report.score).toBe(100)
      expect(report.findings.filter((f) => f.kind === 'breaks')).toEqual([])
    },
  )

  it.each(challenges.map((c) => [c.name, c] as const))(
    '%s: serves all offered traffic through every act',
    (_name, c) => {
      const report = simulate(reference(c), c)
      expect(report.stats.dropPct).toBe(0)
      for (const phase of report.phases) {
        expect(phase.servedRps).toBeCloseTo(phase.offeredRps, 5)
      }
    },
  )

  it.each(challenges.map((c) => [c.name, c] as const))(
    '%s: stays inside its own p99 budget',
    (_name, c) => {
      const report = simulate(reference(c), c)
      expect(report.stats.p99Ms).toBeLessThanOrEqual(report.stats.p99BudgetMs)
    },
  )
})

describe('characteristic mistakes still fire', () => {
  it('URL shortener: no cache overloads the datastore under the viral spike', () => {
    const c = challengeById.url
    const found = breaks(reference(c, without('cache')), c)
    expect(found).toContainEqual(expect.stringContaining('Repeat reads do not reach the database'))
    expect(found.some((f) => f.includes('Key-Value'))).toBe(true)
  })

  it('URL shortener: one app instance cannot carry even normal load', () => {
    const c = challengeById.url
    const report = simulate(reference(c, withInstances('service', 1)), c)
    expect(report.verdict).toBe('breaks')
    expect(
      report.findings.some(
        (f) => f.severity === 'critical' && f.title.includes('App Service runs out of capacity'),
      ),
    ).toBe(true)
  })

  it('Ticket drop: an eventually-consistent store cannot claim a seat atomically', () => {
    const c = challengeById.ticketing
    const swapped = reference(c, (g) => {
      const service = g.nodes.find((n) => n.kind === 'service')!
      const stripped = without('sql', 'replica')(g)
      return {
        nodes: [
          ...stripped.nodes,
          { id: 'kv-x', kind: 'kv', variant: 'eventual', instances: 2, position: { x: 0, y: 0 } },
        ],
        edges: [...stripped.edges, { id: 'e-kv', source: service.id, target: 'kv-x' }],
      }
    })
    const found = criticals(swapped, c).map((f) => f.title)
    expect(found).toContainEqual(expect.stringContaining('atomic step'))
  })

  it('Ticket drop: a lock in a cache does NOT satisfy atomicity', () => {
    // The design keeps Redis (which provides 'lock') but loses every durable
    // atomic store. If this ever passes, the engine is teaching Redlock as a
    // correctness guarantee, which is the exact mistake the content warns about.
    const c = challengeById.ticketing
    const cacheOnly = reference(c, without('sql', 'replica'))
    expect(cacheOnly.nodes.some((n) => n.kind === 'cache')).toBe(true)
    expect(criticals(cacheOnly, c).map((f) => f.title)).toContainEqual(
      expect.stringContaining('atomic step'),
    )
  })

  it('Ticket drop: a single primary with no failover loses the sale', () => {
    const c = challengeById.ticketing
    const report = simulate(reference(c, withVariant('sql', 'single')), c)
    expect(report.verdict).toBe('breaks')
    const titles = report.findings.map((f) => f.title)
    expect(titles).toContainEqual(expect.stringContaining('Losing the SQL Database'))
    expect(report.stats.dropPct).toBeGreaterThan(50)
  })

  it('Social feed: no queue means fan-out has nowhere to happen', () => {
    const c = challengeById.social
    expect(criticals(reference(c, without('queue', 'worker')), c).map((f) => f.title)).toContainEqual(
      expect.stringContaining('Posting does not wait for fan-out'),
    )
  })

  it('Checkout: a plain charge double-bills on retry', () => {
    const c = challengeById.ecommerce
    const titles = criticals(reference(c, withVariant('payment', 'plain')), c).map((f) => f.title)
    expect(titles).toContainEqual(expect.stringContaining('does not charge twice'))
    expect(titles).toContainEqual(expect.stringContaining('charges the customer twice'))
  })

  it('Checkout: a naive consumer repeats the work on redelivery', () => {
    const c = challengeById.ecommerce
    const titles = criticals(reference(c, withVariant('worker', 'naive')), c).map((f) => f.title)
    expect(titles).toContainEqual(expect.stringContaining('arrives twice'))
    expect(titles).toContainEqual(expect.stringContaining('Duplicate deliveries'))
  })

  it('Checkout: write-back caching loses acknowledged writes', () => {
    const c = challengeById.ecommerce
    expect(criticals(reference(c, withVariant('cache', 'write-back')), c).map((f) => f.title)).toContainEqual(
      expect.stringContaining('Write-back loses writes'),
    )
  })

  it('Checkout: calling the payment provider inline is a major finding', () => {
    const c = challengeById.ecommerce
    expect(breaks(reference(c, without('queue', 'worker')), c)).toContainEqual(
      expect.stringContaining('slow payment provider does not fail the order'),
    )
  })
})

describe('structural problems', () => {
  it('a board with no client cannot take traffic', () => {
    const c = challengeById.url
    const report = simulate(reference(c, without('client')), c)
    expect(report.findings.some((f) => f.title.includes('no client'))).toBe(true)
    expect(report.verdict).toBe('breaks')
  })

  it('a client wired to nothing is reported as such', () => {
    const c = challengeById.url
    const g = reference(c)
    const client = g.nodes.find((n) => n.kind === 'client')!
    const report = simulate({ nodes: [client], edges: [] }, c)
    expect(report.findings.some((f) => f.title.includes('Nothing is wired to the client'))).toBe(true)
  })
})

describe('the model behaves the way the lessons claim', () => {
  it('a cache removes most of the read load from the datastore', () => {
    const c = challengeById.url
    const withCache = simulate(reference(c), c)
    const noCache = simulate(reference(c, without('cache')), c)

    const storeLoad = (r: ReturnType<typeof simulate>) => {
      const phase = r.phases.find((p) => p.phase.id === 'normal')!
      return Object.entries(phase.nodes)
        .filter(([id]) => id.startsWith('kv-'))
        .reduce((sum, [, m]) => sum + m.inRps, 0)
    }
    // The URL challenge is 95% cacheable against a 90% hit rate, so the store
    // should see well under a quarter of what it would otherwise.
    expect(storeLoad(withCache)).toBeLessThan(storeLoad(noCache) * 0.25)
  })

  it('overload behind a queue backlogs instead of dropping requests', () => {
    const c = challengeById.ecommerce
    const report = simulate(reference(c), c)
    const spike = report.phases.find((p) => p.phase.id === 'spike')!
    const payment = Object.entries(spike.nodes).find(([id]) => id.startsWith('payment-'))![1]

    // The provider is genuinely over its ceiling...
    expect(payment.utilization).toBeGreaterThan(1)
    // ...but the queue in front means nobody's request fails for it.
    expect(payment.backlogRps).toBeGreaterThan(0)
    expect(payment.droppedRps).toBe(0)
    expect(spike.droppedRps).toBe(0)
  })

  it('a provider outage behind a queue is survivable, not an outage', () => {
    const c = challengeById.ecommerce
    const report = simulate(reference(c), c)
    const chaos = report.phases.find((p) => p.phase.id === 'chaos')!
    expect(chaos.servedRps).toBeCloseTo(chaos.offeredRps, 5)
    expect(report.findings.some((f) => f.kind === 'holds' && f.title.includes('does not fail requests'))).toBe(
      true,
    )
  })

  it('latency degrades far more sharply on one instance than on many', () => {
    // Same total capacity, different server counts. This is the Erlang-C
    // shape: concentrating load on fewer, bigger servers queues much worse.
    const c = challengeById.url
    const few = simulate(reference(c, withInstances('service', 2)), c)
    const many = simulate(reference(c, withInstances('service', 22)), c)
    expect(few.stats.p99Ms).toBeGreaterThan(many.stats.p99Ms * 2)
  })

  it('adding instances raises the ceiling and removes the shedding', () => {
    const c = challengeById.url
    const starved = simulate(reference(c, withInstances('service', 1)), c)
    const fed = simulate(reference(c), c)
    expect(starved.stats.dropPct).toBeGreaterThan(0)
    expect(fed.stats.dropPct).toBe(0)
  })

  it('cost scales with the instances you actually asked for', () => {
    const c = challengeById.url
    const small = simulate(reference(c, withInstances('service', 2)), c)
    const big = simulate(reference(c, withInstances('service', 22)), c)
    expect(big.stats.costPerMonth).toBeGreaterThan(small.stats.costPerMonth)
  })
})

describe('content integrity', () => {
  it('every challenge reference uses variants that exist in the kit', () => {
    for (const c of challenges) {
      for (const spec of c.reference.nodes) {
        const item = kitByKind[spec.kind]
        expect(item, `unknown kind ${spec.kind} in ${c.id}`).toBeTruthy()
        if (spec.variant) {
          expect(
            item.variants.map((v) => v.id),
            `${c.id}: ${spec.kind} has no variant "${spec.variant}"`,
          ).toContain(spec.variant)
        }
      }
    }
  })

  it('every reference edge connects two components that are on the board', () => {
    for (const c of challenges) {
      const kinds = new Set(c.reference.nodes.map((n) => n.kind))
      for (const [from, to] of c.reference.edges) {
        expect(kinds, `${c.id}: edge from missing ${from}`).toContain(from)
        expect(kinds, `${c.id}: edge to missing ${to}`).toContain(to)
      }
    }
  })

  it('every kit variant carries at least one real product name', () => {
    for (const item of Object.values(kitByKind)) {
      for (const variant of item.variants) {
        expect(variant.vendors.length, `${item.kind}/${variant.id} has no vendors`).toBeGreaterThan(0)
      }
    }
  })

  it('every kit item has exactly one default variant', () => {
    for (const item of Object.values(kitByKind)) {
      const defaults = item.variants.filter((v) => v.isDefault)
      expect(defaults.length, `${item.kind} has ${defaults.length} defaults`).toBe(1)
    }
  })
})
