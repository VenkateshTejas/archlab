import { ecommerce } from '../data/ecommerce'
import { socialMedia } from '../data/socialMedia'
import { ticketing } from '../data/ticketing'
import { urlShortener } from '../data/urlShortener'
import type { Challenge } from './types'

// ──────────────────────────────────────────────────────────────────────────
// The challenges you build against.
//
// Each one mirrors a curated ArchLab architecture, so a learner can build it
// blind, run it, and then go read the reference design for the same problem.
// The `checks` are the hand-written judgement: they are written against
// *capabilities*, not component names, so "somewhere to make a claim atomic"
// is satisfied by a SQL transaction OR a conditional write — but deliberately
// not by a lock in a cache, which can expire mid-operation. That distinction
// is exactly the judgement an interview is probing.
// ──────────────────────────────────────────────────────────────────────────

export const challenges: Challenge[] = [
  // ════════════════════════════════════════════════════════════════════════
  {
    id: 'url',
    name: 'URL Shortener',
    accent: urlShortener.accent,
    tagline: 'Mostly reads. Then one link hits the front page.',
    brief:
      'Short links in, redirects out. Creating a link is rare; following one is constant — roughly a hundred clicks for every link made. Build something that turns a short code back into a URL in under 100ms, and does not fall over when a single link goes viral.',
    theHardPart:
      'The traffic is wildly skewed. Almost all of it is the same handful of hot codes being read over and over, and a database is the wrong place to answer that question ten thousand times a second.',
    requirements: [
      'Follow a short link in under 100ms, worldwide',
      'A short code maps to exactly one URL, forever',
      'A link you just created must work the instant you click it',
      'Survive a single link taking six times the normal traffic',
    ],
    traffic: {
      readRps: 12_000,
      writeRps: 120,
      cacheability: 0.95,
      staticShare: 0,
      p99BudgetMs: 100,
    },
    sensitivities: ['durable', 'strong-read'],
    phases: [
      { id: 'warmup', name: 'Warm-up', caption: 'A trickle of traffic while things start up.', load: 0.1 },
      { id: 'normal', name: 'Normal load', caption: 'An ordinary Tuesday. 12,000 redirects a second.', load: 1 },
      {
        id: 'spike',
        name: 'It goes viral',
        caption: 'One link hits the front page. 6x traffic, nearly all on the same key.',
        load: 6,
      },
      {
        id: 'chaos',
        name: 'The cache dies',
        caption: 'Your cache node restarts at the worst possible moment.',
        load: 6,
        kill: 'cache',
      },
    ],
    checks: [
      {
        id: 'compute',
        must: 'Something runs your code',
        severity: 'critical',
        test: (g) => g.provides('compute'),
        pass: 'Requests reach an app service that can actually answer them.',
        fail: 'Nothing on the board runs application logic, so no request can be answered at all.',
      },
      {
        id: 'durable',
        must: 'The code → URL mapping survives a restart',
        severity: 'critical',
        test: (g) => g.provides('durable'),
        pass: 'There is a durable source of truth behind the cache, so a restart does not lose links.',
        fail:
          'Every link you create lives only in memory. One restart and every short link in the system is a 404 — permanently.',
      },
      {
        id: 'balance',
        must: 'Traffic does not depend on one app server',
        severity: 'major',
        test: (g) => g.provides('balance'),
        pass: 'A load balancer spreads requests and routes around an instance that dies.',
        fail:
          'With no load balancer there is one server behind one address. You cannot add capacity, and when it dies the whole service dies with it.',
      },
      {
        id: 'cache',
        must: 'Repeat reads do not reach the database',
        severity: 'major',
        test: (g) => g.provides('memory-cache') || g.provides('edge-cache'),
        pass:
          'Hot codes are answered from memory, so the viral link costs you one database read instead of a quarter of a million.',
        fail:
          'Every single click becomes a database read. 95% of this traffic is the same few keys, and you are paying full price for each one — this is the single biggest win in the design, left on the table.',
      },
      {
        id: 'ryw',
        must: 'A link you just made works the instant you click it',
        severity: 'major',
        test: (g) => !g.has('replica') || g.provides('strong-read'),
        pass: 'Reads are served from somewhere that cannot be behind the write that just happened.',
        fail:
          'Reads go to an asynchronous replica. Create a link, click it immediately, and you can get a 404 for a link that definitely exists — the worst possible first impression.',
      },
      {
        id: 'redundant-cache',
        must: 'Losing the cache does not take the system down',
        severity: 'minor',
        test: (g) => !g.has('cache') || g.count('cache') > 1,
        pass: 'More than one cache node, so losing one does not send every read to the database at once.',
        fail:
          'A single cache node is a single point of collapse: when it restarts, 100% of reads land on the database in the same second — a thundering herd.',
      },
    ],
    reference: {
      nodes: [
        { kind: 'client' },
        { kind: 'lb', variant: 'l4', instances: 2 },
        { kind: 'service', variant: 'stateless', instances: 22 },
        { kind: 'cache', variant: 'aside', instances: 2 },
        { kind: 'kv', variant: 'strong', instances: 2 },
        { kind: 'observability' },
      ],
      edges: [
        ['client', 'lb'],
        ['lb', 'service'],
        ['service', 'cache'],
        ['service', 'kv'],
        ['service', 'observability'],
      ],
      note:
        'Five pieces, and the whole design turns on one of them. Reads outnumber writes a hundred to one and they repeat, so a cache in front of the store converts a viral link from a database emergency into a non-event. The store is a key-value store because the access pattern is a single-key lookup — there is nothing to join. Strong reads are chosen deliberately: a link must work the moment it is created.',
    },
    lesson: {
      title: 'Find the skew, then cache it',
      body:
        'Traffic is almost never uniform. In a shortener, a tiny number of codes carry nearly all the clicks — which means a cache with a 95% hit rate removes 95% of the load, not 5%. The whole design is downstream of noticing that. The second lesson is quieter: the cache is a performance choice, never a correctness one. The durable store behind it is what guarantees a code is never handed out twice.',
    },
  },

  // ════════════════════════════════════════════════════════════════════════
  {
    id: 'ticketing',
    name: 'Ticket Drop',
    accent: ticketing.accent,
    tagline: '50,000 people, 2,000 seats, one moment.',
    brief:
      'Tickets go on sale at 10:00. Tens of thousands of people are already holding the page, and they all click at the same second. Sell every seat exactly once, tell everyone else honestly that it is gone, and do not fall over while doing it.',
    theHardPart:
      'Two people clicking the same seat in the same millisecond must not both get it. "Check if it is free, then take it" is two steps, and the gap between them is where the double-sell lives.',
    requirements: [
      'A seat is sold to exactly one person — never two',
      'Survive 20x normal traffic in a single second',
      'Tell a user whether they got the seat within 2 seconds',
      'Losing a database node must not lose confirmed bookings',
    ],
    traffic: {
      readRps: 2_000,
      writeRps: 150,
      cacheability: 0.8,
      staticShare: 0.25,
      p99BudgetMs: 2_000,
    },
    // Deliberately NOT strong-read: a seat map that is a second stale is fine,
    // because the claim itself is atomic at the primary. That is the design.
    sensitivities: ['durable', 'transactions'],
    phases: [
      { id: 'warmup', name: 'Doors closed', caption: 'People are on the page, nobody can buy yet.', load: 0.05 },
      { id: 'normal', name: 'Browsing', caption: 'Steady traffic reading the seat map.', load: 1 },
      {
        id: 'spike',
        name: 'On sale, 10:00:00',
        caption: 'Everyone clicks at once. 20x traffic, almost all of it writes.',
        load: 20,
      },
      {
        id: 'chaos',
        name: 'The primary fails',
        caption: 'The database primary goes down mid-sale.',
        load: 20,
        kill: 'sql',
      },
    ],
    checks: [
      {
        id: 'compute',
        must: 'Something runs your code',
        severity: 'critical',
        test: (g) => g.provides('compute'),
        pass: 'Requests reach an app service that can answer them.',
        fail: 'Nothing on the board runs application logic, so no booking can be made.',
      },
      {
        id: 'atomic',
        must: 'Claiming a seat is a single atomic step, in the durable store',
        severity: 'critical',
        // Deliberately NOT satisfied by a lock in a cache. A Redis lock is a
        // performance optimisation, not a correctness guarantee: it can expire
        // mid-operation, and it is not the thing that holds the seat.
        test: (g) => g.provides('transactions') || g.variant('kv', 'strong'),
        pass:
          'The claim lands as one indivisible operation on the durable store — a transaction with a unique constraint, or a conditional write that only succeeds if the seat is still free. That single guarantee is the whole correctness argument for this system.',
        fail:
          'Nothing in this design can claim a seat atomically where it counts. Two requests read "available" in the same millisecond, both write "sold", and two people arrive holding seat 14A. Note that a lock in a cache does not fix this: it can expire while you are still working, and it is not what actually holds the seat — the guarantee has to live in the store that owns the row.',
      },
      {
        id: 'durable',
        must: 'A confirmed booking survives a restart',
        severity: 'critical',
        test: (g) => g.provides('durable'),
        pass: 'Bookings land in a durable store, so a crash does not un-sell a seat someone paid for.',
        fail: 'Bookings exist only in memory. A restart silently releases seats people believe they own.',
      },
      {
        id: 'spike',
        must: 'The drop does not take the site down',
        severity: 'major',
        test: (g) => g.provides('decouple') || g.provides('ratelimit'),
        pass:
          'A queue or a rate limit stands between the crowd and your fleet, so the spike becomes a line people wait in rather than a wall of errors.',
        fail:
          'Twenty times the traffic arrives with nothing to absorb it. Every component saturates at the same instant and most users get an error page instead of either a ticket or an honest "sold out".',
      },
      {
        id: 'reads',
        must: 'Browsing does not compete with buying',
        severity: 'major',
        test: (g) => g.provides('memory-cache') || g.provides('read-scale') || g.provides('edge-cache'),
        pass: 'Seat-map reads are served away from the primary, leaving its capacity for the writes that matter.',
        fail:
          'Every seat-map refresh costs the same database that is trying to process bookings. The reads are the easy traffic; letting them crowd out the writes is a self-inflicted outage.',
      },
      {
        id: 'failover',
        must: 'Losing a database node does not stop the sale',
        severity: 'major',
        test: (g) => g.variant('sql', 'ha') || g.variant('sql', 'sharded') || g.count('kv') > 1,
        pass: 'The write path has a standby or is spread across nodes, so one failure is a blip rather than the end of the sale.',
        fail:
          'The write path is one machine with no automatic failover. When it goes, the sale stops and stays stopped until a human intervenes — during the one hour of the year it matters.',
      },
    ],
    reference: {
      nodes: [
        { kind: 'client' },
        { kind: 'cdn', variant: 'static' },
        { kind: 'lb', variant: 'l7', instances: 2 },
        { kind: 'gateway', variant: 'full', instances: 2 },
        { kind: 'service', variant: 'stateless', instances: 12 },
        { kind: 'cache', variant: 'aside', instances: 2 },
        { kind: 'replica', variant: 'async', instances: 2 },
        { kind: 'sql', variant: 'ha' },
        { kind: 'queue', variant: 'at-least-once' },
        { kind: 'worker', variant: 'idempotent', instances: 4 },
        { kind: 'observability' },
      ],
      edges: [
        ['client', 'cdn'],
        ['client', 'lb'],
        ['lb', 'gateway'],
        ['gateway', 'service'],
        ['service', 'cache'],
        ['service', 'replica'],
        ['service', 'sql'],
        ['service', 'queue'],
        ['queue', 'worker'],
        ['worker', 'sql'],
        ['service', 'observability'],
      ],
      note:
        'The seat claim itself is one database write guarded by a unique constraint — that single line is the correctness argument for the entire system, and nothing else in the design is allowed to weaken it. Everything around it exists to keep that database free to do its job: a CDN and a cache take the seat-map reads away, a rate-limiting gateway sheds abusive traffic cheaply, read replicas carry the browsing traffic, and a queue moves confirmation emails and payment capture off the request path. The database runs with a hot standby because a sale that stops is a sale that is over.',
    },
    lesson: {
      title: 'Push uniqueness down to the layer nothing can bypass',
      body:
        'You cannot make "check then set" safe by being careful in application code — there is always a gap between the two steps, and at a ticket drop something will land in it. The fix is to stop doing it in two steps: a unique constraint, a transaction, or a conditional write makes the claim atomic at a layer no code path can route around. Everything else here — the cache, the CDN, the queue — is capacity work. The correctness comes from one guarantee placed as low as it will go.',
    },
  },

  // ════════════════════════════════════════════════════════════════════════
  {
    id: 'social',
    name: 'Social Feed',
    accent: socialMedia.accent,
    tagline: 'Reads crush writes. Then a celebrity posts.',
    brief:
      'A personalised feed for millions of people. Posting is rare; scrolling is constant. Each feed has to assemble posts from everyone a user follows, with images, fast enough that the scroll never stutters.',
    theHardPart:
      'Building a feed on demand means querying every account a user follows, every time they pull to refresh. At this read volume that work has to happen somewhere other than the read path.',
    requirements: [
      'A feed loads in under 300ms',
      'Reads outnumber writes roughly 100:1 — design for the read',
      'Media must not be served by your application servers',
      'One account with 50 million followers must not stall everyone else',
    ],
    traffic: {
      readRps: 50_000,
      writeRps: 500,
      cacheability: 0.85,
      staticShare: 0.6,
      p99BudgetMs: 300,
    },
    sensitivities: ['durable', 'push'],
    phases: [
      { id: 'warmup', name: 'Warm-up', caption: 'Early morning. Traffic is light.', load: 0.1 },
      { id: 'normal', name: 'Normal load', caption: '50,000 feed reads a second.', load: 1 },
      {
        id: 'spike',
        name: 'A celebrity posts',
        caption: '5x traffic, and a single fan-out to 50 million followers.',
        load: 5,
      },
      {
        id: 'chaos',
        name: 'A storage node fails',
        caption: 'Part of the feed store drops out mid-spike.',
        load: 5,
        kill: 'kv',
      },
    ],
    checks: [
      {
        id: 'compute',
        must: 'Something runs your code',
        severity: 'critical',
        test: (g) => g.provides('compute'),
        pass: 'Requests reach an app service that can answer them.',
        fail: 'Nothing on the board runs application logic, so no feed can be built.',
      },
      {
        id: 'durable',
        must: 'Posts survive a restart',
        severity: 'critical',
        test: (g) => g.provides('durable'),
        pass: 'Posts land in a durable store that is the source of truth for the feed.',
        fail: 'Posts exist only in memory — a restart deletes everything anybody wrote.',
      },
      {
        id: 'precompute',
        must: 'A feed read does not rebuild the feed from scratch',
        severity: 'critical',
        test: (g) => g.provides('memory-cache') || g.provides('decouple'),
        pass:
          'Feeds are either cached or precomputed by fan-out, so a read is a lookup rather than a query across everyone the user follows.',
        fail:
          'Every pull-to-refresh assembles the feed live. At 50,000 reads a second that is a fan-in query per request, and the store will never keep up — this is the defining decision of the whole design and it is missing.',
      },
      {
        id: 'fanout',
        must: 'Posting does not wait for fan-out',
        severity: 'critical',
        test: (g) => g.provides('decouple') && g.provides('async-compute'),
        pass:
          'A post is written, acknowledged, and fanned out by workers afterwards — so the person posting waits on one write, not fifty million.',
        fail:
          'Fan-out has nowhere to happen off the request path. Either posting blocks while millions of feeds are updated, or feeds are built on read and the read path pays instead. Both are the same mistake in different clothes.',
      },
      {
        id: 'media',
        must: 'Images are not served by your app servers',
        severity: 'major',
        test: (g) => g.provides('blob') && g.provides('edge-cache'),
        pass: 'Media lives in object storage and is served from the edge, so the heavy bytes never touch your fleet.',
        fail:
          'With no object storage behind a CDN, image bytes travel through your application servers. 60% of this traffic is media — you are spending expensive compute capacity to move files.',
      },
      {
        id: 'dupes',
        must: 'A duplicate job does not double-post',
        severity: 'major',
        test: (g) => !g.has('queue') || g.provides('idempotent-work') || g.provides('dedupe'),
        pass: 'Fan-out workers are safe to run twice, which is the normal case with at-least-once delivery.',
        fail:
          'Your queue delivers at least once and your consumer has no memory of what it has done. A redelivered fan-out job writes the same post into feeds a second time.',
      },
      {
        id: 'readscale',
        must: 'Read capacity scales independently',
        severity: 'minor',
        test: (g) => g.provides('read-scale') || g.provides('shard') || g.count('cache') > 1,
        pass: 'Read capacity can be added without touching the write path.',
        fail: 'All reads land on the same node that takes the writes, so you cannot scale one without the other.',
      },
    ],
    reference: {
      nodes: [
        { kind: 'client' },
        { kind: 'cdn', variant: 'static' },
        { kind: 'blob', variant: 'presigned' },
        { kind: 'lb', variant: 'l4', instances: 2 },
        { kind: 'gateway', variant: 'full', instances: 4 },
        { kind: 'service', variant: 'stateless', instances: 32 },
        { kind: 'cache', variant: 'aside', instances: 4 },
        { kind: 'kv', variant: 'eventual', instances: 4 },
        { kind: 'queue', variant: 'at-least-once', instances: 2 },
        { kind: 'worker', variant: 'idempotent', instances: 8 },
        { kind: 'observability' },
      ],
      edges: [
        ['client', 'cdn'],
        ['cdn', 'blob'],
        ['client', 'lb'],
        ['lb', 'gateway'],
        ['gateway', 'service'],
        ['service', 'cache'],
        ['service', 'kv'],
        ['service', 'queue'],
        ['queue', 'worker'],
        ['worker', 'kv'],
        ['service', 'observability'],
      ],
      note:
        'The shape follows from one number: reads beat writes a hundred to one. So the expensive work — figuring out what belongs in a feed — is moved to write time, where it happens five hundred times a second instead of fifty thousand. A post is written, acknowledged immediately, and fanned out by workers into per-user feed lists that a read can simply fetch. Media never enters this path at all: clients upload straight to object storage and read it back through a CDN. The one deliberate exception is the celebrity account, whose posts are not fanned out but merged in at read time — fan-out is only cheap when the follower count is.',
    },
    lesson: {
      title: 'Move work to the side of the ratio that happens least',
      body:
        'When reads outnumber writes a hundred to one, every unit of work you move from read time to write time gets a hundredfold discount. That is the entire argument for fan-out-on-write, and it is why the feed is precomputed rather than queried. The catch is that the ratio is not uniform: an account with fifty million followers makes a single write as expensive as fifty million, which is why real systems fan out most accounts and merge the famous ones in on read. The pattern is not "always precompute" — it is "find the ratio, then put the work on the cheap side of it, and handle the tail separately".',
    },
  },

  // ════════════════════════════════════════════════════════════════════════
  {
    id: 'ecommerce',
    name: 'Checkout',
    accent: ecommerce.accent,
    tagline: 'Never oversell. Never double-charge. Especially on a retry.',
    brief:
      'A customer hits Place Order. You must reserve stock, charge a card through a provider you do not control, and create an order — and the network will time out somewhere in the middle of that at least once a day.',
    theHardPart:
      'A timeout is not a failure, it is an unknown. You cannot tell whether the charge went through, so a naive retry takes the money twice and no retry at all loses the order.',
    requirements: [
      'Never charge a customer twice for one order',
      'Never sell stock you do not have',
      'An order survives the payment provider being slow or down',
      'Handle a 6x flash-sale spike without dropping orders',
    ],
    traffic: {
      readRps: 4_000,
      writeRps: 400,
      cacheability: 0.7,
      staticShare: 0.3,
      p99BudgetMs: 500,
    },
    sensitivities: ['durable', 'transactions', 'payment', 'idempotent-charge'],
    phases: [
      { id: 'warmup', name: 'Warm-up', caption: 'Quiet browsing before the sale.', load: 0.1 },
      { id: 'normal', name: 'Normal load', caption: 'Steady checkout traffic.', load: 1 },
      { id: 'spike', name: 'Flash sale', caption: '6x traffic, and the write share climbs.', load: 6 },
      {
        id: 'chaos',
        name: 'The payment provider degrades',
        caption: 'Charges start timing out. Clients retry.',
        load: 6,
        kill: 'payment',
      },
    ],
    checks: [
      {
        id: 'compute',
        must: 'Something runs your code',
        severity: 'critical',
        test: (g) => g.provides('compute'),
        pass: 'Requests reach an app service that can answer them.',
        fail: 'Nothing on the board runs application logic, so no order can be placed.',
      },
      {
        id: 'idempotent-charge',
        must: 'A retried checkout does not charge twice',
        severity: 'critical',
        test: (g) => g.provides('idempotent-charge') || g.provides('dedupe'),
        pass:
          'Charges carry an idempotency key, so the retry after a timeout returns the original result instead of taking the money again.',
        fail:
          'Nothing makes a repeated charge safe. The provider times out, the client retries, and the customer is billed twice — the single most expensive bug this system can have, and it happens on an ordinary bad network day.',
      },
      {
        id: 'oversell',
        must: 'Stock cannot be sold twice',
        severity: 'critical',
        test: (g) => g.provides('transactions') || g.variant('kv', 'strong'),
        pass:
          'Reserving stock is one atomic operation against the durable store, so two simultaneous orders for the last item cannot both succeed.',
        fail:
          'Checking stock and decrementing it are two separate steps with a gap between them. Under a flash sale, two orders read "1 left" and both proceed — you have sold something you do not have. A lock in a cache is not the answer either: it can expire mid-operation. The guarantee belongs in the store that owns the stock count.',
      },
      {
        id: 'durable',
        must: 'A placed order survives a restart',
        severity: 'critical',
        test: (g) => g.provides('durable'),
        pass: 'Orders are written to a durable store before anything is confirmed to the customer.',
        fail: 'Orders exist only in memory. A restart loses orders you have already taken money for.',
      },
      {
        id: 'decouple',
        must: 'A slow payment provider does not fail the order',
        severity: 'major',
        test: (g) => g.provides('decouple'),
        pass:
          'The order is recorded first and the charge is attempted off the request path, so a provider outage becomes a delay rather than a lost sale.',
        fail:
          'The checkout request calls the payment provider inline. When the provider slows to 10 seconds, every checkout slot in your fleet is held open waiting for it, and the rest of the site goes down with it.',
      },
      {
        id: 'idempotent-worker',
        must: 'A job that arrives twice is only done once',
        severity: 'critical',
        test: (g) => !g.has('queue') || g.provides('idempotent-work') || g.provides('dedupe'),
        pass: 'Workers record what they have processed, so an at-least-once redelivery does not repeat the work.',
        fail:
          'Your queue delivers at least once and your workers have no memory. A consumer that crashes after charging the card but before acknowledging will charge it again on redelivery.',
      },
      {
        id: 'telemetry',
        must: 'You can see an order that got stuck',
        severity: 'minor',
        test: (g) => g.provides('telemetry'),
        pass: 'Metrics and logs make a backlog or a stalled order visible before customers report it.',
        fail:
          'With no observability, an order stuck between "charged" and "confirmed" is invisible. You find out from a support ticket.',
      },
    ],
    reference: {
      nodes: [
        { kind: 'client' },
        { kind: 'cdn', variant: 'static' },
        { kind: 'lb', variant: 'l7', instances: 2 },
        { kind: 'gateway', variant: 'full', instances: 2 },
        { kind: 'service', variant: 'stateless', instances: 8 },
        { kind: 'cache', variant: 'aside', instances: 2 },
        { kind: 'replica', variant: 'async', instances: 2 },
        { kind: 'sql', variant: 'ha' },
        { kind: 'queue', variant: 'at-least-once' },
        { kind: 'worker', variant: 'idempotent', instances: 6 },
        { kind: 'payment', variant: 'idempotency-key' },
        { kind: 'observability', variant: 'tracing' },
      ],
      edges: [
        ['client', 'cdn'],
        ['client', 'lb'],
        ['lb', 'gateway'],
        ['gateway', 'service'],
        ['service', 'cache'],
        ['service', 'replica'],
        ['service', 'sql'],
        ['service', 'queue'],
        ['queue', 'worker'],
        ['worker', 'payment'],
        ['worker', 'sql'],
        ['service', 'observability'],
      ],
      note:
        'Checkout is split in two on purpose. The synchronous half does only what must be atomic and fast: reserve the stock inside a transaction and record the order as pending. The slow, failure-prone half — talking to a payment provider you do not control — happens behind a queue, where a retry is free and a provider outage is a backlog instead of an outage. Browsing reads go to replicas so the primary spends its capacity on the writes that must be atomic. Three separate things make a duplicate safe: an idempotency key on the charge, an idempotent worker, and a unique constraint on the order. That redundancy is deliberate, because each one covers a different retry.',
    },
    lesson: {
      title: 'A timeout is an unknown, so make every step safe to repeat',
      body:
        'The hard failure in a checkout is not an error — an error you can handle. It is a timeout, where you genuinely do not know whether the money moved. There is no clever way to find out in the moment, so the only workable answer is to make the operation safe to repeat: attach a key the provider remembers, so the second attempt returns the first attempt’s result rather than doing it again. Then put every unreliable step behind a queue, where retrying is the normal path and not an emergency. Idempotency is not a defensive extra here — it is what makes retrying legal at all.',
    },
  },
]

export const challengeById = Object.fromEntries(challenges.map((c) => [c.id, c]))
