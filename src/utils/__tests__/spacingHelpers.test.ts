import { describe, it, expect } from 'vitest';
import { getTabDensityPadding, getGroupHeaderPadding } from '../spacingHelpers';

describe('spacingHelpers', () => {
  describe('getTabDensityPadding', () => {
    it('returns the padding for each density', () => {
      expect(getTabDensityPadding('minified')).toEqual({ top: 0, bottom: 0, left: 4, right: 4 });
      expect(getTabDensityPadding('compact')).toEqual({ top: 4, bottom: 4, left: 8, right: 8 });
      expect(getTabDensityPadding('normal')).toEqual({ top: 8, bottom: 8, left: 12, right: 12 });
      expect(getTabDensityPadding('spacious')).toEqual({ top: 12, bottom: 12, left: 16, right: 16 });
    });

    it('falls back to normal padding for missing or unknown density', () => {
      expect(getTabDensityPadding(undefined)).toEqual({ top: 8, bottom: 8, left: 12, right: 12 });
      expect(getTabDensityPadding('unknown')).toEqual({ top: 8, bottom: 8, left: 12, right: 12 });
    });
  });

  describe('getGroupHeaderPadding', () => {
    it('returns normal header padding when not compact', () => {
      expect(getGroupHeaderPadding(false)).toEqual({ top: 8, bottom: 8, left: 12, right: 12 });
      expect(getGroupHeaderPadding(undefined)).toEqual({ top: 8, bottom: 8, left: 12, right: 12 });
    });

    it('returns compact header padding when compact', () => {
      expect(getGroupHeaderPadding(true)).toEqual({ top: 4, bottom: 4, left: 8, right: 8 });
    });
  });
});
