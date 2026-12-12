import { Capacitor } from '@capacitor/core';
import {
  AdMob,
  BannerAdOptions,
  BannerAdPosition,
  BannerAdSize,
  RewardAdOptions,
  AdOptions,
  RewardAdPluginEvents,
} from '@capacitor-community/admob';

const IS_TESTING =
  (import.meta as unknown as { env?: Record<string, string> }).env?.VITE_ADMOB_TESTING === 'true';

const AD_IDS = IS_TESTING
  ? {
      banner: 'ca-app-pub-3940256099942544/6300978111',
      interstitial: 'ca-app-pub-3940256099942544/1033173712',
      rewarded: 'ca-app-pub-3940256099942544/5224354917',
    }
  : {
      banner: 'ca-app-pub-8386051374466236/7818610681',
      interstitial: 'ca-app-pub-8386051374466236/9319394618',
      rewarded: 'ca-app-pub-8386051374466236/8361536169',
    };

let initialized = false;
let bannerVisible = false;

export async function initAdMob(): Promise<void> {
  if (!Capacitor.isNativePlatform() || initialized) return;
  try {
    await AdMob.initialize({
      initializeForTesting: IS_TESTING,
    });
    initialized = true;
  } catch (err) {
    console.warn('AdMob init failed:', err);
  }
}

export async function showBanner(): Promise<void> {
  if (!Capacitor.isNativePlatform() || bannerVisible) return;
  try {
    await initAdMob();
    const options: BannerAdOptions = {
      adId: AD_IDS.banner,
      adSize: BannerAdSize.ADAPTIVE_BANNER,
      position: BannerAdPosition.BOTTOM_CENTER,
      margin: 0,
      isTesting: IS_TESTING,
    };
    await AdMob.showBanner(options);
    bannerVisible = true;
  } catch (err) {
    console.warn('AdMob showBanner failed:', err);
  }
}

export async function hideBanner(): Promise<void> {
  if (!Capacitor.isNativePlatform() || !bannerVisible) return;
  try {
    await AdMob.removeBanner();
    bannerVisible = false;
  } catch (err) {
    console.warn('AdMob removeBanner failed:', err);
  }
}

function showAdNotice(message = "We'll be right back..."): Promise<void> {
  return new Promise((resolve) => {
    const overlay = document.createElement('div');
    overlay.style.cssText = [
      'position:fixed',
      'inset:0',
      'z-index:99999',
      'background:rgba(11,16,27,0.92)',
      'display:flex',
      'flex-direction:column',
      'align-items:center',
      'justify-content:center',
      'color:#e2e8f0',
      'font-family:system-ui,-apple-system,sans-serif',
      'text-align:center',
      'padding:24px',
    ].join(';');
    overlay.innerHTML = `
      <div style="font-size:18px;font-weight:700;margin-bottom:8px;color:#06b6d4;">${message}</div>
      <div style="font-size:13px;color:#94a3b8;">Ad starting in a moment...</div>
    `;
    document.body.appendChild(overlay);
    setTimeout(() => {
      overlay.remove();
      resolve();
    }, 1500);
  });
}

export async function showInterstitial(): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  try {
    await initAdMob();
    const options: AdOptions = {
      adId: AD_IDS.interstitial,
      isTesting: IS_TESTING,
    };
    await AdMob.prepareInterstitial(options);
    await showAdNotice("We'll be right back...");
    await AdMob.showInterstitial();
  } catch (err) {
    console.warn('AdMob showInterstitial failed:', err);
  }
}

export async function showRewarded(onReward: () => void): Promise<void> {
  if (!Capacitor.isNativePlatform()) {
    onReward();
    return;
  }
  try {
    await initAdMob();
    let rewarded = false;
    const rewardListener = await AdMob.addListener(
      RewardAdPluginEvents.Rewarded,
      () => {
        rewarded = true;
      },
    );
    const dismissListener = await AdMob.addListener(
      RewardAdPluginEvents.Dismissed,
      () => {
        rewardListener.remove();
        dismissListener.remove();
        if (rewarded) {
          onReward();
        }
      },
    );

    const options: RewardAdOptions = {
      adId: AD_IDS.rewarded,
      isTesting: IS_TESTING,
    };
    await AdMob.prepareRewardVideoAd(options);
    await AdMob.showRewardVideoAd();
  } catch (err) {
    console.warn('AdMob showRewarded failed:', err);
  }
}
