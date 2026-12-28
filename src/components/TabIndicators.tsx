import React from 'react';
import { Snowflake, VolumeX, Speaker } from 'lucide-react';
import type { Tab, VaultTab, AppearanceSettings } from '../types/index';
import { TAB_INDICATOR_GAP_DEFAULT, TAB_INDICATOR_ICON_SIZE_DEFAULT } from '../constants';
import { VaultConnectionMarker, type VaultConnectionState } from './VaultConnectionIndicator';

interface TabIndicatorsProps {
  tab: Tab | VaultTab;
  settings: Pick<
    AppearanceSettings,
    | 'showFrozenIndicators'
    | 'showAudioIndicators'
    | 'restoreFrozenState'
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
  const liveTab = 'discarded' in tab ? tab : null;
  const vaultTab = liveTab ? null : (tab as VaultTab);
  const showFrozen = settings.showFrozenIndicators && (
    liveTab ? liveTab.discarded : settings.restoreFrozenState && vaultTab?.wasFrozen === true
  );
  return (
    <>
      {showFrozen && (
        <Snowflake
          size={indicatorIconSize}
          role="img"
          aria-label="Frozen tab"
          className="text-blue-400 relative z-10"
          style={{ marginRight: indicatorMargin }}
        />
      )}
      {settings.showAudioIndicators !== 'off' && (
        <>
          {liveTab?.muted && (settings.showAudioIndicators === 'muted' || settings.showAudioIndicators === 'both') ? (
            <VolumeX
              size={indicatorIconSize}
              role="img"
              aria-label="Muted tab"
              className="text-orange-400 relative z-10"
              style={{ marginRight: indicatorMargin }}
            />
                      ) : liveTab?.audible && (settings.showAudioIndicators === 'playing' || settings.showAudioIndicators === 'both') ? (
              <Speaker
                size={indicatorIconSize}
                role="img"
                aria-label="Playing audio"
                className="text-green-400 relative z-10 animate-pulse"
                style={{ marginRight: indicatorMargin }}
              />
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
