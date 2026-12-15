import Constants, { ExecutionEnvironment } from 'expo-constants';
import { getTrackingPermissionsAsync, requestTrackingPermissionsAsync } from 'expo-tracking-transparency';
import { Platform } from 'react-native';

export interface AdConsentState {
  ready: boolean;
  canRequestAds: boolean;
  privacyOptionsRequired: boolean;
}

const ANDROID_BANNER_AD_UNIT_ID = 'ca-app-pub-9359495769765290/9140525120';
const IOS_BANNER_AD_UNIT_ID = 'ca-app-pub-9359495769765290/9463958754';

const listeners = new Set<(state: AdConsentState) => void>();
let initPromise: Promise<AdConsentState> | null = null;
let currentState: AdConsentState = {
  ready: false,
  canRequestAds: false,
  privacyOptionsRequired: false,
};

function isNativeAdRuntimeSupported(): boolean {
  if (Platform.OS !== 'ios' && Platform.OS !== 'android') {
    return false;
  }
  return Constants.executionEnvironment !== ExecutionEnvironment.StoreClient;
}

function getGoogleMobileAdsModule(): typeof import('react-native-google-mobile-ads') | null {
  if (!isNativeAdRuntimeSupported()) {
    return null;
  }
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('react-native-google-mobile-ads') as typeof import('react-native-google-mobile-ads');
  } catch {
    return null;
  }
}

function updateState(next: AdConsentState) {
  currentState = next;
  for (const listener of listeners) {
    listener(next);
  }
}

export function getAdConsentState(): AdConsentState {
  return currentState;
}

export function subscribeAdConsentState(listener: (state: AdConsentState) => void): () => void {
  listeners.add(listener);
  listener(currentState);
  return () => {
    listeners.delete(listener);
  };
}

export function getBannerAdUnitId(): string | null {
  const ads = getGoogleMobileAdsModule();
  if (!ads) return null;

  if (__DEV__) {
    return ads.TestIds.ADAPTIVE_BANNER;
  }

  return Platform.OS === 'ios' ? IOS_BANNER_AD_UNIT_ID : ANDROID_BANNER_AD_UNIT_ID;
}

/**
 * Gathers GDPR/UMP consent (and iOS ATT permission when undetermined) before
 * initializing Google Mobile Ads. Safe no-op in Expo Go and web environments.
 */
export async function initializePreisoAds(): Promise<AdConsentState> {
  if (initPromise) {
    return initPromise;
  }

  initPromise = (async () => {
    const ads = getGoogleMobileAdsModule();
    if (!ads) {
      const unsupported: AdConsentState = {
        ready: true,
        canRequestAds: false,
        privacyOptionsRequired: false,
      };
      updateState(unsupported);
      return unsupported;
    }

    try {
      const mobileAds = ads.default;
      const { AdsConsent, AdsConsentPrivacyOptionsRequirementStatus, MaxAdContentRating } = ads;

      let canRequestAds = false;
      let privacyOptionsRequired = false;

      try {
        const consentInfo = await AdsConsent.gatherConsent();
        canRequestAds = Boolean(consentInfo.canRequestAds);
        privacyOptionsRequired =
          consentInfo.privacyOptionsRequirementStatus ===
          AdsConsentPrivacyOptionsRequirementStatus.REQUIRED;
      } catch {
        const fallbackInfo = await AdsConsent.getConsentInfo().catch(() => null);
        canRequestAds = Boolean(fallbackInfo?.canRequestAds);
        privacyOptionsRequired =
          fallbackInfo?.privacyOptionsRequirementStatus ===
          AdsConsentPrivacyOptionsRequirementStatus.REQUIRED;
      }

      if (Platform.OS === 'ios') {
        try {
          const att = await getTrackingPermissionsAsync();
          if (att.status === 'undetermined') {
            await requestTrackingPermissionsAsync();
          }
        } catch {
          // Non-fatal if ATT prompt cannot be presented on simulator/restricted profile
        }
      }

      if (canRequestAds) {
        await mobileAds().setRequestConfiguration({
          maxAdContentRating: MaxAdContentRating.PG,
        });
        await mobileAds().initialize();
      }

      const next: AdConsentState = {
        ready: true,
        canRequestAds,
        privacyOptionsRequired,
      };
      updateState(next);
      return next;
    } catch {
      const failed: AdConsentState = {
        ready: true,
        canRequestAds: false,
        privacyOptionsRequired: false,
      };
      updateState(failed);
      return failed;
    }
  })();

  return initPromise;
}

/** Opens the Google UMP privacy/consent revocation dialog required in EEA/EU. */
export async function openAdPrivacyOptions(): Promise<boolean> {
  const ads = getGoogleMobileAdsModule();
  if (!ads) return false;

  try {
    const updated = await ads.AdsConsent.showPrivacyOptionsForm();
    const canRequestAds = Boolean(updated.canRequestAds);
    const privacyOptionsRequired =
      updated.privacyOptionsRequirementStatus ===
      ads.AdsConsentPrivacyOptionsRequirementStatus.REQUIRED;

    if (canRequestAds) {
      await ads.default().setRequestConfiguration({
        maxAdContentRating: ads.MaxAdContentRating.PG,
      });
      await ads.default().initialize();
    }

    updateState({
      ready: true,
      canRequestAds,
      privacyOptionsRequired,
    });
    return true;
  } catch {
    return false;
  }
}
