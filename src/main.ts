import { GAME_CONFIG } from './config/gameConfig';
import { CircuitGame } from './game/CircuitGame';
import { sound } from './services/audio';
import { BoosterType, IapSkuId, monetization } from './services/monetization';
import { initAdMob, showBanner } from './services/admob';

const app = document.getElementById('app')!;

app.innerHTML = `
  <div class="phone-shell">
    <div class="top-bar">
      <div class="level-badge">
        <span class="level-title" id="hud-level">Level 1</span>
        <span class="boss-tag" id="hud-boss" style="display:none">⚡ Boss Level</span>
      </div>
      <div class="currencies">
        <div class="pill" id="hud-lives">❤️ 5</div>
        <div class="pill" id="hud-streak" style="display:none; color:var(--amber)">🔥 0</div>
        <div class="pill">🪙 <span id="hud-coins">0</span></div>
        <div class="pill">💎 <span id="hud-gems">0</span></div>
      </div>
    </div>

    <div class="status-row">
      <div class="shields" id="hud-shields">🛡️🛡️🛡️</div>
      <div class="overclock-badge" id="hud-overclock">⚡ OVERCLOCK 2x</div>
      <div class="moves-pill" id="hud-moves">20 moves</div>
    </div>

    <div class="canvas-wrap">
      <div id="tutorial-tip" style="display:none; position:absolute; top:6px; left:50%; transform:translateX(-50%); background:rgba(6,182,212,0.18); border:1px solid var(--cyan); color:#ecfeff; padding:5px 12px; border-radius:999px; font-size:11px; font-weight:700; white-space:nowrap; z-index:5;">
        💡 Tap a block to launch it to the matching exit!
      </div>
      <canvas id="game-canvas"></canvas>
    </div>

    <div class="booster-bar">
      <button class="booster-btn" id="btn-emp">
        <span>💥 EMP</span>
        <span class="booster-count" id="count-emp">2</span>
      </button>
      <button class="booster-btn" id="btn-rotate">
        <span>🔄 Rotate</span>
        <span class="booster-count" id="count-rotate">2</span>
      </button>
      <button class="booster-btn" id="btn-shield">
        <span>🛡️ +Shield</span>
        <span class="booster-count" id="count-shield">1</span>
      </button>
    </div>

    <div class="bottom-nav">
      <button class="nav-btn primary" id="nav-restart">↻ Restart</button>
      <button class="nav-btn" id="nav-shop">🛒 Shop & Skins</button>
      <button class="nav-btn" id="nav-mute">🔊 Sound</button>
    </div>

    <div id="modal-root"></div>
    <div id="debug-root"></div>
    <div class="splash-screen" id="splash-screen">
      <img class="splash-logo" src="./app-icon.jpg" alt="Circuit Escape" />
      <div class="splash-title">Circuit Escape</div>
      <div class="splash-sub">Initializing Grid...</div>
    </div>
  </div>
`;

const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
const modalRoot = document.getElementById('modal-root')!;
const debugRoot = document.getElementById('debug-root')!;

let freeBoosterUsedThisLevel = false;

