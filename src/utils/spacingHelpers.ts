import {
  GROUP_HEADER_PADDING_TOP_DEFAULT,
  GROUP_HEADER_PADDING_TOP_COMPACT_DEFAULT,
  GROUP_HEADER_PADDING_BOTTOM_DEFAULT,
  GROUP_HEADER_PADDING_BOTTOM_COMPACT_DEFAULT,
  GROUP_HEADER_PADDING_LEFT_DEFAULT,
  GROUP_HEADER_PADDING_LEFT_COMPACT_DEFAULT,
  GROUP_HEADER_PADDING_RIGHT_DEFAULT,
  GROUP_HEADER_PADDING_RIGHT_COMPACT_DEFAULT,
} from '../constants';

export interface PaddingValues {
  top: number;
  bottom: number;
  left: number;
  right: number;
}

const TAB_DENSITY_PADDING: Record<string, PaddingValues> = {
  minified: { top: 0, bottom: 0, left: 4, right: 4 },
  compact: { top: 4, bottom: 4, left: 8, right: 8 },
  normal: { top: 8, bottom: 8, left: 12, right: 12 },
  spacious: { top: 12, bottom: 12, left: 16, right: 16 },
};

export function getTabDensityPadding(density: string | undefined): PaddingValues {
  return TAB_DENSITY_PADDING[density ?? 'normal'] ?? TAB_DENSITY_PADDING.normal;
}

export function getGroupHeaderPadding(compact: boolean | undefined): PaddingValues {
  if (compact) {
    return {
      top: GROUP_HEADER_PADDING_TOP_COMPACT_DEFAULT,
      bottom: GROUP_HEADER_PADDING_BOTTOM_COMPACT_DEFAULT,
      left: GROUP_HEADER_PADDING_LEFT_COMPACT_DEFAULT,
      right: GROUP_HEADER_PADDING_RIGHT_COMPACT_DEFAULT,
    };
  }
  return {
    top: GROUP_HEADER_PADDING_TOP_DEFAULT,
    bottom: GROUP_HEADER_PADDING_BOTTOM_DEFAULT,
    left: GROUP_HEADER_PADDING_LEFT_DEFAULT,
    right: GROUP_HEADER_PADDING_RIGHT_DEFAULT,
  };
}
