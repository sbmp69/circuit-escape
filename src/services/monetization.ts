import { GAME_CONFIG } from '../config/gameConfig';

export type BoosterType = 'emp' | 'rotate' | 'shield';
export type IapSkuId = keyof typeof GAME_CONFIG.economy.iapSkus;

export interface PlayerSaveState {
  currentLevel: number;
  highestLevel: number;
  coins: number;
  gems: number;
  boosters: Record<BoosterType, number>;
  removeAds: boolean;
  starterPackPurchased: boolean;
  starterPackShown: boolean;
  levelsCompletedSinceInterstitial: number;
  unlockedSkins: string[];
  activeSkin: string;
  winStreak: number;
  lives: number;
  nextLifeAt: number; // timestamp ms
  levelStars: Record<number, number>;
  lastDailyClaimDate: string; // YYYY-MM-DD
  dailyStreakDay: number; // 1..7
}

const STORAGE_KEY = 'circuit_escape_save_v1';

const DEFAULT_STATE: PlayerSaveState = {
  currentLevel: 1,
  highestLevel: 1,
  coins: 100,
  gems: 60,
  boosters: {
    emp: 2,
    rotate: 2,
    shield: 1,
  },
  removeAds: false,
  starterPackPurchased: false,
  starterPackShown: false,
  levelsCompletedSinceInterstitial: 0,
  unlockedSkins: ['cyber_slate'],
  activeSkin: 'cyber_slate',
  winStreak: 0,
  lives: 5,
  nextLifeAt: 0,
  levelStars: {},
  lastDailyClaimDate: '',
  dailyStreakDay: 0,
};

type Listener = (state: PlayerSaveState) => void;

class MonetizationService {
  private state: PlayerSaveState;
  private listeners: Set<Listener> = new Set();
  public readonly isDebugMode: boolean;

  constructor() {
    const params = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
    this.isDebugMode = params?.get('debug') === '1';
    this.state = this.load();
  }

