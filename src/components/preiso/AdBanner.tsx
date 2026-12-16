import { useEffect, useState } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';

import { usePreiso } from '@/context/preiso-store';
import { useTheme } from '@/hooks/use-theme';
import {
  getAdConsentState,
  getBannerAdUnitId,
  subscribeAdConsentState,
} from '@/services/admob';

export interface AdBannerProps {
  placement?: 'discover' | 'korb' | 'product';
}

export function AdBanner(_props: AdBannerProps) {
  const theme = useTheme();
  const { isPro } = usePreiso();
  const [consentState, setConsentState] = useState(getAdConsentState);
  const [adLoaded, setAdLoaded] = useState(false);
  const [adFailed, setAdFailed] = useState(false);

  useEffect(() => {
    return subscribeAdConsentState(setConsentState);
  }, []);

  if (isPro || (Platform.OS !== 'ios' && Platform.OS !== 'android')) {
    return null;
  }

  const unitId = getBannerAdUnitId();
  if (!consentState.ready || !consentState.canRequestAds || !unitId || adFailed) {
    return null;
  }

  let BannerAdComponent: typeof import('react-native-google-mobile-ads').BannerAd | null = null;
  let bannerSize: import('react-native-google-mobile-ads').BannerAdSize | null = null;

  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const ads = require('react-native-google-mobile-ads') as typeof import('react-native-google-mobile-ads');
    BannerAdComponent = ads.BannerAd;
    bannerSize = ads.BannerAdSize.ANCHORED_ADAPTIVE_BANNER;
  } catch {
    return null;
  }

  if (!BannerAdComponent || !bannerSize) {
    return null;
  }

  return (
    <View
      style={[
        styles.wrapper,
        {
          backgroundColor: adLoaded ? theme.backgroundElement : 'transparent',
          borderColor: adLoaded ? theme.border : 'transparent',
          opacity: adLoaded ? 1 : 0.01,
        },
      ]}>
      {adLoaded ? (
        <Text style={[styles.label, { color: theme.textSecondary }]}>Anzeige</Text>
      ) : null}
      <BannerAdComponent
        unitId={unitId}
        size={bannerSize}
        onAdLoaded={() => setAdLoaded(true)}
        onAdFailedToLoad={() => setAdFailed(true)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    width: '100%',
    minHeight: 54,
    borderRadius: 14,
    borderWidth: 1,
    paddingTop: 6,
    paddingBottom: 8,
    paddingHorizontal: 8,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    gap: 4,
  },
  label: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.4,
    textTransform: 'uppercase',
  },
});
