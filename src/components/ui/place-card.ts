export type Box = { top: number; left: number; width: number; height: number };

/**
 * Where a hover card goes: centred under the trigger, flipped above when it would run off the bottom and
 * there is room above, and always inside the viewport with a margin.
 */
export function placeCard(
  trigger: Box,
  card: { width: number; height: number },
  viewport: { width: number; height: number },
  gap = 8,
  margin = 8,
): { top: number; left: number } {
  const below = trigger.top + trigger.height + gap;
  const above = trigger.top - gap - card.height;
  const top = below + card.height + margin > viewport.height && above > margin ? above : below;
  const centred = trigger.left + trigger.width / 2 - card.width / 2;
  const left = Math.min(Math.max(centred, margin), Math.max(margin, viewport.width - card.width - margin));
  return { top: Math.max(margin, top), left };
}
