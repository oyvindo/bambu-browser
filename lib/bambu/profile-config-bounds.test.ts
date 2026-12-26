import { describe, expect, it } from 'vite-plus/test';

import { PROFILE_CONFIG_DEFS } from './profile-config-bounds.generated';
import { validateProfileJson } from './profile-leaf-editor';

describe('generated Bambu Studio limits', () => {
  it('reads limits written as max_literal, except for percentages', () => {
    expect(PROFILE_CONFIG_DEFS.line_width).toEqual({ type: 'coFloat', min: 0, max: 10 });
    expect(PROFILE_CONFIG_DEFS.max_travel_detour_distance).toEqual({
      type: 'coFloatOrPercent',
      min: 0,
    });
  });

  it('resolves negated constants', () => {
    expect(PROFILE_CONFIG_DEFS.standby_temperature_delta).toMatchObject({ min: -360, max: 360 });
  });

  it('follows enum lists shared from another option', () => {
    const patterns = PROFILE_CONFIG_DEFS.top_surface_pattern?.enumValues;
    expect(patterns).toContain('monotonicline');
    expect(PROFILE_CONFIG_DEFS.sub_top_surface_pattern?.enumValues).toEqual(patterns);
    expect(PROFILE_CONFIG_DEFS.bottom_surface_pattern?.enumValues).toEqual(patterns);
  });

  it('warns about out-of-range values for the keys added in Studio 2.9.2', () => {
    const warnings = (value: string) =>
      validateProfileJson(JSON.stringify({ prime_tower_ironing_speed: value }), {
        kind: 'process',
        original: {},
      }).findings.filter((finding) => finding.key === 'prime_tower_ironing_speed');

    expect(warnings('10')).toEqual([]);
    expect(warnings('500')).toEqual([
      expect.objectContaining({ severity: 'warning', message: expect.stringContaining('100') }),
    ]);
  });
});