const game = new CircuitGame(canvas, {
  onHudUpdate(info) {
    document.getElementById('hud-level')!.textContent = `Level ${info.level} / ${GAME_CONFIG.totalLevels}`;
    document.getElementById('hud-boss')!.style.display = info.isBoss ? 'block' : 'none';
    document.getElementById('hud-shields')!.textContent =
      '🛡️'.repeat(info.shields) + '🖤'.repeat(Math.max(0, GAME_CONFIG.maxShields - info.shields));
    const movesEl = document.getElementById('hud-moves')!;
    movesEl.textContent = `${info.movesLeft} moves`;
    movesEl.classList.toggle('low', info.movesLeft <= 3);
    document.getElementById('hud-overclock')!.classList.toggle('active', info.overclock);

    (['emp', 'rotate', 'shield'] as BoosterType[]).forEach((b) => {
      document.getElementById(`btn-${b}`)!.classList.toggle('active', info.activeBooster === b);
    });
  },

  onLevelComplete(coinsEarned, gemsEarned, overclockBonus, stars) {
    monetization.addCurrency(coinsEarned, gemsEarned);
    const completedLevel = monetization.getState().currentLevel;
    monetization.recordWin(completedLevel, stars);
    const nextLevel = completedLevel < GAME_CONFIG.totalLevels ? completedLevel + 1 : 1;
    const showInterstitial = monetization.recordLevelCompletedForInterstitial();

    showVictoryModal(completedLevel, nextLevel, coinsEarned, gemsEarned, overclockBonus, stars, showInterstitial);
  },

  onOutOfShields() {
    showOutOfShieldsModal();
  },

  onNearMiss(clearedPct) {
    showNearMissModal(clearedPct);
  },

  onOutOfMoves() {
    monetization.recordFail();
    showOutOfShieldsModal();
  },
});

function syncCurrencyHud() {
  const s = monetization.getState();
  document.getElementById('hud-coins')!.textContent = String(s.coins);
  document.getElementById('hud-gems')!.textContent = String(s.gems);
  document.getElementById('hud-lives')!.textContent = `❤️ ${s.lives}`;
  const streakEl = document.getElementById('hud-streak')!;
  streakEl.style.display = s.winStreak > 0 ? 'flex' : 'none';
  streakEl.textContent = `🔥 ${s.winStreak}`;
  document.getElementById('count-emp')!.textContent = s.boosters.emp > 0 ? String(s.boosters.emp) : 'Free Ad';
  document.getElementById('count-rotate')!.textContent = s.boosters.rotate > 0 ? String(s.boosters.rotate) : 'Free Ad';
  document.getElementById('count-shield')!.textContent = s.boosters.shield > 0 ? String(s.boosters.shield) : 'Free Ad';
}

setInterval(() => monetization.tickLives(), 1000);

if (!monetization.getState().removeAds) {
  void initAdMob().then(() => showBanner());
}

monetization.subscribe(syncCurrencyHud);
syncCurrencyHud();

function startCurrentLevel() {
  freeBoosterUsedThisLevel = false;
  modalRoot.innerHTML = '';
  const lvl = monetization.getState().currentLevel;
  const tip = document.getElementById('tutorial-tip');
  if (tip) tip.style.display = lvl === 1 ? 'block' : 'none';
  game.startLevel(lvl);
}

// Booster buttons
(['emp', 'rotate', 'shield'] as BoosterType[]).forEach((type) => {
  document.getElementById(`btn-${type}`)!.addEventListener('click', () => {
    const count = monetization.getState().boosters[type];
    if (count > 0) {
      game.setActiveBooster(type);
    } else if (!freeBoosterUsedThisLevel) {
      monetization.simulateRewardedAd(() => {
        freeBoosterUsedThisLevel = true;
        monetization.grantFreeBooster(type);
        game.setActiveBooster(type);
      });
    } else {
      openShopModal();
    }
  });
});

document.getElementById('nav-restart')!.addEventListener('click', () => startCurrentLevel());
document.getElementById('nav-shop')!.addEventListener('click', () => openShopModal());
document.getElementById('nav-mute')!.addEventListener('click', (e) => {
  sound.muted = !sound.muted;
  (e.currentTarget as HTMLButtonElement).textContent = sound.muted ? '🔇 Muted' : '🔊 Sound';
});

window.addEventListener('resize', () => game.resize());

