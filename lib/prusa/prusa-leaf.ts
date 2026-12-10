/**
 * Editing a PrusaSlicer user preset. PrusaSlicer stores full snapshots, so
 * the editor shows only what differs from the parent and saving rebuilds the
 * whole file from the parent plus those edits.
 */

import { buildMergedProfileData } from '@/lib/bambu/chain-display';
import type { InheritanceChainLevel } from '@/lib/bambu/resolver';

import { isUserPresetPath, serializePrusaValue } from './prusa-values';

function parentAndLeaf(chain: readonly InheritanceChainLevel[]) {
  const leaf = chain.at(-1)?.data ?? {};
  const parent = chain.length > 1 ? buildMergedProfileData(chain, chain.length - 2) : {};
  return { parent, leaf };
}

/** Keys of the user preset whose written value differs from the parent's, plus `inherits`. */
export function prusaLeafOverrides(
  chain: readonly InheritanceChainLevel[],
): Record<string, unknown> {
  const { parent, leaf } = parentAndLeaf(chain);
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(leaf)) {
    if (key === 'inherits') {
      out[key] = value;
      continue;
    }
    const differs =
      !Object.prototype.hasOwnProperty.call(parent, key) ||
      serializePrusaValue(key, value) !== serializePrusaValue(key, parent[key]);
    if (differs) out[key] = value;
  }
  return out;
}

/**
 * Every key PrusaSlicer expects in the file, as INI text: the parent's
 * effective values with the editor's values on top.
 */
export function buildPrusaFullConfig(
  chain: readonly InheritanceChainLevel[],
  edited: Readonly<Record<string, unknown>>,
): Record<string, string> {
  // Without the user preset and its parent the result would hold only the
  // edits, and PrusaSlicer would load every other setting from its defaults.
  if (!isUserPresetPath(chain.at(-1)?.relativePath ?? '')) {
    throw new Error('Cannot rebuild the file: the profile chain does not end in a user preset.');
  }
  const { parent, leaf } = parentAndLeaf(chain);
  // Keys only the user file had are part of the editor's content, so a key
  // missing from `edited` was removed on purpose. The parent link stays.
  const merged: Record<string, unknown> = { ...parent };
  if (Object.prototype.hasOwnProperty.call(leaf, 'inherits')) merged.inherits = leaf.inherits;
  Object.assign(merged, edited);
  return Object.fromEntries(
    Object.entries(merged).map(([key, value]) => [key, serializePrusaValue(key, value)]),
  );
}