  private load(): PlayerSaveState {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return { ...DEFAULT_STATE, boosters: { ...DEFAULT_STATE.boosters }, unlockedSkins: [...DEFAULT_STATE.unlockedSkins] };
      const parsed = JSON.parse(raw) as Partial<PlayerSaveState>;
      return {
        ...DEFAULT_STATE,
        ...parsed,
        boosters: { ...DEFAULT_STATE.boosters, ...(parsed.boosters ?? {}) },
        unlockedSkins: parsed.unlockedSkins?.length ? parsed.unlockedSkins : ['cyber_slate'],
      };
    } catch {
      return { ...DEFAULT_STATE, boosters: { ...DEFAULT_STATE.boosters }, unlockedSkins: [...DEFAULT_STATE.unlockedSkins] };
    }
  }

  private save(): void {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.state));
    } catch {
      // ignore storage quota errors
    }
    this.listeners.forEach((fn) => fn(this.getState()));
  }

  public subscribe(fn: Listener): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  public getState(): PlayerSaveState {
    return {
      ...this.state,
      boosters: { ...this.state.boosters },
      unlockedSkins: [...this.state.unlockedSkins],
    };
  }

  public addCurrency(coins: number, gems: number): void {
    this.state.coins = Math.max(0, this.state.coins + coins);
    this.state.gems = Math.max(0, this.state.gems + gems);
    this.save();
  }

  public spendGems(amount: number): boolean {
    if (this.state.gems < amount) return false;
    this.state.gems -= amount;
    this.save();
    return true;
  }

  public setLevelProgress(level: number): void {
    this.state.currentLevel = Math.min(GAME_CONFIG.totalLevels, Math.max(1, level));
    if (this.state.currentLevel > this.state.highestLevel) {
      this.state.highestLevel = this.state.currentLevel;
    }
    this.save();
  }

  public buyBoosterWithGems(type: BoosterType): boolean {
    const cost = GAME_CONFIG.economy.boosters[type].gemCost;
    if (this.state.gems < cost) return false;
    this.state.gems -= cost;
    this.state.boosters[type] += 1;
    this.save();
    return true;
  }

  public consumeBooster(type: BoosterType): boolean {
    if (this.state.boosters[type] <= 0) return false;
    this.state.boosters[type] -= 1;
    this.save();
    return true;
  }

  public grantFreeBooster(type: BoosterType): void {
    this.state.boosters[type] += 1;
    this.save();
  }

  public purchaseIap(skuId: IapSkuId): { success: boolean; message: string } {
    const sku = GAME_CONFIG.economy.iapSkus[skuId];
    if (!sku) return { success: false, message: 'Unknown SKU' };

    if (skuId === 'remove_ads') {
      this.state.removeAds = true;
      this.state.gems += sku.gems;
    } else if (skuId === 'starter_pack') {
      if (this.state.starterPackPurchased) {
        return { success: false, message: 'Starter Pack already owned' };
      }
      this.state.starterPackPurchased = true;
      this.state.gems += sku.gems;
      this.state.boosters.emp += 3;
      this.state.boosters.rotate += 3;
      this.state.boosters.shield += 3;
    } else {
      this.state.gems += sku.gems;
    }

    this.save();
    return { success: true, message: `Purchased ${sku.name}!` };
  }

  public markStarterPackShown(): void {
    this.state.starterPackShown = true;
    this.save();
  }

  public shouldShowStarterPack(completedLevel: number): boolean {
    return (
      completedLevel >= GAME_CONFIG.starterPackTriggerLevel &&
      !this.state.starterPackPurchased &&
      !this.state.starterPackShown
    );
  }

  public unlockOrSelectSkin(skinId: string): { success: boolean; message: string } {
    const skin = GAME_CONFIG.skins.find((s) => s.id === skinId);
    if (!skin) return { success: false, message: 'Skin not found' };

    if (this.state.unlockedSkins.includes(skinId)) {
      this.state.activeSkin = skinId;
      this.save();
      return { success: true, message: `Equipped ${skin.name}` };
    }

    if (skin.costType === 'coins') {
      if (this.state.coins < skin.cost) return { success: false, message: 'Not enough Coins' };
      this.state.coins -= skin.cost;
    } else {
      if (this.state.gems < skin.cost) return { success: false, message: 'Not enough Gems' };
      this.state.gems -= skin.cost;
    }

    this.state.unlockedSkins.push(skinId);
    this.state.activeSkin = skinId;
    this.save();
    return { success: true, message: `Unlocked & equipped ${skin.name}!` };
  }

  public recordLevelCompletedForInterstitial(): boolean {
    if (this.state.removeAds) return false;
    this.state.levelsCompletedSinceInterstitial += 1;
    const shouldShow = this.state.levelsCompletedSinceInterstitial >= GAME_CONFIG.interstitialInterval;
    if (shouldShow) {
      this.state.levelsCompletedSinceInterstitial = 0;
    }
    this.save();
    return shouldShow;
  }

  public simulateRewardedAd(onReward: () => void): void {
    // In production Capacitor build, hook AdMob / AppLovin MAX rewarded video here
    onReward();
  }

  public recordWin(level?: number, stars?: number): void {
    this.state.winStreak += 1;
    // Win streak >= 2 grants a free starting booster
    if (this.state.winStreak >= 2) {
      this.state.boosters.rotate += 1;
    }
    if (level !== undefined && stars !== undefined) {
      const prev = this.state.levelStars[level] ?? 0;
      if (stars > prev) {
        this.state.levelStars[level] = stars;
      }
    }
    this.save();
  }

  public canClaimDailyReward(): boolean {
    const today = new Date().toISOString().slice(0, 10);
    return this.state.lastDailyClaimDate !== today;
  }

  public claimDailyReward(): { day: number; coins: number; gems: number } {
    const today = new Date().toISOString().slice(0, 10);
    const nextDay = (this.state.dailyStreakDay % 7) + 1;
    const coins = 50 * nextDay;
    const gems = 10 * nextDay;
    this.state.lastDailyClaimDate = today;
    this.state.dailyStreakDay = nextDay;
    this.state.coins += coins;
    this.state.gems += gems;
    if (nextDay === 7) {
      this.state.boosters.emp += 1;
      this.state.boosters.rotate += 1;
    }
    this.save();
    return { day: nextDay, coins, gems };
  }

  public recordFail(): void {
    this.state.winStreak = 0;
    if (this.state.lives > 0) {
      this.state.lives -= 1;
      if (this.state.lives < 5 && this.state.nextLifeAt <= Date.now()) {
        this.state.nextLifeAt = Date.now() + 15 * 60 * 1000; // 15 min per life
      }
    }
    this.save();
  }

  public refillLivesNow(): void {
    this.state.lives = 5;
    this.state.nextLifeAt = 0;
    this.save();
  }

  public tickLives(): void {
    if (this.state.lives >= 5 || this.state.nextLifeAt === 0) return;
    const now = Date.now();
    if (now >= this.state.nextLifeAt) {
      this.state.lives = Math.min(5, this.state.lives + 1);
      this.state.nextLifeAt = this.state.lives < 5 ? now + 15 * 60 * 1000 : 0;
      this.save();
    }
  }

  public resetSave(): void {
    this.state = { ...DEFAULT_STATE, boosters: { ...DEFAULT_STATE.boosters }, unlockedSkins: [...DEFAULT_STATE.unlockedSkins] };
    this.save();
  }
}

export const monetization = new MonetizationService();