function showVictoryModal(
  completedLevel: number,
  nextLevel: number,
  coinsEarned: number,
  gemsEarned: number,
  overclockBonus: boolean,
  stars: number,
  showInterstitial: boolean
) {
  let claimed2x = false;
  const starStr = '⭐'.repeat(stars) + '☆'.repeat(3 - stars);
  modalRoot.innerHTML = `
    <div class="modal-backdrop">
      <div class="modal-card">
        <div style="font-size:26px; letter-spacing:4px;">${starStr}</div>
        <h2>Level ${completedLevel} Cleared!</h2>
        <p>${overclockBonus ? '⚡ Overclock 2x Coin Bonus Applied!' : 'Circuit grid stabilized.'}</p>
        <div class="pill" style="justify-content:center; padding:10px;">
          +${coinsEarned} 🪙 &nbsp;&nbsp; +${gemsEarned} 💎
        </div>
        ${showInterstitial ? '<p style="color:var(--amber)">📺 [Ad Break: Interstitial Ad]</p>' : ''}
        <button class="btn amber" id="btn-claim-2x">📺 Watch Ad for 2x Coins (+${coinsEarned})</button>
        <button class="btn" id="btn-next-level">Next Level →</button>
      </div>
    </div>
  `;

  document.getElementById('btn-claim-2x')!.addEventListener('click', (e) => {
    if (claimed2x) return;
    monetization.simulateRewardedAd(() => {
      claimed2x = true;
      monetization.addCurrency(coinsEarned, 0);
      (e.currentTarget as HTMLButtonElement).textContent = '✓ 2x Coins Claimed!';
      (e.currentTarget as HTMLButtonElement).disabled = true;
    });
  });

  document.getElementById('btn-next-level')!.addEventListener('click', () => {
    monetization.setLevelProgress(nextLevel);
    if (completedLevel % 10 === 0) {
      showMilestoneChestModal(completedLevel);
    } else if (monetization.shouldShowStarterPack(completedLevel)) {
      monetization.markStarterPackShown();
      showStarterPackModal();
    } else {
      startCurrentLevel();
    }
  });
}

function showMilestoneChestModal(level: number) {
  const bonusGems = 50;
  const bonusCoins = 200;
  monetization.addCurrency(bonusCoins, bonusGems);
  monetization.grantFreeBooster('emp');
  modalRoot.innerHTML = `
    <div class="modal-backdrop">
      <div class="modal-card">
        <div style="font-size:36px;">🧰</div>
        <h2>Circuit Vault Unlocked!</h2>
        <p>Milestone Level ${level} Bonus</p>
        <div class="pill" style="justify-content:center; padding:10px;">
          +${bonusCoins} 🪙 &nbsp; +${bonusGems} 💎 &nbsp; +1 💥 EMP
        </div>
        <button class="btn" id="btn-chest-ok">Awesome! →</button>
      </div>
    </div>
  `;
  document.getElementById('btn-chest-ok')!.addEventListener('click', () => startCurrentLevel());
}

function showDailyRewardModal() {
  const { day, coins, gems } = monetization.claimDailyReward();
  modalRoot.innerHTML = `
    <div class="modal-backdrop">
      <div class="modal-card">
        <div style="font-size:32px;">🎁</div>
        <h2>Daily Streak: Day ${day}/7</h2>
        <p>Come back every day for bigger rewards!</p>
        <div class="pill" style="justify-content:center; padding:10px;">
          +${coins} 🪙 &nbsp;&nbsp; +${gems} 💎 ${day === 7 ? '&nbsp; +1 EMP & Rotate' : ''}
        </div>
        <button class="btn" id="btn-daily-ok">Claim & Play →</button>
      </div>
    </div>
  `;
  document.getElementById('btn-daily-ok')!.addEventListener('click', () => {
    modalRoot.innerHTML = '';
  });
}

