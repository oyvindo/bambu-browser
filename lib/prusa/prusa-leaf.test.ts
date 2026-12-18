import { describe, expect, it } from 'vite-plus/test';

import { validateProfileJson } from '@/lib/bambu/profile-leaf-editor';
import type { InheritanceChainLevel } from '@/lib/bambu/resolver';

import { buildPrusaFullConfig, prusaLeafOverrides } from './prusa-leaf';
import { toPrusaDisplayChain } from './prusa-values';

const GCODE = '"; Filament gcode\\n"';

// The shape PrusaSlicer writes: a full snapshot, only `temperature` changed.
const chain = toPrusaDisplayChain('filament', [
  {
    relativePath: 'vendor/Templates.ini#filament:Esun PLA',
    data: { temperature: '210', start_filament_gcode: GCODE, filament_colour: '#FF8000' },
  },
  {
    relativePath: 'filament/Esun PLA @Template - Modified.ini',
    data: {
      inherits: 'Esun PLA @Template',
      temperature: '212',
      start_filament_gcode: GCODE,
      filament_colour: '#FF8000',
      filament_retract_length: 'nil',
      some_future_key: 'kept',
    },
  },
] satisfies InheritanceChainLevel[]);

describe('prusaLeafOverrides', () => {
  it('lists only what the user preset changes, plus inherits', () => {
    expect(prusaLeafOverrides(chain)).toEqual({
      inherits: 'Esun PLA @Template',
      temperature: ['212'],
      some_future_key: 'kept',
    });
  });
});

describe('buildPrusaFullConfig', () => {
  it('writes every key, with edits on top of the parent', () => {
    const values = buildPrusaFullConfig(chain, {
      inherits: 'Esun PLA @Template',
      temperature: ['215'],
    });
    expect(values.temperature).toBe('215');
    expect(values.inherits).toBe('Esun PLA @Template');
    expect(values.filament_retract_length).toBe('nil');
    expect(values.bed_temperature).toBeDefined();
  });

  it('falls back to the parent value for a key removed in the editor', () => {
    const values = buildPrusaFullConfig(chain, { inherits: 'Esun PLA @Template' });
    expect(values.temperature).toBe('210');
  });

  it('drops a removed key even when the parent has no value for it', () => {
    const values = buildPrusaFullConfig(chain, {
      inherits: 'Esun PLA @Template',
      temperature: ['212'],
    });
    expect(values).not.toHaveProperty('some_future_key');
  });

  it('keeps inherits when the editor content lacks it', () => {
    expect(buildPrusaFullConfig(chain, { temperature: ['212'] }).inherits).toBe(
      'Esun PLA @Template',
    );
  });

  it('refuses to write a file when the chain does not end in a user preset', () => {
    // Without the parent values the file would hold only the edits, and
    // PrusaSlicer would load every other setting from its defaults.
    const edits = { inherits: 'Esun PLA @Template', temperature: ['215'] };
    expect(() => buildPrusaFullConfig([], edits)).toThrow(/user preset/);
    expect(() => buildPrusaFullConfig(chain.slice(0, 2), edits)).toThrow(/user preset/);
  });

  it('keeps untouched values byte-identical', () => {
    const values = buildPrusaFullConfig(chain, prusaLeafOverrides(chain));
    expect(values.start_filament_gcode).toBe(GCODE);
    expect(values.filament_colour).toBe('#FF8000');
    expect(values.some_future_key).toBe('kept');
  });
});

