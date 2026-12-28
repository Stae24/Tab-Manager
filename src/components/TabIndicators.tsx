import React from 'react';
import { Snowflake, VolumeX, Speaker } from 'lucide-react';
import type { Tab, AppearanceSettings } from '../types/index';
import { TAB_INDICATOR_GAP_DEFAULT, TAB_INDICATOR_ICON_SIZE_DEFAULT } from '../constants';
import { VaultConnectionMarker, type VaultConnectionState } from './VaultConnectionIndicator';

interface TabIndicatorsProps {
  tab: Tab;
  settings: Pick<
    AppearanceSettings,
    | 'showFrozenIndicators'
    | 'showAudioIndicators'
    | 'tabIndicatorGap'
    | 'tabIndicatorIconSize'
    | 'vaultIndicatorStyle'
    | 'vaultIndicatorColor'
  >;
  vaultConnection?: VaultConnectionState | null;
}

export const TabIndicators: React.FC<TabIndicatorsProps> = ({ tab, settings, vaultConnection }) => {
  const indicatorMargin = settings.tabIndicatorGap ?? TAB_INDICATOR_GAP_DEFAULT;
  const indicatorIconSize = settings.tabIndicatorIconSize ?? TAB_INDICATOR_ICON_SIZE_DEFAULT;
  return (
    <>
      {tab.discarded && settings.showFrozenIndicators && (
        <Snowflake size={indicatorIconSize} className="text-blue-400 relative z-10" style={{ marginRight: indicatorMargin }} />
      )}
      {settings.showAudioIndicators !== 'off' && (
        <>
          {tab.muted && (settings.showAudioIndicators === 'muted' || settings.showAudioIndicators === 'both') ? (
            <VolumeX size={indicatorIconSize} className="text-orange-400 relative z-10" style={{ marginRight: indicatorMargin }} />
                      ) : tab.audible && (settings.showAudioIndicators === 'playing' || settings.showAudioIndicators === 'both') ? (
              <Speaker size={indicatorIconSize} className="text-green-400 relative z-10 animate-pulse" style={{ marginRight: indicatorMargin }} />
          ) : null}
        </>
      )}
      <VaultConnectionMarker
        state={vaultConnection}
        style={settings.vaultIndicatorStyle}
        color={settings.vaultIndicatorColor}
        marginRight={indicatorMargin}
      />
    </>
  );
};