function showNearMissModal(clearedPct: number) {
  modalRoot.innerHTML = `
    <div class="modal-backdrop">
      <div class="modal-card">
        <h2>SO CLOSE! (${clearedPct}%)</h2>
        <p>You're almost there! Grab +5 Extra Moves to finish this board.</p>
        <button class="btn amber pulse-btn" id="btn-extra-moves-ad">📺 +5 Extra Moves (Free Ad)</button>
        <button class="btn secondary" id="btn-near-miss-retry">↻ Retry Level</button>
      </div>
    </div>
  `;
  document.getElementById('btn-extra-moves-ad')!.addEventListener('click', () => {
    monetization.simulateRewardedAd(() => {
      modalRoot.innerHTML = '';
      game.addExtraMoves(5);
    });
  });
  document.getElementById('btn-near-miss-retry')!.addEventListener('click', () => {
    monetization.recordFail();
    startCurrentLevel();

const splash = document.getElementById('splash-screen');
if (splash) {
  setTimeout(() => {
    splash.classList.add('hide');
    setTimeout(() => {
      splash.remove();
      if (monetization.canClaimDailyReward()) {
        showDailyRewardModal();
      }
    }, 480);
  }, 1800);
}
  });
}

function showOutOfShieldsModal() {
  let adsWatched = 0;
  const adsRequired = GAME_CONFIG.continueAdsRequired;
  const gemCost = GAME_CONFIG.continueGemCost;

  const renderModal = () => {
    const hasGems = monetization.getState().gems >= gemCost;
    modalRoot.innerHTML = `
      <div class="modal-backdrop">
        <div class="modal-card">
          <h2>Out of Shields!</h2>
          <p>Continue from the same board phase or retry from the first move.</p>
          <button class="btn" id="btn-pay-continue" ${hasGems ? '' : 'style="opacity:0.6"'}>
            💎 Pay ${gemCost} — Continue + Easier
          </button>
          <button class="btn amber" id="btn-ad-continue">
            📺 Watch Ad (${adsWatched}/${adsRequired}) — Same Phase
          </button>
          <button class="btn secondary" id="btn-retry-level">↻ Retry From First Move</button>
        </div>
      </div>
    `;

    document.getElementById('btn-pay-continue')!.addEventListener('click', () => {
      if (monetization.spendGems(gemCost)) {
        modalRoot.innerHTML = '';
        game.continueFromSamePhase(true);
      } else {
        openShopModal();
      }
    });

    document.getElementById('btn-ad-continue')!.addEventListener('click', () => {
      monetization.simulateRewardedAd(() => {
        adsWatched += 1;
        if (adsWatched >= adsRequired) {
          modalRoot.innerHTML = '';
          game.continueFromSamePhase(false);
        } else {
          renderModal();
        }
      });
    });

    document.getElementById('btn-retry-level')!.addEventListener('click', () => startCurrentLevel());
  };

  renderModal();
}

function showStarterPackModal() {
  const pack = GAME_CONFIG.economy.iapSkus.starter_pack;
  modalRoot.innerHTML = `
    <div class="modal-backdrop">
      <div class="modal-card">
        <h2>🔥 Starter Pack Offer!</h2>
        <p>${pack.desc}</p>
        <button class="btn amber" id="btn-buy-starter">Buy ${pack.price}</button>
        <button class="btn secondary" id="btn-skip-starter">No Thanks</button>
      </div>
    </div>
  `;
  document.getElementById('btn-buy-starter')!.addEventListener('click', () => {
    monetization.purchaseIap('starter_pack');
    startCurrentLevel();

const splash = document.getElementById('splash-screen');
if (splash) {
  setTimeout(() => {
    splash.classList.add('hide');
    setTimeout(() => {
      splash.remove();
      if (monetization.canClaimDailyReward()) {
        showDailyRewardModal();
      }
    }, 480);
  }, 1800);
}
  });
  document.getElementById('btn-skip-starter')!.addEventListener('click', () => startCurrentLevel());
}

