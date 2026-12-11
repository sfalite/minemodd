import { itemInfo } from './items.js';
import { itemIconDataUrl } from './textures.js';

type PlayerView = {
  x: number; y: number; z: number; health: number; hunger: number; thirst: number; xp: number;
  slots: number[]; counts: number[]; selected: number; craftSlots: number[]; craftCounts: number[]; craftingTableOpen?: boolean; air?: number;
  notice: string; noticeUntil: number; mineProgress: number; dead?: boolean;
};

const DAY_TICKS = 24_000;
const LOG = 4, PLANKS = 9, CRAFTING_TABLE = 10, STICKS = 13, COAL = 12, SAND = 6, COBBLESTONE = 41, SANDSTONE = 40, STONE_BRICKS = 11, TORCH = 45, FURNACE = 47;
type InventoryAction = (from: number, to: number, mode?: number) => void;

function countItem(p: PlayerView, id: number): number {
  let count = 0;
  for (let i = 0; i < p.slots.length; i++) if (p.slots[i] === id) count += p.counts[i] || 0;
  return count;
}

function craftPreview(grid: number[], tableMode = false, counts: number[] = []): { item: number; amount: number } | null {
  const make = (item: number, perRecipe: number, consumed: number[]): { item: number; amount: number } | null => {
    const runs = consumed.length ? Math.max(0, Math.min(...consumed.map((index) => Math.floor(counts[index] ?? 1)))) : 1;
    return runs > 0 ? { item, amount: perRecipe * runs } : null;
  };
  const size = tableMode ? 9 : 4;
  const active = grid.slice(0, size);
  const occupied = active.map((id, index) => id > 0 ? index : -1).filter((index) => index >= 0);
  if (occupied.length === 1) {
    const logToPlanks: Record<number, number> = { 4: PLANKS, 68: 100, 70: 101, 90: 102, 92: 103, 94: 104, 146: 147, 126: 128, 96: 105 };
    const output = logToPlanks[active[occupied[0]]];
    if (output !== undefined) return make(output, 4, [occupied[0]]);
  }
  const starts = tableMode ? [0, 1, 3, 4] : [0];
  for (const topLeft of starts) {
    const row = tableMode ? Math.floor(topLeft / 3) : 0;
    const col = tableMode ? topLeft % 3 : 0;
    const cells = tableMode ? [row * 3 + col, row * 3 + col + 1, (row + 1) * 3 + col, (row + 1) * 3 + col + 1] : [0, 1, 2, 3];
    if (occupied.length === 4 && cells.every((index) => [PLANKS, 100, 101, 102, 103, 104, 105, 128, 147].includes(active[index])) && new Set(cells.map((index) => active[index])).size === 1) return make(CRAFTING_TABLE, 1, cells);
  }
  if (occupied.length === 2 && occupied.every((index) => [PLANKS, 100, 101, 102, 103, 104, 105, 128, 147].includes(active[index])) && active[occupied[0]] === active[occupied[1]]) {
    const [a, b] = occupied;
    const width = tableMode ? 3 : 2;
    if ((Math.floor(a / width) === Math.floor(b / width) && Math.abs(a - b) === 1) || Math.abs(a - b) === width) return make(STICKS, 4, [a, b]);
  }
  if (occupied.length === 2) {
    const coalIndex = occupied.find((index) => active[index] === COAL);
    const stickIndex = occupied.find((index) => active[index] === STICKS);
    const width = tableMode ? 3 : 2;
    if (coalIndex !== undefined && stickIndex !== undefined && Math.abs(coalIndex - stickIndex) === width && Math.floor(coalIndex / width) < Math.floor(stickIndex / width)) return make(TORCH, 4, [coalIndex, stickIndex]);
  }
  if (occupied.length === 3 && occupied.every((index) => active[index] === 140)) {
    const width = tableMode ? 3 : 2;
    const rows = occupied.map((index) => Math.floor(index / width));
    const cols = occupied.map((index) => index % width);
    if ((rows.every((value) => value === rows[0]) && Math.max(...cols) - Math.min(...cols) === 2) || (cols.every((value) => value === cols[0]) && Math.max(...rows) - Math.min(...rows) === 2)) return make(141, 1, occupied);
  }
  if (occupied.length === 2 && occupied.some((index) => active[index] === 28) && occupied.some((index) => active[index] === 141)) {
    const [a,b] = occupied, width = tableMode ? 3 : 2;
    if ((Math.floor(a / width) === Math.floor(b / width) && Math.abs(a-b) === 1) || Math.abs(a-b) === width) return make(143, 2, occupied);
  }
  if (occupied.length === 4) {
    const starts = tableMode ? [0, 1, 3, 4] : [0];
    for (const topLeft of starts) {
      const row = tableMode ? Math.floor(topLeft / 3) : 0, col = tableMode ? topLeft % 3 : 0;
      const cells = tableMode ? [row*3+col, row*3+col+1, (row+1)*3+col, (row+1)*3+col+1] : [0,1,2,3];
      if (!cells.every((index) => occupied.includes(index))) continue;
      if (cells.every((index) => active[index] === COBBLESTONE)) return make(STONE_BRICKS, 4, cells);
      if (cells.every((index) => active[index] === SAND)) return make(SANDSTONE, 4, cells);
      if (cells.every((index) => active[index] === 118)) return make(119, 4, cells);
      if (cells.every((index) => active[index] === 40)) return make(121, 4, cells);
      if (cells.every((index) => active[index] === 59)) return make(136, 4, cells);
      if (cells.every((index) => active[index] === 76)) return make(135, 4, cells);
      if (cells.every((index) => active[index] === 133)) return make(134, 1, cells);
      if (cells.every((index) => active[index] === 56)) return make(122, 4, cells);
      if (cells.every((index) => active[index] === 6)) return make(121, 4, cells);
      if (cells.filter((index) => active[index] === 41).length === 3 && cells.filter((index) => active[index] === 60).length === 1) return make(120, 4, cells);
      if (cells.filter((index) => active[index] === 123).length === 3 && cells.filter((index) => active[index] === 130).length === 1) return make(124, 1, cells);
    }
  }
  if (tableMode && occupied.length === 9 && active.every((item) => item === 58)) return make(125, 1, occupied);
  if (tableMode && occupied.length === 8) {
    const ring = [0,1,2,3,5,6,7,8];
    if (ring.every((index) => active[index] === COBBLESTONE) && active[4] === 0) return make(FURNACE, 1, ring);
  }
  if (tableMode && occupied.length === 5) {
    const woodPick = [PLANKS, 100, 101, 102, 103, 104, 105, 128, 147].includes(active[0]) && active[1] === active[0] && active[2] === active[0] && active[4] === STICKS && active[7] === STICKS;
    const stonePick = active[0] === COBBLESTONE && active[1] === COBBLESTONE && active[2] === COBBLESTONE && active[4] === STICKS && active[7] === STICKS;
    if (woodPick) return make(14, 1, [0, 1, 2, 4, 7]);
    if (stonePick) return make(15, 1, [0, 1, 2, 4, 7]);
  }
  return null;
}

