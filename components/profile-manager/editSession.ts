import type { InheritanceChainLevel } from '@/lib/bambu/resolver';
import type { SlicerSource } from '@/lib/bambu/slicer-source';
import { buildPrusaFullConfig } from '@/lib/prusa/prusa-leaf';

/** One open profile editor. It keeps its own chain so the grid can move on without it. */
export type EditSession = {
  relativePath: string;
  kind: 'process' | 'filament';
  original: Record<string, unknown>;
  inherited: Record<string, unknown>;
  /** Resolved chain of `relativePath` when the editor was opened or last saved. */
  chain: readonly InheritanceChainLevel[];
  /** System filament the chain was resolved against, if any. */
  compareWith: string | null;
};

/**
 * Body of the save request. Bambu Studio and OrcaSlicer files hold only the
 * edited JSON; a PrusaSlicer file is a full snapshot rebuilt from the
 * session's chain.
 */
export function editSessionRequestBody(
  session: EditSession,
  slicer: SlicerSource,
  formattedJson: string,
): string {
  if (slicer !== 'prusa') return formattedJson;
  if (session.chain.at(-1)?.relativePath !== session.relativePath) {
    throw new Error(`The resolved profile chain does not belong to ${session.relativePath}.`);
  }
  return JSON.stringify({
    values: buildPrusaFullConfig(
      session.chain,
      JSON.parse(formattedJson) as Record<string, unknown>,
    ),
  });
}
