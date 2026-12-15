export interface AdConsentState {
  ready: boolean;
  canRequestAds: boolean;
  privacyOptionsRequired: boolean;
}

const WEB_CONSENT_STATE: AdConsentState = {
  ready: false,
  canRequestAds: false,
  privacyOptionsRequired: false,
};

/** Web builds do not load native mobile ad SDKs. */
export async function initializePreisoAds(): Promise<AdConsentState> {
  return WEB_CONSENT_STATE;
}

export function getAdConsentState(): AdConsentState {
  return WEB_CONSENT_STATE;
}

export function subscribeAdConsentState(_listener: (state: AdConsentState) => void): () => void {
  return () => {};
}

export async function openAdPrivacyOptions(): Promise<boolean> {
  return false;
}

export function getBannerAdUnitId(): string | null {
  return null;
}