export function createUI(onSelect: (slot: number) => void, onCraft: (recipe: number) => void, onInventoryAction: InventoryAction, onCloseInventory: () => void = () => {}, onRespawn: () => void = () => {}) {
  const hotbar = document.getElementById('hotbar') as HTMLDivElement;
  const healthIcons = document.getElementById('health-icons') as HTMLDivElement;
  const hungerIcons = document.getElementById('hunger-icons') as HTMLDivElement;
  const healthValue = document.getElementById('health-value') as HTMLSpanElement;
  const hungerValue = document.getElementById('hunger-value') as HTMLSpanElement;
  const thirstValue = document.getElementById('thirst-value') as HTMLSpanElement;
  const thirstFill = document.getElementById('thirst-fill') as HTMLDivElement;
  const status = document.getElementById('status') as HTMLDivElement;
  const message = document.getElementById('message') as HTMLDivElement;
  const miningProgress = document.getElementById('mining-progress') as HTMLDivElement;
  const miningProgressFill = document.getElementById('mining-progress-fill') as HTMLDivElement;
  const craftPanel = document.getElementById('craft-panel') as HTMLDivElement;
  const craftToggle = document.getElementById('craft-toggle') as HTMLButtonElement;
  const mainInventory = document.getElementById('main-inventory') as HTMLDivElement;
  const inventoryHotbar = document.getElementById('inventory-hotbar') as HTMLDivElement;
  const craftGrid = document.getElementById('craft-grid') as HTMLDivElement;
  const craftOutput = document.getElementById('craft-output') as HTMLButtonElement;
  const xpLevel = document.getElementById('xp-level') as HTMLSpanElement;
  const xpFill = document.getElementById('xp-fill') as HTMLDivElement;
  const airHud = document.getElementById('air-hud') as HTMLDivElement;
  const airIcons = document.getElementById('air-icons') as HTMLDivElement;
  const airBubbles: HTMLSpanElement[] = [];
  const slots: HTMLButtonElement[] = [];
  const panelSlots = new Map<number, HTMLButtonElement>();
  const gridSlots: HTMLButtonElement[] = [];
  const hearts: HTMLSpanElement[] = [];
  const hungerPoints: HTMLSpanElement[] = [];
  let open = false;
  let tableMode = false;
  let selectedAddress: number | null = null;
  let selectedAddressIsSource = false;
  let latestPlayerView: PlayerView | null = null;
  let deathVisible = false;
  const deathScreen = document.createElement('div');
  deathScreen.id = 'death-screen';
  deathScreen.className = 'death-screen hidden';
  deathScreen.setAttribute('role', 'dialog');
  deathScreen.setAttribute('aria-modal', 'true');
  deathScreen.setAttribute('aria-labelledby', 'death-title');
  deathScreen.innerHTML = '<div class="death-card"><small>MODDCRAFT</small><h1 id="death-title">You Died</h1><p>Your inventory was dropped.</p><button id="respawn-button" type="button">Respawn</button></div>';
  document.body.appendChild(deathScreen);
  const respawnButton = deathScreen.querySelector<HTMLButtonElement>('#respawn-button')!;
  respawnButton.addEventListener('click', (event) => {
    event.preventDefault(); event.stopPropagation();
    if (!deathVisible || respawnButton.disabled) return;
    respawnButton.disabled = true; respawnButton.textContent = 'Respawning…'; onRespawn();
    window.setTimeout(() => { if (deathVisible) { respawnButton.disabled = false; respawnButton.textContent = 'Respawn'; } }, 1200);
  });

  for (let i = 0; i < 10; i++) {
    const heart = document.createElement('span');
    heart.className = 'survival-icon heart empty'; heart.textContent = '♥'; heart.setAttribute('aria-hidden', 'true');
    healthIcons.appendChild(heart); hearts.push(heart);
    const food = document.createElement('span');
    food.className = 'survival-icon food empty'; food.textContent = '🍗'; food.setAttribute('aria-hidden', 'true');
    hungerIcons.appendChild(food); hungerPoints.push(food);
  }
  for (let i = 0; i < 10; i++) {
    const bubble = document.createElement('span');
    bubble.className = 'air-bubble full';
    bubble.textContent = '●';
    bubble.setAttribute('aria-hidden', 'true');
    airIcons.appendChild(bubble);
    airBubbles.push(bubble);
  }

  function setButtonItem(button: HTMLButtonElement, id: number, count: number, keyText = ''): void {
    const info = itemInfo(id);
    const icon = button.querySelector('.item-icon') as HTMLSpanElement;
    const stack = button.querySelector('.item-count') as HTMLSpanElement;
    const key = button.querySelector('.slot-key') as HTMLSpanElement | null;
    icon.textContent = '';
    icon.style.backgroundColor = id ? 'transparent' : 'transparent';
    icon.style.backgroundImage = id ? `url("${itemIconDataUrl(id)}")` : 'none';
    icon.style.backgroundSize = 'contain';
    icon.style.backgroundPosition = 'center';
    icon.style.backgroundRepeat = 'no-repeat';
    icon.style.imageRendering = 'pixelated';
    icon.style.color = id === 8 ? '#23313a' : '#ffffff';
    stack.textContent = count > 0 ? String(count) : '';
    if (key) key.textContent = keyText;
    button.title = id ? `${info.name} × ${count}` : 'Empty slot';
    button.setAttribute('aria-label', button.title);
  }

  for (let i = 0; i < 9; i++) {
    const button = document.createElement('button');
    button.className = 'slot'; button.type = 'button'; button.dataset.slot = String(i);
    button.innerHTML = `<span class="slot-key">${i + 1}</span><span class="item-icon"></span><span class="item-count"></span>`;
    button.addEventListener('click', (event) => { event.preventDefault(); if (!open) onSelect(i); });
    hotbar.appendChild(button); slots.push(button);
  }

  function makeInventorySlot(index: number, keyText = ''): HTMLButtonElement {
    const button = document.createElement('button');
    button.className = 'inventory-slot'; button.type = 'button'; button.dataset.invSlot = String(index);
    button.dataset.slotAddress = String(index);
    button.innerHTML = `${keyText ? `<span class="slot-key">${keyText}</span>` : ''}<span class="item-icon"></span><span class="item-count"></span>`;
    button.addEventListener('click', (event) => { event.preventDefault(); handleAddressClick(index); });
    attachDragAndDrop(button, index);
    panelSlots.set(index, button);
    return button;
  }
  for (let i = 9; i < 36; i++) mainInventory.appendChild(makeInventorySlot(i));
  for (let i = 0; i < 9; i++) inventoryHotbar.appendChild(makeInventorySlot(i, String(i + 1)));
  for (let i = 0; i < 9; i++) {
    const button = document.createElement('button');
    button.className = `inventory-slot craft-slot${i >= 4 ? ' craft-slot-extra hidden' : ''}`; button.type = 'button';
    button.dataset.slotAddress = String(36 + i);
    button.innerHTML = '<span class="item-icon"></span><span class="item-count"></span>';
    button.addEventListener('click', (event) => { event.preventDefault(); handleAddressClick(36 + i); });
    attachDragAndDrop(button, 36 + i);
    craftGrid.appendChild(button); gridSlots.push(button);
  }

  function refreshSelection(): void {
    document.querySelectorAll<HTMLButtonElement>('[data-slot-address]').forEach((button) => {
      button.classList.toggle('inventory-selected', Number(button.dataset.slotAddress) === selectedAddress);
    });
  }
  function handleAddressClick(address: number): void {
    if (!open) return;
    if (selectedAddress === null) { selectedAddress = address; selectedAddressIsSource = false; refreshSelection(); return; }
    if (selectedAddress === address) { selectedAddress = null; selectedAddressIsSource = false; refreshSelection(); return; }
    // Support both directions: click an item then its destination, or choose an empty
    // destination first and then click the occupied source (useful for the crafting grid).
    const slotInfo = (slot: number): { id: number; count: number } => {
      if (!latestPlayerView) return { id: 0, count: 0 };
      if (slot < 36) return { id: latestPlayerView.slots[slot] || 0, count: latestPlayerView.counts[slot] || 0 };
      const index = slot - 36;
      return { id: latestPlayerView.craftSlots?.[index] || 0, count: latestPlayerView.craftCounts?.[index] || 0 };
    };
    const first = slotInfo(selectedAddress);
    const second = slotInfo(address);
    if ((first.id === 0 || first.count <= 0) && second.id > 0 && second.count > 0) {
      onInventoryAction(address, selectedAddress, 1);
      selectedAddress = address;
      selectedAddressIsSource = true;
    } else {
      onInventoryAction(selectedAddress, address, 1);
      // Keep the source selected so repeated clicks distribute one item at a time.
      selectedAddressIsSource = true;
    }
    refreshSelection();
  }
  function attachDragAndDrop(button: HTMLButtonElement, address: number): void {
    button.draggable = true;
    button.addEventListener('dragstart', (event) => {
      if (!open || !latestPlayerView) { event.preventDefault(); return; }
      const source = address;
      const info = source < 36
        ? { id: latestPlayerView.slots[source] || 0, count: latestPlayerView.counts[source] || 0 }
        : { id: latestPlayerView.craftSlots?.[source - 36] || 0, count: latestPlayerView.craftCounts?.[source - 36] || 0 };
      if (info.id <= 0 || info.count <= 0) { event.preventDefault(); return; }
      selectedAddress = source;
      selectedAddressIsSource = true;
      refreshSelection();
      if (event.dataTransfer) {
        event.dataTransfer.setData('text/plain', String(source));
        event.dataTransfer.effectAllowed = 'move';
      }
    });
    button.addEventListener('dragover', (event) => {
      if (open) { event.preventDefault(); if (event.dataTransfer) event.dataTransfer.dropEffect = 'move'; }
    });
    button.addEventListener('drop', (event) => {
      if (!open) return;
      event.preventDefault();
      const raw = event.dataTransfer?.getData('text/plain');
      const source = raw === '' || raw === undefined ? selectedAddress : Number(raw);
      if (source !== null && source !== undefined && Number.isInteger(source) && source !== address) {
        onInventoryAction(source, address);
      }
      selectedAddress = null;
      selectedAddressIsSource = false;
      refreshSelection();
    });
  }
  craftOutput.draggable = true;
  craftOutput.addEventListener('dragstart', (event) => {
    if (!open) { event.preventDefault(); return; }
    const output = craftPreview(latestPlayerView?.craftSlots || [], tableMode, latestPlayerView?.craftCounts || []);
    if (!output) { event.preventDefault(); return; }
    if (event.dataTransfer) { event.dataTransfer.setData('text/plain', String(tableMode ? 45 : 40)); event.dataTransfer.effectAllowed = 'copy'; }
  });
  craftOutput.addEventListener('dragover', (event) => { if (open) event.preventDefault(); });
  craftOutput.addEventListener('drop', (event) => {
    // The result is an output, not an ingredient slot. Result-to-inventory dragging
    // starts here and is handled by the inventory slot's drop listener instead.
    if (!open) return;
    event.preventDefault(); event.stopPropagation();
  });
  craftOutput.addEventListener('click', (event) => {
    event.preventDefault(); event.stopPropagation();
    if (!open) return;
    selectedAddress = null; selectedAddressIsSource = false; refreshSelection();
    onInventoryAction(tableMode ? 45 : 40, 0);
  });

  const setCraftOpen = (value: boolean) => {
    const wasOpen = open;
    open = value;
    craftPanel.classList.toggle('hidden', !open);
    craftToggle.classList.toggle('active', open);
    craftToggle.setAttribute('aria-expanded', String(open));
    if (open && document.pointerLockElement) {
      // Inventory is an interactive UI: release the captured mouse immediately so slots can be clicked.
      try { document.exitPointerLock(); } catch { /* Some embedded browsers may already have released it. */ }
    }
    if (!open) { selectedAddress = null; selectedAddressIsSource = false; refreshSelection(); }
    if (wasOpen && !open) onCloseInventory();
  };
  function setCraftingTableMode(value: boolean): void {
    if (tableMode === value) return;
    tableMode = value;
    craftGrid.classList.toggle('craft-grid-3x3', tableMode);
    craftGrid.setAttribute('aria-label', tableMode ? '3 by 3 crafting grid' : '2 by 2 crafting grid');
    const heading = document.querySelector<HTMLHeadingElement>('.crafting-side h3');
    if (heading) heading.textContent = tableMode ? 'Crafting Table' : 'Crafting';
    for (let i = 0; i < gridSlots.length; i++) {
      gridSlots[i].classList.toggle('hidden', !tableMode && i >= 4);
      gridSlots[i].classList.toggle('craft-slot-extra', i >= 4);
    }
  }
  const toggleCraft = () => setCraftOpen(!open);
  craftToggle.addEventListener('click', toggleCraft);
  document.getElementById('craft-close')?.addEventListener('click', () => setCraftOpen(false));

  // Inventory interactions must not bubble into gameplay or toggle the panel again.
  craftPanel.addEventListener('pointerdown', (event) => event.stopPropagation());
  craftPanel.addEventListener('click', (event) => event.stopPropagation());
  const recipes = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-craft]'));
  const recipeOutputIds: Record<number, number> = { 1: PLANKS, 2: STICKS, 3: CRAFTING_TABLE, 4: 14, 5: 15, 6: TORCH, 7: SANDSTONE, 8: STONE_BRICKS, 9: FURNACE, 12: 168, 13: 169, 14: 170, 15: 171, 16: 133, 17: 119, 18: 141, 19: 143, 20: 134 };
  for (const button of recipes) {
    const recipeId = Number(button.dataset.craft);
    const recipeIcon = button.querySelector('.recipe-icon') as HTMLSpanElement | null;
    if (recipeIcon && recipeOutputIds[recipeId]) {
      recipeIcon.textContent = '';
      recipeIcon.style.backgroundImage = `url("${itemIconDataUrl(recipeOutputIds[recipeId])}")`;
      recipeIcon.style.backgroundSize = 'contain';
      recipeIcon.style.backgroundPosition = 'center';
      recipeIcon.style.backgroundRepeat = 'no-repeat';
      recipeIcon.style.imageRendering = 'pixelated';
    }
    button.addEventListener('pointerdown', (event) => event.stopPropagation());
    button.addEventListener('click', (event) => {
      event.preventDefault(); event.stopPropagation();
      if (!open) setCraftOpen(true);
      onCraft(recipeId);
      // Keep the inventory open for repeated crafting; only E or the close button closes it.
      if (!open) setCraftOpen(true);
    });
  }

  function update(p: PlayerView, fps: number, time: number) {
    latestPlayerView = p;
    if (selectedAddress !== null && selectedAddressIsSource) {
      const address = selectedAddress;
      const item = address < 36 ? (p.slots[address] || 0) : (p.craftSlots?.[address - 36] || 0);
      const count = address < 36 ? (p.counts[address] || 0) : (p.craftCounts?.[address - 36] || 0);
      if (item <= 0 || count <= 0) { selectedAddress = null; selectedAddressIsSource = false; refreshSelection(); }
    }
    const shouldShowDeath = !!p.dead;
    if (shouldShowDeath !== deathVisible) {
      deathVisible = shouldShowDeath;
      deathScreen.classList.toggle('hidden', !deathVisible);
      if (deathVisible) {
        respawnButton.disabled = false; respawnButton.textContent = 'Respawn';
        if (document.pointerLockElement) { try { document.exitPointerLock(); } catch { /* Not supported in some embeds. */ } }
      }
    }
    for (let i = 0; i < 9; i++) {
      const id = p.slots[i] || 0;
      setButtonItem(slots[i], id, p.counts[i] || 0, String(i + 1));
      slots[i].classList.toggle('selected', i === p.selected);
    }
    for (const [address, button] of panelSlots) {
      const itemId = p.slots[address] || 0;
      setButtonItem(button, itemId, p.counts[address] || 0, address < 9 ? String(address + 1) : '');
      button.draggable = open && itemId > 0 && (p.counts[address] || 0) > 0;
    }
    setCraftingTableMode(!!p.craftingTableOpen);
    for (let i = 0; i < 9; i++) {
      const itemId = p.craftSlots?.[i] || 0;
      setButtonItem(gridSlots[i], itemId, p.craftCounts?.[i] || 0);
      gridSlots[i].draggable = open && (tableMode || i < 4) && itemId > 0 && (p.craftCounts?.[i] || 0) > 0;
    }
    const output = craftPreview(p.craftSlots || [], tableMode, p.craftCounts || []);
    craftOutput.draggable = open && !!output;
    setButtonItem(craftOutput, output?.item || 0, output?.amount || 0);
    craftOutput.classList.toggle('craft-ready', !!output);
    refreshSelection();

    for (let i = 0; i < hearts.length; i++) {
      const points = Math.max(0, Math.min(2, p.health - i * 2));
      hearts[i].className = `survival-icon heart ${points >= 2 ? 'full' : points === 1 ? 'half' : 'empty'}`;
    }
    for (let i = 0; i < hungerPoints.length; i++) {
      const points = Math.max(0, Math.min(2, p.hunger - i * 2));
      hungerPoints[i].className = `survival-icon food ${points >= 2 ? 'full' : points === 1 ? 'half' : 'empty'}`;
    }
    healthValue.textContent = `${p.health}/20`; hungerValue.textContent = `${p.hunger}/20`;
    const thirst = Math.max(0, Math.min(20, Math.floor(Number(p.thirst ?? 20))));
    thirstValue.textContent = `${thirst}/20`;
    thirstFill.style.width = `${thirst * 5}%`;
    thirstFill.style.filter = thirst <= 4 ? 'saturate(.7) brightness(.82)' : 'none';
    const air = Math.max(0, Math.min(300, Math.floor(p.air ?? 300)));
    airHud.classList.toggle('hidden', air >= 300);
    const fullBubbles = Math.ceil(air / 30);
    for (let i = 0; i < airBubbles.length; i++) {
      const full = i < fullBubbles;
      airBubbles[i].className = `air-bubble ${full ? 'full' : 'empty'}`;
      airBubbles[i].textContent = full ? '●' : '○';
    }

    const xp = Math.max(0, Math.floor(p.xp || 0));
    xpLevel.textContent = `LV ${Math.floor(xp / 100)}`;
    xpFill.style.width = `${xp % 100}%`;
    const phase = (time % DAY_TICKS) / DAY_TICKS;
    const daylight = Math.max(0, Math.sin((phase + 0.25) * Math.PI * 2));
    const dayNumber = Math.floor(time / DAY_TICKS) + 1;
    const timeName = daylight > 0.08 ? 'DAY' : 'NIGHT';
    status.textContent = `XYZ ${p.x.toFixed(1)}, ${p.y.toFixed(1)}, ${p.z.toFixed(1)}  ·  ${timeName} ${dayNumber}  ·  ${Math.round(fps)} FPS`;
    const notice = time < p.noticeUntil ? p.notice : '';
    message.textContent = notice;
    message.classList.toggle('hidden', !notice);
    const progress = Math.max(0, Math.min(1, p.mineProgress || 0));
    miningProgress.classList.toggle('hidden', progress <= 0);
    miningProgress.setAttribute('aria-valuenow', String(Math.round(progress * 100)));
    miningProgressFill.style.width = `${Math.round(progress * 100)}%`;

    const available: Record<number, boolean> = {
      1: countItem(p, 4) >= 1,
      2: countItem(p, 9) >= 2,
      3: countItem(p, 9) >= 4,
      4: countItem(p, 9) >= 3 && countItem(p, 13) >= 2,
      5: countItem(p, 3) >= 3 && countItem(p, 13) >= 2,
      16: countItem(p, 132) >= 2,
      17: countItem(p, 118) >= 4,
      18: countItem(p, 140) >= 3,
      19: countItem(p, 28) >= 1 && countItem(p, 141) >= 1,
      20: countItem(p, 133) >= 4,
    };
    for (const recipe of recipes) {
      const id = Number(recipe.dataset.craft);
      recipe.classList.toggle('ready', !!available[id]);
      recipe.setAttribute('aria-disabled', String(!available[id]));
    }
  }

  return { update, toggleCraft, setCraftOpen, setCraftingTableMode, isCraftOpen: () => open, isDead: () => deathVisible };
}