describe('validateProfileJson for PrusaSlicer', () => {
  const original = { inherits: 'P', temperature: ['212'] };

  it('accepts a valid edit', () => {
    const result = validateProfileJson('{"inherits":"P","temperature":["215"]}', {
      kind: 'filament',
      slicer: 'prusa',
      original,
    });
    expect(result.findings).toEqual([]);
    expect(result.canSave).toBe(true);
  });

  it('rejects unknown keys and a changed parent', () => {
    const unknown = validateProfileJson('{"inherits":"P","not_a_prusa_key":1}', {
      kind: 'filament',
      slicer: 'prusa',
      original,
    });
    expect(unknown.canSave).toBe(false);
    const moved = validateProfileJson('{"inherits":"Q"}', {
      kind: 'filament',
      slicer: 'prusa',
      original,
    });
    expect(moved.findings.some((finding) => finding.severity === 'blocker')).toBe(true);
  });

  it('rejects options that belong to another kind of preset', () => {
    const printer = validateProfileJson('{"inherits":"P","nozzle_diameter":["0.6"]}', {
      kind: 'process',
      slicer: 'prusa',
      original: { inherits: 'P' },
    });
    expect(printer.canSave).toBe(false);
    expect(printer.findings).toEqual([
      expect.objectContaining({ severity: 'error', key: 'nozzle_diameter' }),
    ]);
    const filamentKeyInPrint = validateProfileJson('{"inherits":"P","temperature":["230"]}', {
      kind: 'process',
      slicer: 'prusa',
      original: { inherits: 'P' },
    });
    expect(filamentKeyInPrint.canSave).toBe(false);
    const printKeyInFilament = validateProfileJson('{"inherits":"P","perimeters":"3"}', {
      kind: 'filament',
      slicer: 'prusa',
      original,
    });
    expect(printKeyInFilament.canSave).toBe(false);
  });

  it('keeps a foreign key the file already had', () => {
    const result = validateProfileJson('{"inherits":"P","wipe_tower_x":"170"}', {
      kind: 'filament',
      slicer: 'prusa',
      original: { inherits: 'P', wipe_tower_x: '170' },
    });
    expect(result.canSave).toBe(true);
  });

  it('does not compare a percentage with an absolute inherited value', () => {
    const result = validateProfileJson('{"inherits":"P","external_perimeter_speed":"50%"}', {
      kind: 'process',
      slicer: 'prusa',
      original: { inherits: 'P' },
      inherited: { external_perimeter_speed: '25' },
    });
    expect(result.findings).toEqual([]);
  });

  it('still warns when two absolute values differ substantially', () => {
    const result = validateProfileJson('{"inherits":"P","external_perimeter_speed":"50"}', {
      kind: 'process',
      slicer: 'prusa',
      original: { inherits: 'P' },
      inherited: { external_perimeter_speed: '25' },
    });
    expect(result.findings).toEqual([
      expect.objectContaining({ severity: 'warning', key: 'external_perimeter_speed' }),
    ]);
  });

  it('warns about values PrusaSlicer does not know', () => {
    const result = validateProfileJson('{"inherits":"P","fill_pattern":"banana"}', {
      kind: 'process',
      slicer: 'prusa',
      original: { inherits: 'P' },
    });
    expect(result.findings).toEqual([
      expect.objectContaining({ severity: 'warning', key: 'fill_pattern' }),
    ]);
  });

  it('accepts nil slots in filament overrides', () => {
    const result = validateProfileJson(
      '{"inherits":"P","filament_retract_length":[null],"filament_wipe":[null]}',
      {
        kind: 'filament',
        slicer: 'prusa',
        original,
      },
    );
    expect(result.findings).toEqual([]);
  });
});

describe('a user preset missing a key', () => {
  // PrusaSlicer loads a user preset on top of its defaults, not its parent.
  const older = toPrusaDisplayChain('process', [
    { relativePath: 'vendor/X.ini#print:P', data: { scarf_seam_length: '30' } },
    { relativePath: 'print/Old.ini', data: { inherits: 'P', perimeters: '3' } },
  ]);

  it('shows the PrusaSlicer default, not the parent value', () => {
    expect(older.at(-1)?.data.scarf_seam_length).toBe('20');
    expect(prusaLeafOverrides(older)).toMatchObject({ scarf_seam_length: '20' });
  });

  it('keeps that default when the file is saved', () => {
    expect(buildPrusaFullConfig(older, prusaLeafOverrides(older)).scarf_seam_length).toBe('20');
  });
});
