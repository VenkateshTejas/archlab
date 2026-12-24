import type { ArchNode, Decision, SwapOption } from './types'

/** The option the reference design uses — what every node starts on. */
export function defaultOption(decision: Decision): SwapOption {
  return decision.options.find((o) => o.isDefault) ?? decision.options[0]
}

/** Has this node been swapped away from the reference design? */
export function isSwapped(node: ArchNode, optionId: string | undefined): boolean {
  return node.decision !== undefined && optionId !== defaultOption(node.decision).id
}

/** "Hold Store (Redis)" → "Hold Store": the job, without the default tech. */
export function roleName(label: string): string {
  return label.replace(/\s*\(.*\)$/, '')
}

/**
 * The title drawn on the canvas. A swappable node shows its current tech in a
 * chip, so naming the default tech in the title too would contradict the chip
 * as soon as you swapped it.
 */
export function canvasTitle(node: ArchNode): string {
  return node.decision ? roleName(node.label) : node.label
}
