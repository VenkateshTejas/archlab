import type { Capability, KitItem, KitVariant, SimKind } from './types'

// ──────────────────────────────────────────────────────────────────────────
// The build kit — the components you can place on the simulator board.
//
// Two things are authored here and nowhere else:
//
//  1. NUMBERS. Capacity, latency and cost per instance. These are
//     order-of-magnitude figures, not benchmarks. They are chosen so the
//     *relationships* a learner needs are true: a cache is ~20x the throughput
//     of a SQL primary at a fraction of the latency; one app instance handles
//     thousands, not millions; a payment provider is slow and rate-limited.
//
//  2. VARIANTS. A variant is only listed when it changes something the
//     simulation can see — throughput, latency, cost, a capability, or
//     correctness. "Write-back cache" and "non-idempotent consumer" are not
//     flavour text: they are how a structurally-correct design still loses
//     money. Each variant carries the real products that implement it.
// ──────────────────────────────────────────────────────────────────────────

/** Shorthand so the variant list below stays readable. */
function v(x: KitVariant): KitVariant {
  return x
}

export const kit: KitItem[] = [
  // ── source ──────────────────────────────────────────────────────────────
  {
    kind: 'client',
    name: 'Client',
    category: 'client',
    docId: 'client',
    blurb: 'Where every request starts. Every design needs exactly one.',
    flow: 'source',
    provides: ['entry'],
    capacityRps: 1e9,
    latencyMs: 0,
    costPerMonth: 0,
    scalable: false,
    pros: ['The traffic source — nothing to tune here.'],
    cons: ['You control none of it: never trust its input, and expect retries.'],
    variants: [
      v({
        id: 'web',
        name: 'Web app',
        isDefault: true,
        summary: 'A browser on a decent connection.',
        effect: 'Predictable network, one request per action, easy to debug.',
        tradeoff: 'Cold loads pull a lot of JavaScript before anything renders.',
        vendors: ['React', 'Next.js', 'Vue', 'SvelteKit'],
      }),
      v({
        id: 'mobile',
        name: 'Mobile app',
        summary: 'Phones on flaky networks that retry aggressively.',
        effect: 'Works offline-ish and feels fast, because it retries by itself.',
        tradeoff:
          'Those retries mean the same request arrives twice. Anything that moves money or creates a row has to be safe to receive twice.',
        latencyMs: 12,
        vendors: ['Swift / SwiftUI', 'Kotlin / Jetpack Compose', 'React Native', 'Flutter'],
        hazard: {
          when: ['payment', 'transactions'],
          title: 'Mobile retries will duplicate your writes',
          body:
            'A phone that loses signal mid-request retries without asking. The server sees the same create or charge twice. Unless something downstream deduplicates it — an idempotency key, a unique constraint — you will take the action twice.',
          severity: 'major',
        },
      }),
    ],
  },

  // ── edge ────────────────────────────────────────────────────────────────
  {
    kind: 'cdn',
    name: 'CDN',
    category: 'edge',
    docId: 'cdn',
    blurb: 'Caches near the user. Soaks up static bytes before they reach you.',
    flow: 'cache',
    provides: ['edge-cache'],
    capacityRps: 500_000,
    latencyMs: 15,
    costPerMonth: 250,
    scalable: false,
    hitRate: 0.95,
    pros: [
      'Serves images, video and bundles from a city near the user.',
      'Absorbs traffic spikes before they are your problem.',
    ],
    cons: [
      'Cache invalidation is now yours to get right.',
      'Anything personalised must be marked uncacheable or you leak it to the wrong user.',
    ],
    variants: [
      v({
        id: 'static',
        name: 'Static assets only',
        isDefault: true,
        summary: 'Images, video, JS/CSS. Never caches an API response.',
        effect: 'Takes the heavy bytes off your origin with no correctness risk.',
        tradeoff: 'Dynamic responses still travel all the way to your servers.',
        vendors: ['AWS CloudFront', 'Cloudflare CDN', 'Fastly', 'Akamai', 'Google Cloud CDN'],
      }),
      v({
        id: 'edge-dynamic',
        name: 'Full-page / API edge cache',
        summary: 'Caches rendered pages and GET responses at the edge too.',
        effect: 'Enormous absorption — most reads never reach your origin at all.',
        tradeoff:
          'Users can see content a few seconds stale, and one bad cache key serves one user’s data to another.',
        hitRate: 0.98,
        latencyMs: 12,
        costPerMonth: 420,
        vendors: ['Cloudflare Workers + Cache API', 'Fastly Compute', 'Vercel Edge Network', 'Lambda@Edge'],
        hazard: {
          when: ['strong-read'],
          title: 'Edge-cached reads go stale',
          body:
            'Caching dynamic responses at hundreds of edge locations means a write is invisible until every one of them expires. If a user must immediately see their own change, this is the wrong layer to cache at.',
          severity: 'major',
        },
      }),
    ],
  },

  {
    kind: 'lb',
    name: 'Load Balancer',
    category: 'edge',
    docId: 'lb',
    blurb: 'One front door. Spreads traffic and stops routing to dead servers.',
    flow: 'forward',
    provides: ['balance'],
    capacityRps: 100_000,
    latencyMs: 2,
    costPerMonth: 40,
    scalable: true,
    pros: [
      'Turns one machine into a fleet — this is what horizontal scaling means.',
      'Health checks route around a server that dies, with no human involved.',
    ],
    cons: ['It becomes the single point of failure unless it is itself redundant.'],
    variants: [
      v({
        id: 'l4',
        name: 'Layer 4 (TCP)',
        isDefault: true,
        summary: 'Routes by IP and port. Does not read the request.',
        effect: 'Very high throughput and almost no added latency.',
        tradeoff: 'Cannot route by URL path, header or cookie — so no canary releases.',
        vendors: ['AWS NLB', 'Google Network Load Balancing', 'Azure Load Balancer', 'HAProxy (TCP)', 'IPVS'],
      }),
      v({
        id: 'l7',
        name: 'Layer 7 (HTTP)',
        summary: 'Reads the HTTP request and routes on path, header or cookie.',
        effect:
          'Unlocks path-based routing to different services, canary releases, sticky sessions and TLS termination.',
        tradeoff: 'Parses every request, so lower ceiling and a few more milliseconds.',
        capacityRps: 40_000,
        latencyMs: 5,
        costPerMonth: 70,
        adds: ['l7-routing'],
        vendors: ['AWS ALB', 'Google Cloud Load Balancing (HTTPS)', 'Azure Application Gateway', 'NGINX', 'Envoy', 'Traefik'],
      }),
    ],
  },

  {
    kind: 'gateway',
    name: 'API Gateway',
    category: 'edge',
    docId: 'gateway',
    blurb: 'The policy layer: who are you, and how often may you call?',
    flow: 'forward',
    provides: ['authz'],
    capacityRps: 35_000,
    latencyMs: 6,
    costPerMonth: 180,
    scalable: true,
    pros: [
      'One place for auth, rate limits and request validation instead of in every service.',
      'Gives you a stable public API while services change shape behind it.',
    ],
    cons: ['Another hop on every request, and a tempting place to pile business logic that does not belong there.'],
    variants: [
      v({
        id: 'full',
        name: 'Auth + rate limiting',
        isDefault: true,
        summary: 'Verifies the caller and caps how fast they can call.',
        effect: 'Abusive or runaway clients get rejected cheaply at the edge.',
        tradeoff: 'Rate-limit state is shared across gateway instances — one more thing to run.',
        adds: ['ratelimit'],
        vendors: ['Kong', 'AWS API Gateway', 'Apigee (Google)', 'Azure API Management', 'Envoy Gateway'],
      }),
      v({
        id: 'auth-only',
        name: 'Auth only',
        summary: 'Checks the token. Does not throttle anybody.',
        effect: 'Slightly simpler and slightly faster.',
        tradeoff: 'A single buggy or hostile client can drive your whole fleet into the ground.',
        latencyMs: 4,
        costPerMonth: 120,
        vendors: ['Auth0', 'Okta', 'AWS Cognito', 'Keycloak'],
        hazard: {
          when: 'always',
          title: 'Nothing throttles a runaway client',
          body:
            'Without a rate limit, one client in a retry loop is indistinguishable from a traffic spike. Your capacity gets spent on them, and every other user sees the outage.',
          severity: 'major',
        },
      }),
    ],
  },

  // ── compute ─────────────────────────────────────────────────────────────
  {
    kind: 'service',
    name: 'App Service',
    category: 'compute',
    docId: 'service',
    blurb: 'Your code on the request path. Add instances to add throughput.',
    flow: 'forward',
    provides: ['compute'],
    capacityRps: 4_000,
    latencyMs: 25,
    costPerMonth: 90,
    scalable: true,
    pros: ['The only place your business rules live, so they are enforced once.'],
    cons: ['Each instance is a fixed slice of throughput — capacity is a dial you have to turn.'],
    variants: [
      v({
        id: 'stateless',
        name: 'Stateless',
        isDefault: true,
        summary: 'Keeps nothing in local memory between requests.',
        effect:
          'Any instance can serve any request, so you scale by adding copies and lose nothing when one dies.',
        tradeoff: 'Every bit of state has to live somewhere else — a cache or a database.',
        vendors: ['Kubernetes (EKS / GKE / AKS)', 'AWS ECS Fargate', 'Google Cloud Run', 'Azure Container Apps'],
      }),
      v({
        id: 'sticky',
        name: 'Stateful (sticky sessions)',
        summary: 'Holds session state in memory; users are pinned to one instance.',
        effect: 'Simplest possible session handling — no external store needed.',
        tradeoff:
          'Load arrives unevenly, a restart logs those users out, and autoscaling cannot rebalance what is pinned.',
        capacityRps: 2_800,
        vendors: ['Tomcat + session affinity', 'NGINX ip_hash', 'legacy app servers'],
        hazard: {
          when: 'always',
          title: 'Sticky sessions fight your autoscaler',
          body:
            'Pinning users to an instance means traffic will not spread evenly however many copies you add, and every deploy or crash drops the sessions that lived on that box.',
          severity: 'minor',
        },
      }),
    ],
  },

  {
    kind: 'worker',
    name: 'Worker',
    category: 'compute',
    docId: 'service',
    blurb: 'Does the slow work off the request path, pulling jobs from a queue.',
    flow: 'forward',
    provides: ['async-compute'],
    capacityRps: 2_500,
    latencyMs: 0,
    costPerMonth: 70,
    scalable: true,
    pros: [
      'The user is not waiting for it, so slow work stops being a latency problem.',
      'Scales independently of the request path.',
    ],
    cons: [
      'The result is now eventually consistent — the UI has to cope with "not done yet".',
      'A backlog is invisible unless you watch queue depth.',
    ],
    variants: [
      v({
        id: 'idempotent',
        name: 'Idempotent consumer',
        isDefault: true,
        summary: 'Records the job id it processed, and ignores it the second time.',
        effect:
          'Safe under at-least-once delivery: the same message twice produces one effect.',
        tradeoff: 'Needs a store for processed ids, and a retention window you have to pick.',
        adds: ['idempotent-work'],
        vendors: ['Temporal', 'Celery + result backend', 'Sidekiq (unique jobs)', 'AWS Lambda + SQS'],
      }),
      v({
        id: 'naive',
        name: 'Naive consumer',
        summary: 'Takes a message and does the work. No memory of what it has seen.',
        effect: 'Less code and no extra store.',
        tradeoff:
          'Every mainstream queue delivers at least once. The second delivery does the work again.',
        costPerMonth: 60,
        vendors: ['Celery', 'Sidekiq', 'RabbitMQ consumers'],
        hazard: {
          when: ['payment', 'transactions', 'idempotent-charge'],
          title: 'Duplicate deliveries do the work twice',
          body:
            'At-least-once delivery is the normal case, not the failure case: a consumer that crashes after working but before acknowledging will see the message again. With no dedupe, that is a second charge, a second email, a second row.',
          severity: 'critical',
        },
      }),
    ],
  },

  // ── cache ───────────────────────────────────────────────────────────────
  {
    kind: 'cache',
    name: 'Cache',
    category: 'cache',
    docId: 'cache',
    blurb: 'In-memory key lookups. The single biggest win in a read-heavy system.',
    flow: 'cache',
    provides: ['memory-cache', 'lock'],
    capacityRps: 100_000,
    latencyMs: 1,
    costPerMonth: 160,
    scalable: true,
    hitRate: 0.9,
    pros: [
      'Sub-millisecond reads, and the database stops seeing the repeat traffic.',
      'Atomic operations make it a workable short-lived lock or counter.',
    ],
    cons: [
      'Two copies of the truth — staleness is now a thing you manage.',
      'Lose the cache and every read lands on the database at once (a thundering herd).',
    ],
    variants: [
      v({
        id: 'aside',
        name: 'Cache-aside (lazy)',
        isDefault: true,
        summary: 'Read the cache; on a miss, read the database and store the result.',
        effect: 'Only data anybody asked for is cached, and the database stays the source of truth.',
        tradeoff: 'The first read of anything is slow, and a write must invalidate the key.',
        vendors: ['Redis', 'Valkey', 'Memcached', 'AWS ElastiCache', 'Azure Cache for Redis'],
      }),
      v({
        id: 'write-through',
        name: 'Write-through',
        summary: 'Every write goes to the cache and the database together.',
        effect: 'The cache is never stale, and reads after a write are correct.',
        tradeoff: 'Writes pay both latencies, and you cache data nobody ever reads.',
        hitRate: 0.95,
        latencyMs: 2,
        costPerMonth: 200,
        vendors: ['AWS DynamoDB Accelerator (DAX)', 'Redis write-through', 'Ehcache'],
      }),
      v({
        id: 'write-back',
        name: 'Write-back',
        summary: 'Write to memory, acknowledge immediately, flush to the database later.',
        effect: 'The fastest writes available — the database is off the critical path entirely.',
        tradeoff: 'Acknowledged writes exist only in memory until the flush lands.',
        hitRate: 0.95,
        latencyMs: 1,
        removes: ['lock'],
        vendors: ['Redis write-behind', 'Ehcache write-behind', 'Hazelcast'],
        hazard: {
          when: ['durable', 'transactions', 'payment'],
          title: 'Write-back loses writes you already confirmed',
          body:
            'The user got a success response, but the data is still only in memory. If that node dies before the flush, the write is gone — and you have already told someone their seat was booked or their order was placed.',
          severity: 'critical',
        },
      }),
    ],
  },

  // ── datastores ──────────────────────────────────────────────────────────
  {
    kind: 'sql',
    name: 'SQL Database',
    category: 'datastore',
    docId: 'sqldb',
    blurb: 'Transactions and unique constraints. The place correctness is enforced.',
    flow: 'store',
    provides: ['durable', 'transactions', 'strong-read'],
    capacityRps: 8_000,
    latencyMs: 8,
    costPerMonth: 450,
    scalable: false,
    pros: [
      'A unique constraint is a guarantee nothing in your code can bypass.',
      'Transactions let you change several rows atomically — all of it or none of it.',
    ],
    cons: [
      'One primary accepts all the writes, so write throughput has a ceiling.',
      'Scaling past that ceiling means sharding, and sharding costs you joins.',
    ],
    variants: [
      v({
        id: 'single',
        name: 'Single primary',
        isDefault: true,
        summary: 'One writable database. The honest starting point.',
        effect: 'Full ACID, trivially consistent, nothing to reason about.',
        tradeoff: 'It is one machine: both a throughput ceiling and a single point of failure.',
        vendors: ['PostgreSQL', 'MySQL', 'AWS RDS', 'Google Cloud SQL', 'Azure Database for PostgreSQL'],
        hazard: {
          when: ['durable'],
          title: 'One primary, no failover',
          body:
            'When it goes down, every write in the system goes down with it, and it stays down until a human promotes a replacement.',
          severity: 'major',
        },
      }),
      v({
        id: 'ha',
        name: 'Primary + hot standby',
        summary: 'A synchronously-replicated standby that gets promoted automatically.',
        effect: 'Survives losing the primary with seconds of downtime, not an afternoon.',
        tradeoff: 'Every write waits for the standby to confirm, and you pay for a machine that serves no traffic.',
        latencyMs: 12,
        costPerMonth: 900,
        resilient: true,
        vendors: ['AWS RDS Multi-AZ', 'Amazon Aurora', 'Cloud SQL HA', 'Patroni', 'Azure zone-redundant'],
      }),
      v({
        id: 'sharded',
        name: 'Sharded',
        summary: 'The table is split by key across many independent databases.',
        effect: 'Write throughput scales with machines instead of hitting one primary’s ceiling.',
        tradeoff:
          'A transaction can no longer span shards, cross-shard joins are gone, and picking the wrong shard key is extremely expensive to undo.',
        capacityRps: 60_000,
        latencyMs: 11,
        costPerMonth: 1800,
        adds: ['shard'],
        resilient: true,
        vendors: ['Vitess', 'Citus', 'CockroachDB', 'Google Cloud Spanner', 'PlanetScale', 'YugabyteDB'],
        hazard: {
          when: ['transactions'],
          title: 'Sharding takes away cross-row transactions',
          body:
            'Two rows on two shards cannot be updated atomically by a plain transaction. If your correctness argument was "it is all one transaction", sharding just removed it — you now need the rows to share a shard key, or a saga.',
          severity: 'major',
        },
      }),
    ],
  },

  {
    kind: 'replica',
    name: 'Read Replica',
    category: 'datastore',
    docId: 'replica',
    blurb: 'A copy of the database that serves reads only.',
    flow: 'replica',
    provides: ['read-scale', 'durable'],
    capacityRps: 8_000,
    latencyMs: 9,
    costPerMonth: 320,
    scalable: true,
    pros: [
      'Takes the read load off the primary so it can spend its capacity on writes.',
      'A ready-made failover candidate.',
    ],
    cons: ['Replication lag means a read here can be behind the write that just happened.'],
    variants: [
      v({
        id: 'async',
        name: 'Asynchronous replication',
        isDefault: true,
        summary: 'The primary acknowledges the write, then ships it to replicas.',
        effect: 'Writes stay fast, and you can add replicas freely.',
        tradeoff: 'Replicas run milliseconds-to-seconds behind. A user can fail to see their own write.',
        vendors: ['PostgreSQL streaming replication', 'MySQL read replicas', 'RDS read replicas', 'Aurora replicas'],
        hazard: {
          when: ['strong-read'],
          title: 'Read-your-writes is broken',
          body:
            'A user saves something, the next page reads a replica that has not caught up, and their change appears to have vanished. The usual fix is to route a user’s reads to the primary for a few seconds after they write.',
          severity: 'major',
        },
      }),
      v({
        id: 'sync',
        name: 'Synchronous replication',
        summary: 'The primary waits for the replica before acknowledging a write.',
        effect: 'Replicas are never behind, so any read is correct.',
        tradeoff: 'Every write now pays a network round trip, and a slow replica slows all writes.',
        latencyMs: 9,
        costPerMonth: 380,
        adds: ['strong-read'],
        vendors: ['PostgreSQL synchronous_commit', 'Galera Cluster', 'Google Cloud Spanner', 'CockroachDB'],
      }),
    ],
  },

  {
    kind: 'kv',
    name: 'Key-Value / NoSQL Store',
    category: 'datastore',
    docId: 'nosql',
    blurb: 'Scales writes by adding machines. No joins, enormous throughput.',
    flow: 'store',
    provides: ['durable', 'shard'],
    capacityRps: 25_000,
    latencyMs: 7,
    costPerMonth: 400,
    scalable: true,
    pros: [
      'Throughput grows by adding nodes instead of buying a bigger machine.',
      'Single-key lookups at a scale a relational primary cannot reach.',
    ],
    cons: [
      'No joins and no ad-hoc queries — you design the table around the access pattern.',
      'Multi-key atomicity is limited, so some invariants have to move into your code.',
    ],
    variants: [
      v({
        id: 'eventual',
        name: 'Eventually consistent reads',
        isDefault: true,
        summary: 'Reads may be served by a replica that is slightly behind.',
        effect: 'The cheapest and fastest reads this store offers.',
        tradeoff: 'A read right after a write can return the old value.',
        vendors: ['Amazon DynamoDB', 'Apache Cassandra', 'ScyllaDB', 'MongoDB', 'Azure Cosmos DB'],
        hazard: {
          when: ['strong-read', 'transactions'],
          title: 'Eventually consistent reads can miss the write before them',
          body:
            'If two requests race to claim the same thing, an eventually consistent read is not a safe basis for "is it still available?" — both can read "yes".',
          severity: 'major',
        },
      }),
      v({
        id: 'strong',
        name: 'Strong reads + conditional writes',
        summary: 'Reads see the latest committed write; writes can be made conditional.',
        effect:
          'A conditional write is a compare-and-set: "only if this is still unclaimed". That is enough to make a claim atomic without a lock.',
        tradeoff: 'Roughly double the read cost and a few more milliseconds.',
        latencyMs: 11,
        costPerMonth: 620,
        adds: ['strong-read', 'lock'],
        vendors: ['DynamoDB (consistent read + condition expression)', 'MongoDB (majority read concern)', 'etcd', 'Cloud Spanner'],
      }),
    ],
  },

  {
    kind: 'queue',
    name: 'Message Queue',
    category: 'queue',
    docId: 'queue',
    blurb: 'A buffer between producer and consumer. Turns a spike into a backlog.',
    flow: 'queue',
    provides: ['decouple', 'durable'],
    capacityRps: 150_000,
    latencyMs: 4,
    costPerMonth: 220,
    scalable: true,
    pros: [
      'A spike becomes a queue depth instead of a wall of errors.',
      'Producer and consumer can be deployed, scaled and fail independently.',
    ],
    cons: [
      'Everything downstream becomes eventually consistent.',
      'A silent backlog is a real outage that no error rate will show you.',
    ],
    variants: [
      v({
        id: 'at-least-once',
        name: 'At-least-once delivery',
        isDefault: true,
        summary: 'Every message is delivered. Some are delivered more than once.',
        effect: 'Nothing is ever lost, even when a consumer crashes mid-job.',
        tradeoff: 'Consumers must be idempotent. This is the default of basically every real queue.',
        vendors: ['Apache Kafka', 'AWS SQS (standard)', 'RabbitMQ', 'Google Pub/Sub', 'NATS JetStream'],
      }),
      v({
        id: 'dedupe',
        name: 'Deduplicated / FIFO',
        summary: 'The broker suppresses duplicates within a window, and keeps order.',
        effect: 'Consumers can be simpler, because the duplicate never arrives.',
        tradeoff:
          'An order of magnitude less throughput, and the dedupe window is finite — a retry after it expires still gets through.',
        capacityRps: 3_000,
        latencyMs: 8,
        costPerMonth: 340,
        adds: ['dedupe'],
        vendors: ['AWS SQS FIFO', 'Kafka (idempotent producer + transactions)', 'Google Pub/Sub exactly-once', 'Azure Service Bus'],
      }),
      v({
        id: 'at-most-once',
        name: 'Fire and forget',
        summary: 'Published and forgotten. No acknowledgement, no retry, no disk.',
        effect: 'The fastest and cheapest option, with almost no operational surface.',
        tradeoff: 'A consumer restart loses whatever was in flight, silently.',
        latencyMs: 1,
        costPerMonth: 60,
        removes: ['durable'],
        vendors: ['Redis Pub/Sub', 'NATS core', 'RabbitMQ (no-ack)'],
        hazard: {
          when: ['durable', 'payment', 'transactions'],
          title: 'Fire and forget drops messages on the floor',
          body:
            'With no acknowledgement and no persistence, a consumer restart or a slow subscriber loses messages and nothing anywhere records that it happened. Acceptable for a metrics ping; never for work that had to happen.',
          severity: 'critical',
        },
      }),
    ],
  },

  {
    kind: 'blob',
    name: 'Object Storage',
    category: 'datastore',
    docId: 'objectstore',
    blurb: 'Cheap, effectively unlimited storage for large files.',
    flow: 'store',
    provides: ['durable', 'blob'],
    capacityRps: 15_000,
    latencyMs: 45,
    costPerMonth: 120,
    scalable: true,
    pros: [
      'Pennies per gigabyte with extremely high durability.',
      'Pairs with a CDN so you serve the bytes without touching your servers.',
    ],
    cons: ['High per-object latency and no querying — it is a bucket, not a database.'],
    variants: [
      v({
        id: 'presigned',
        name: 'Direct upload (presigned URL)',
        isDefault: true,
        summary: 'Your service hands back a signed URL; the client uploads straight to storage.',
        effect: 'Gigabytes never touch your servers, so uploads cost you almost no capacity.',
        tradeoff: 'You find out the upload happened via a callback, so the record is briefly ahead of the file.',
        adds: ['direct-upload'],
        vendors: ['AWS S3 presigned URLs', 'Google Cloud Storage signed URLs', 'Azure Blob SAS', 'Cloudflare R2'],
      }),
      v({
        id: 'proxy',
        name: 'Upload through the service',
        summary: 'The file is posted to your API, which forwards it to storage.',
        effect: 'Simpler, and you can validate or transform the file inline.',
        tradeoff: 'Every byte crosses your fleet twice and ties up a request slot for the whole upload.',
        latencyMs: 90,
        vendors: ['AWS S3', 'Google Cloud Storage', 'Azure Blob Storage', 'MinIO'],
        hazard: {
          when: 'always',
          title: 'Uploads are eating your request capacity',
          body:
            'An app instance that is streaming a 40MB video is not serving anybody else. Proxying uploads turns a storage problem into a compute problem, and it shows up as unrelated endpoints getting slow.',
          severity: 'major',
        },
      }),
    ],
  },

  {
    kind: 'search',
    name: 'Search Index',
    category: 'datastore',
    docId: 'searchindex',
    blurb: 'Text and faceted search — the query your database is bad at.',
    flow: 'store',
    provides: ['search'],
    capacityRps: 8_000,
    latencyMs: 22,
    costPerMonth: 420,
    scalable: true,
    pros: ['Full-text, typo tolerance and facets that a relational LIKE query cannot do at scale.'],
    cons: ['A second copy of your data that can drift out of sync, and it is not a source of truth.'],
    variants: [
      v({
        id: 'async-index',
        name: 'Indexed asynchronously',
        isDefault: true,
        summary: 'Writes go to the database; the index is updated after the fact.',
        effect: 'Writes stay fast and an index outage never blocks a write.',
        tradeoff: 'New content is unsearchable for a few seconds.',
        vendors: ['Elasticsearch', 'OpenSearch', 'Algolia', 'Typesense', 'Meilisearch'],
      }),
      v({
        id: 'sync-index',
        name: 'Indexed on write',
        summary: 'The write is not finished until the index is updated.',
        effect: 'Anything created is immediately findable.',
        tradeoff: 'Write latency now includes the index, and an index outage takes writes down with it.',
        latencyMs: 30,
        costPerMonth: 480,
        vendors: ['PostgreSQL full-text (tsvector)', 'Elasticsearch (refresh on write)'],
      }),
    ],
  },

  {
    kind: 'realtime',
    name: 'Realtime / Push',
    category: 'compute',
    docId: 'realtime',
    blurb: 'Server-to-client delivery for live odds, chat and notifications.',
    flow: 'forward',
    provides: ['push'],
    capacityRps: 12_000,
    latencyMs: 3,
    costPerMonth: 140,
    scalable: true,
    pros: ['Updates arrive the moment they happen instead of on the next poll.'],
    cons: ['Long-lived connections are stateful — reconnection, backpressure and fan-out are all yours now.'],
    variants: [
      v({
        id: 'websocket',
        name: 'WebSocket',
        isDefault: true,
        summary: 'A persistent two-way connection per client.',
        effect: 'Lowest-latency delivery, and the client can talk back on the same socket.',
        tradeoff: 'Every connection is state on a server, so a deploy means reconnect storms.',
        vendors: ['Socket.IO', 'AWS API Gateway WebSockets', 'Pusher', 'Ably', 'Phoenix Channels', 'Centrifugo'],
      }),
      v({
        id: 'sse',
        name: 'Server-sent events',
        summary: 'A one-way stream over plain HTTP.',
        effect: 'Much simpler: it is just HTTP, so proxies and CDNs understand it, and it reconnects itself.',
        tradeoff: 'Server to client only — the client needs a normal request to send anything.',
        capacityRps: 18_000,
        costPerMonth: 90,
        vendors: ['Plain HTTP SSE', 'NGINX', 'Cloudflare'],
      }),
      v({
        id: 'polling',
        name: 'Client polling',
        summary: 'The client asks "anything new?" every few seconds.',
        effect: 'Nothing to operate — it is an ordinary endpoint.',
        tradeoff: 'Most polls return nothing, so you pay full request cost for an empty answer.',
        capacityRps: 6_000,
        latencyMs: 18,
        costPerMonth: 60,
        removes: ['push'],
        vendors: ['Plain HTTP', 'long polling'],
        hazard: {
          when: ['push'],
          title: 'Polling multiplies your read traffic',
          body:
            'A million clients asking every five seconds is 200,000 requests per second whether or not anything changed — and the update still arrives up to five seconds late.',
          severity: 'major',
        },
      }),
    ],
  },

  {
    kind: 'payment',
    name: 'Payment Provider',
    category: 'external',
    blurb: 'Somebody else’s system, and the slowest thing you call.',
    flow: 'store',
    provides: ['payment'],
    capacityRps: 1_000,
    latencyMs: 320,
    costPerMonth: 0,
    scalable: false,
    pros: ['You never store card numbers, which removes most of your compliance burden.'],
    cons: [
      'Slow, rate-limited and occasionally down, and none of that is under your control.',
      'Its failure modes are now in your critical path, so calls must be retryable and safe to repeat.',
    ],
    variants: [
      v({
        id: 'idempotency-key',
        name: 'Charge with an idempotency key',
        isDefault: true,
        summary: 'Every charge carries a client-generated key the provider remembers.',
        effect: 'A retried charge returns the original result instead of taking the money again.',
        tradeoff: 'You must generate the key before the first attempt and reuse it on every retry.',
        adds: ['idempotent-charge'],
        vendors: ['Stripe (Idempotency-Key)', 'Adyen', 'Braintree', 'PayPal'],
      }),
      v({
        id: 'plain',
        name: 'Plain charge call',
        summary: 'Post the amount and hope the response comes back.',
        effect: 'One less field to manage.',
        tradeoff: 'A timeout is ambiguous: you cannot tell whether the money moved.',
        vendors: ['Stripe', 'Adyen', 'Braintree'],
        hazard: {
          when: ['payment'],
          title: 'A retry charges the customer twice',
          body:
            'Payment calls time out, and a timeout tells you nothing about whether the charge succeeded. Retry without an idempotency key and you take the money again; do not retry and you lose the order. The key is the only way out.',
          severity: 'critical',
        },
      }),
    ],
  },

  {
    kind: 'observability',
    name: 'Observability',
    category: 'external',
    docId: 'observability',
    blurb: 'Metrics, logs and traces. Off the request path, but you are blind without it.',
    flow: 'sink',
    provides: ['telemetry'],
    capacityRps: 1e9,
    latencyMs: 0,
    costPerMonth: 200,
    scalable: false,
    offPath: true,
    pros: [
      'Turns "the site feels slow" into "the p99 on this call tripled at 14:05".',
      'A queue backlog or a cache that stopped hitting is invisible without it.',
    ],
    cons: ['Costs real money at volume, and sampling decisions are easy to get wrong.'],
    variants: [
      v({
        id: 'metrics-logs',
        name: 'Metrics + logs',
        isDefault: true,
        summary: 'Dashboards, alerts and searchable logs.',
        effect: 'You find out there is a problem, and roughly where it is.',
        tradeoff: 'Across many services, stitching one slow request together is manual work.',
        vendors: ['Prometheus + Grafana', 'Datadog', 'AWS CloudWatch', 'Azure Monitor', 'Google Cloud Observability'],
      }),
      v({
        id: 'tracing',
        name: 'Distributed tracing',
        summary: 'One trace id follows a request through every service it touches.',
        effect: 'You see exactly which hop spent the time, instead of guessing.',
        tradeoff: 'More instrumentation to maintain, and noticeably more expensive at full sampling.',
        costPerMonth: 450,
        vendors: ['OpenTelemetry', 'Jaeger', 'Honeycomb', 'Datadog APM', 'Grafana Tempo'],
      }),
    ],
  },
]

export const kitByKind: Record<SimKind, KitItem> = Object.fromEntries(
  kit.map((k) => [k.kind, k]),
) as Record<SimKind, KitItem>

/** The variant a component starts on. */
export function defaultVariant(kind: SimKind): string {
  const item = kitByKind[kind]
  return (item.variants.find((x) => x.isDefault) ?? item.variants[0]).id
}

export function getVariant(kind: SimKind, variantId: string): KitVariant {
  const item = kitByKind[kind]
  return item.variants.find((x) => x.id === variantId) ?? item.variants[0]
}

/** Base spec with the selected variant's overrides folded in. */
export function resolved(kind: SimKind, variantId: string) {
  const item = kitByKind[kind]
  const vr = getVariant(kind, variantId)
  const provides = new Set<Capability>(item.provides)
  for (const c of vr.adds ?? []) provides.add(c)
  for (const c of vr.removes ?? []) provides.delete(c)
  return {
    item,
    variant: vr,
    provides,
    capacityRps: vr.capacityRps ?? item.capacityRps,
    latencyMs: vr.latencyMs ?? item.latencyMs,
    costPerMonth: vr.costPerMonth ?? item.costPerMonth,
    hitRate: vr.hitRate ?? item.hitRate ?? 0,
  }
}
