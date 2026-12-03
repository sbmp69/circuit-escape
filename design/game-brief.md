# Circuit Escape — Game Brief

**Genre:** Hybrid-Casual Directional Grid Escape & Color-Sorting Puzzle  
**Platform:** Mobile Portrait (9:16, 390×844 reference) — Web / HTML5 Canvas + Vite + TypeScript (Capacitor-ready for Android `.aab`)  
**Session Length:** 30–60 seconds per level  

## Core Loop
1. **Board:** Dark-slate circuit grid (`5×5` scaling up to `8×8`) packed with glowing directional **Energy Nodes** (Up, Down, Left, Right) and matching colored **Exit Ports** along the outer border.
2. **Launch:** Tapping an Energy Node launches it straight in the direction of its arrow.
3. **Clear:** If the path to a matching-color Exit Port is unobstructed, the node zips off the board, leaves a neon circuit trail, charges the port with a particle burst, and frees grid space.
4. **Collision:** If another node blocks its path, the tapped node impacts it with a 40ms hit-stop, screen shake, and metallic synth thud, bounces back to its original tile, and costs **1 of 3 Shields**.
5. **Win / Fail:** Clearing all nodes completes the level, awarding Coins + Gems. Losing all 3 Shields opens an "Out of Shields" second-chance modal.

## Retention & Level Progression (Levels 1–25)
- **Reverse-Generation Solvable Levels:** Deterministic seeded generator working backward from open Exit Ports inward so 100% of levels are guaranteed solvable.
- **Overclock Mode:** Clearing 3+ nodes in rapid succession without a collision triggers Overclock Mode (2× Coin multiplier, glowing board border, pitch-escalating Web Audio chimes).
- **Boss Levels:** Every 5th level (5, 10, 15, 20, 25) is a Hard Boss Level (tighter grid, 4 colors, higher coin payout).
- **Locked / Ice Nodes (Level 6+):** Encased nodes that crack open after 2 adjacent nodes are cleared.
- **Splitter / Rotator Tiles (Level 12+):** Floor tiles that automatically rotate a node's arrow 90° clockwise after any nearby clear.

## Hybrid Monetization (`src/services/monetization.ts`)
- **Boosters (Gems):** EMP Pulse (destroys 1 node), Phase Rotate (rotates 1 node 90° CW), Emergency Shield (+1 Shield).
- **IAP SKUs:** `remove_ads` ($2.99), `starter_pack` ($1.99, surfaced after Level 5), `gem_pouch` ($4.99), `gem_chest` ($9.99).
- **Rewarded Ads:** Revive (+1 Shield at 0 Shields), Free Booster (once/level when count is 0), 2× Coin Claim on victory.
- **Interstitial Ads:** Every 3 completed levels (bypassed if `remove_ads` is true).
- **Skins Drawer:** Unlockable Board/Node Neon Skins bought with Coins/Gems.
- **Debug Overlay:** `?debug=1` URL parameter enables a live simulator for IAPs, ads, and currency.
