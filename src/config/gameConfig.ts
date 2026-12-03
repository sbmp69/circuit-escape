export type Direction = 'UP' | 'DOWN' | 'LEFT' | 'RIGHT';

export type NodeColor = 'cyan' | 'magenta' | 'amber' | 'emerald';

export interface SkinTheme {
  id: string;
  name: string;
  costType: 'coins' | 'gems';
  cost: number;
  boardBg: string;
  gridLine: string;
  cellBg: string;
  colors: Record<NodeColor, { fill: string; glow: string; arrow: string }>;
}

export const GAME_CONFIG = {
  totalLevels: 1000,
  maxShields: 3,
  continueGemCost: 50,
  continueAdsRequired: 3,
  continueEaseClearCount: 2,
  hitStopMs: 40,
  screenShakeMs: 180,
  screenShakeIntensity: 7,
  nodeLaunchSpeed: 1850, // px per second
  bounceBackMs: 160,
  overclockThreshold: 3, // consecutive clears without collision
  overclockWindowMs: 4500, // max time between clears to keep streak
  overclockMultiplier: 2,
  interstitialInterval: 3, // every 3 completed levels
  starterPackTriggerLevel: 5,

  economy: {
    baseLevelCoins: 40,
    coinsPerLevelStep: 8,
    bossLevelBonusCoins: 100,
    baseLevelGems: 10,
    bossLevelBonusGems: 25,
    boosters: {
      emp: { id: 'emp', name: 'EMP Pulse', gemCost: 40, desc: 'Destroy any single node' },
      rotate: { id: 'rotate', name: 'Phase Rotate', gemCost: 25, desc: 'Rotate a node 90° CW' },
      shield: { id: 'shield', name: 'Emergency Shield', gemCost: 35, desc: 'Restore +1 Shield' },
    },
    iapSkus: {
      remove_ads: { id: 'remove_ads', name: 'Remove Ads', price: '$2.99', gems: 500, desc: 'No forced ads + 500 Gems' },
      starter_pack: { id: 'starter_pack', name: 'Starter Pack', price: '$1.99', gems: 1000, boostersEach: 3, desc: '1,000 Gems + 3x All Boosters' },
      gem_pouch: { id: 'gem_pouch', name: 'Gem Pouch', price: '$4.99', gems: 1200, desc: '1,200 Gems' },
      gem_chest: { id: 'gem_chest', name: 'Gem Chest', price: '$9.99', gems: 3000, desc: '3,000 Gems' },
    },
  },

  skins: [
    {
      id: 'cyber_slate',
      name: 'Cyber Slate',
      costType: 'coins',
      cost: 0,
      boardBg: '#0f172a',
      gridLine: '#1e293b',
      cellBg: '#131d33',
      colors: {
        cyan: { fill: '#06b6d4', glow: '#22d3ee', arrow: '#ecfeff' },
        magenta: { fill: '#d946ef', glow: '#f0abfc', arrow: '#fdf4ff' },
        amber: { fill: '#f59e0b', glow: '#fcd34d', arrow: '#fffbeb' },
        emerald: { fill: '#10b981', glow: '#6ee7b7', arrow: '#ecfdf5' },
      },
    },
    {
      id: 'volt_matrix',
      name: 'Volt Matrix',
      costType: 'coins',
      cost: 250,
      boardBg: '#091510',
      gridLine: '#123124',
      cellBg: '#0c1f17',
      colors: {
        cyan: { fill: '#2dd4bf', glow: '#5eead4', arrow: '#f0fdfa' },
        magenta: { fill: '#f43f5e', glow: '#fda4af', arrow: '#fff1f2' },
        amber: { fill: '#eab308', glow: '#fef08a', arrow: '#fefce8' },
        emerald: { fill: '#22c55e', glow: '#86efac', arrow: '#f0fdf4' },
      },
    },
    {
      id: 'plasma_core',
      name: 'Plasma Core',
      costType: 'gems',
      cost: 150,
      boardBg: '#180c24',
      gridLine: '#2e1645',
      cellBg: '#201030',
      colors: {
        cyan: { fill: '#38bdf8', glow: '#7dd3fc', arrow: '#f0f9ff' },
        magenta: { fill: '#ec4899', glow: '#f9a8d4', arrow: '#fdf2f8' },
        amber: { fill: '#fb923c', glow: '#fdba74', arrow: '#fff7ed' },
        emerald: { fill: '#a855f7', glow: '#d8b4fe', arrow: '#faf5ff' },
      },
    },
  ] as SkinTheme[],
} as const;
