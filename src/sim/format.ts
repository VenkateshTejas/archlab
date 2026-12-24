// Number formatting for the simulator. Three audiences, three precisions — kept
// side by side so the differences read as deliberate.

/** Live traffic: tight enough to fit a gauge on a board node. */
export function compactRps(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`
  if (n >= 10_000) return `${Math.round(n / 1000)}k`
  if (n >= 1_000) return `${(n / 1000).toFixed(1)}k`
  return `${Math.round(n)}`
}

/** Live traffic with its unit, for prose and the HUD. */
export function fmtRps(n: number): string {
  return `${compactRps(n)}/s`
}

/** Spec sheets: authored figures, so keep the decimal ("2.8k", never "3k"). */
export function fmtSpec(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`
  if (n >= 1_000) return `${n % 1000 === 0 ? n / 1000 : (n / 1000).toFixed(1)}k`
  return `${n}`
}

/** Report totals: whole thousands, because the model earns no more than that. */
export function fmtTotal(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`
  if (n >= 1_000) return `${Math.round(n / 1000)}k`
  return `${Math.round(n)}`
}
