import { describe, expect, it } from 'vite-plus/test';

import type { InheritanceChainLevel } from '@/lib/bambu/resolver';

import { editSessionCompareWith, editSessionRequestBody, type EditSession } from './editSession';

// Display chains as the grid holds them: defaults, bundle preset, user preset (full snapshot).
const chainA: InheritanceChainLevel[] = [
  { relativePath: 'defaults/print', data: { perimeters: '2', layer_height: '0.3' } },
  { relativePath: 'vendor/Acme.ini#print:Acme Normal', data: { layer_height: '0.2' } },
  {
    relativePath: 'print/A.ini',
    data: { inherits: 'Acme Normal', perimeters: '3', layer_height: '0.2' },
  },
];

const chainB: InheritanceChainLevel[] = [
  { relativePath: 'defaults/print', data: { perimeters: '2', layer_height: '0.3' } },
  { relativePath: 'print/B.ini', data: { inherits: '', perimeters: '5', layer_height: '0.1' } },
];

function session(chain: InheritanceChainLevel[]): EditSession {
  return {
    relativePath: 'print/A.ini',
    kind: 'process',
    original: { inherits: 'Acme Normal', perimeters: '3' },
    inherited: { perimeters: '2', layer_height: '0.2' },
    chain,
    compareWith: null,
  };
}

const edited = '{"inherits":"Acme Normal","perimeters":"4"}';

describe('editSessionRequestBody', () => {
  it('rebuilds a PrusaSlicer file from the chain the editor was opened on', () => {
    expect(JSON.parse(editSessionRequestBody(session(chainA), 'prusa', edited))).toEqual({
      values: { inherits: 'Acme Normal', layer_height: '0.2', perimeters: '4' },
    });
  });

  it('refuses to rebuild a PrusaSlicer file from the chain of another profile', () => {
    expect(() => editSessionRequestBody(session(chainB), 'prusa', edited)).toThrow(/print\/A\.ini/);
  });

  it('refuses to rebuild a PrusaSlicer file without a chain', () => {
    expect(() => editSessionRequestBody(session([]), 'prusa', edited)).toThrow(/print\/A\.ini/);
  });

  it('sends the edited JSON as it is for Bambu Studio and OrcaSlicer', () => {
    expect(editSessionRequestBody(session([]), 'bambu', edited)).toBe(edited);
    expect(editSessionRequestBody(session([]), 'orca', edited)).toBe(edited);
  });
});

describe('editSessionCompareWith', () => {
  const systemFilament = 'vendor/Acme.ini#filament:Acme PLA';

  it('never edits a PrusaSlicer preset on top of a comparison filament', () => {
    // The file is rebuilt from the session's chain, so a comparison filament
    // in it would be written into the preset as if it were the parent.
    expect(editSessionCompareWith('prusa', systemFilament)).toBeNull();
  });

  it('keeps the comparison for Bambu Studio and OrcaSlicer, whose files hold only the edits', () => {
    expect(editSessionCompareWith('bambu', 'system/BBL/filament/Bambu PLA Basic.json')).toBe(
      'system/BBL/filament/Bambu PLA Basic.json',
    );
    expect(editSessionCompareWith('orca', null)).toBeNull();
  });
});
