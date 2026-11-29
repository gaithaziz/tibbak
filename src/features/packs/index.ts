import { DENTAL, GENERAL, PHYSIO, TIER2 } from "./configs";
import type { PackConfig } from "./types";

export type { PackConfig, SeedService, SummaryKind, WidgetKey } from "./types";

const PACKS: Record<string, PackConfig> = {
  general: GENERAL,
  dental: DENTAL,
  physio: PHYSIO,
  ...Object.fromEntries(TIER2.map((p) => [p.key, p])),
};

/** Packs an owner can choose today. More arrive with M2.5. */
export const PACK_KEYS = Object.keys(PACKS);

/** An unknown or retired key behaves as the General pack ("Other"), so a clinic never loses its screens. */
export function getPack(key: string | null | undefined): PackConfig {
  return (key && PACKS[key]) || GENERAL;
}
