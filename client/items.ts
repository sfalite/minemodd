/** Shared presentation metadata for block and item IDs used by sim.ts. */
export type ItemInfo = { id: number; name: string; short: string; color: string; placeable: boolean };

export const ITEMS: Record<number, ItemInfo> = {
  0: { id: 0, name: 'Empty', short: '', color: '#202831', placeable: false },
  1: { id: 1, name: 'Grass Block', short: 'GR', color: '#67a94b', placeable: true },
  2: { id: 2, name: 'Dirt', short: 'DI', color: '#8c5b39', placeable: true },
  3: { id: 3, name: 'Stone', short: 'ST', color: '#858b91', placeable: true },
  4: { id: 4, name: 'Oak Log', short: 'LG', color: '#80552e', placeable: true },
  5: { id: 5, name: 'Leaves', short: 'LF', color: '#39834c', placeable: true },
  6: { id: 6, name: 'Sand', short: 'SA', color: '#d8c27e', placeable: true },
  7: { id: 7, name: 'Coal Ore', short: 'CO', color: '#4c5054', placeable: false },
  8: { id: 8, name: 'Snow Block', short: 'SN', color: '#e4f0f4', placeable: true },
  9: { id: 9, name: 'Oak Planks', short: 'PL', color: '#bd8e4b', placeable: true },
  10: { id: 10, name: 'Crafting Table', short: 'CT', color: '#9c673a', placeable: true },
  11: { id: 11, name: 'Stone Bricks', short: 'BR', color: '#777e83', placeable: true },
  12: { id: 12, name: 'Coal', short: 'CL', color: '#2d3338', placeable: false },
  13: { id: 13, name: 'Sticks', short: 'SK', color: '#b9864b', placeable: false },
  14: { id: 14, name: 'Wooden Pickaxe', short: 'WP', color: '#c28b50', placeable: false },
  15: { id: 15, name: 'Stone Pickaxe', short: 'SP', color: '#a5a9ac', placeable: false },
  16: { id: 16, name: 'Apple', short: 'AP', color: '#d94b42', placeable: false },
  17: { id: 17, name: 'Bedrock', short: 'BD', color: '#292d32', placeable: false },
  18: { id: 18, name: 'Cactus', short: 'CA', color: '#2e8a48', placeable: true },
  19: { id: 19, name: 'Yellow Flower', short: 'YF', color: '#f2ce42', placeable: true },
  20: { id: 20, name: 'Red Flower', short: 'RF', color: '#d83d48', placeable: true },
  21: { id: 21, name: 'Wool', short: 'WO', color: '#e9e5da', placeable: true },
  22: { id: 22, name: 'Raw Pork', short: 'PK', color: '#e58d9a', placeable: false },
  23: { id: 23, name: 'Raw Beef', short: 'BF', color: '#b84f4d', placeable: false },
  24: { id: 24, name: 'Leather', short: 'LE', color: '#845732', placeable: false },
  25: { id: 25, name: 'Raw Chicken', short: 'CK', color: '#e9cbb5', placeable: false },
  26: { id: 26, name: 'Feather', short: 'FE', color: '#f1f1eb', placeable: false },
  27: { id: 27, name: 'Seeds', short: 'SE', color: '#9fa44b', placeable: false },
  28: { id: 28, name: 'Raw Mutton', short: 'MT', color: '#d78386', placeable: false },
  29: { id: 29, name: 'Short Grass', short: 'SG', color: '#409e2e', placeable: false },
  30: { id: 30, name: 'Tall Grass', short: 'TG', color: '#328a25', placeable: false },
  32: { id: 32, name: 'Water', short: 'WA', color: '#2e83b8', placeable: false },
};

export function itemInfo(id: number): ItemInfo {
  return ITEMS[id] || { id, name: 'Unknown item', short: '??', color: '#6a737d', placeable: false };
}