function openShopModal() {
  const s = monetization.getState();
  const skus = Object.values(GAME_CONFIG.economy.iapSkus);
  const skins = GAME_CONFIG.skins;

  modalRoot.innerHTML = `
    <div class="modal-backdrop">
      <div class="modal-card">
        <h2>🛒 Shop & Skins</h2>
        <div style="text-align:left; font-size:12px; font-weight:800; color:var(--cyan)">IAP STORE</div>
        ${skus
          .map(
            (sku) => `
          <div class="shop-item">
            <div class="shop-item-info">
              <span class="shop-item-title">${sku.name}</span>
              <span class="shop-item-desc">${sku.desc}</span>
            </div>
            <button class="btn" style="padding:6px 10px; font-size:12px;" data-iap="${sku.id}">${sku.price}</button>
          </div>`
          )
          .join('')}

        <div style="text-align:left; font-size:12px; font-weight:800; color:var(--magenta); margin-top:6px;">BOARD SKINS</div>
        ${skins
          .map((skin) => {
            const owned = s.unlockedSkins.includes(skin.id);
            const active = s.activeSkin === skin.id;
            const label = active ? 'Equipped' : owned ? 'Equip' : `${skin.cost} ${skin.costType === 'coins' ? '🪙' : '💎'}`;
            return `
            <div class="shop-item">
              <div class="shop-item-info">
                <span class="shop-item-title">${skin.name}</span>
                <span class="shop-item-desc">${owned ? 'Unlocked' : 'Locked'}</span>
              </div>
              <button class="btn secondary" style="padding:6px 10px; font-size:12px;" data-skin="${skin.id}">${label}</button>
            </div>`;
          })
          .join('')}

        <button class="btn secondary" id="btn-close-shop">Close</button>
      </div>
    </div>
  `;

  modalRoot.querySelectorAll<HTMLButtonElement>('[data-iap]').forEach((btn) => {
    btn.addEventListener('click', () => {
      monetization.purchaseIap(btn.dataset.iap as IapSkuId);
      openShopModal();
    });
  });

  modalRoot.querySelectorAll<HTMLButtonElement>('[data-skin]').forEach((btn) => {
    btn.addEventListener('click', () => {
      monetization.unlockOrSelectSkin(btn.dataset.skin!);
      openShopModal();
    });
  });

  document.getElementById('btn-close-shop')!.addEventListener('click', () => {
    modalRoot.innerHTML = '';
  });
}

// ?debug=1 Monetization & Level Simulator
if (monetization.isDebugMode) {
  debugRoot.innerHTML = `
    <div class="debug-panel">
      <strong style="color:var(--amber)">DEBUG (?debug=1)</strong>
      <button id="dbg-gems">+500 Gems / +500 Coins</button>
      <button id="dbg-next">Skip to Next Level</button>
      <button id="dbg-reset">Reset Save</button>
    </div>
  `;
  document.getElementById('dbg-gems')!.addEventListener('click', () => monetization.addCurrency(500, 500));
  document.getElementById('dbg-next')!.addEventListener('click', () => {
    const next = Math.min(GAME_CONFIG.totalLevels, monetization.getState().currentLevel + 1);
    monetization.setLevelProgress(next);
    startCurrentLevel();

const splash = document.getElementById('splash-screen');
if (splash) {
  setTimeout(() => {
    splash.classList.add('hide');
    setTimeout(() => {
      splash.remove();
      if (monetization.canClaimDailyReward()) {
        showDailyRewardModal();
      }
    }, 480);
  }, 1800);
}
  });
  document.getElementById('dbg-reset')!.addEventListener('click', () => {
    monetization.resetSave();
    startCurrentLevel();

const splash = document.getElementById('splash-screen');
if (splash) {
  setTimeout(() => {
    splash.classList.add('hide');
    setTimeout(() => {
      splash.remove();
      if (monetization.canClaimDailyReward()) {
        showDailyRewardModal();
      }
    }, 480);
  }, 1800);
}
  });
}

startCurrentLevel();

const splash = document.getElementById('splash-screen');
if (splash) {
  setTimeout(() => {
    splash.classList.add('hide');
    setTimeout(() => {
      splash.remove();
      if (monetization.canClaimDailyReward()) {
        showDailyRewardModal();
      }
    }, 480);
  }, 1800);
}
