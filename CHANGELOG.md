# MineModd V0.1 ALPHA — update notes

## World, survival HUD and controls

- Removed jump cooldown behavior; jump input is buffered briefly and gets a short coyote-time grace window.
- Rebuilt terrain generation around smooth, interpolated height fields instead of independent random column heights.
- Expanded the world to 64 × 64 blocks with a 32-block build height and a flat central spawn clearing.
- Improved desert, plains and snowy regions, spread trees apart to avoid overlapping trunks/canopies, and refined the outer bedrock rim.
- Added a 20-point health bar (10 hearts) and a 20-point hunger bar above the hotbar.
- Hunger gradually decreases; leaves can drop apples, and right-clicking with an apple selected restores hunger.
- Added a blocky first-person arm/hand that follows the camera and reacts while mining or placing.
- Kept all block dimensions at exactly 1 × 1 × 1.

The GitHub repository is intentionally unchanged. Import the full project ZIP manually. The official modd.io build/review still needs to be run after importing because this development environment did not install the npm dependencies.
