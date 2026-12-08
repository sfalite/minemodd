import { itemInfo } from './items.js';

type PlayerView = {
  x: number; y: number; z: number; health: number; hunger: number;
  slots: number[]; counts: number[]; selected: number;
  notice: string; noticeUntil: number; mineProgress: number;
};

const DAY_TICKS = 24_000; // matches the 20 Hz, 20-minute server day

function countItem(p: PlayerView, id: number): number {
  let count = 0;
  for (let i = 0; i < p.slots.length; i++) if (p.slots[i] === id) count += p.counts[i] || 0;
  return count;
}

export function createUI(onSelect: (slot: number) => void, onCraft: (recipe: number) => void) {
  const hotbar = document.getElementById('hotbar') as HTMLDivElement;
  const healthIcons = document.getElementById('health-icons') as HTMLDivElement;
  const hungerIcons = document.getElementById('hunger-icons') as HTMLDivElement;
  const healthValue = document.getElementById('health-value') as HTMLSpanElement;
  const hungerValue = document.getElementById('hunger-value') as HTMLSpanElement;
  const status = document.getElementById('status') as HTMLDivElement;
  const message = document.getElementById('message') as HTMLDivElement;
  const miningProgress = document.getElementById('mining-progress') as HTMLDivElement;
  const miningProgressFill = document.getElementById('mining-progress-fill') as HTMLDivElement;
  const craftPanel = document.getElementById('craft-panel') as HTMLDivElement;
  const craftToggle = document.getElementById('craft-toggle') as HTMLButtonElement;
  const slots: HTMLButtonElement[] = [];
  const hearts: HTMLSpanElement[] = [];
  const hungerPoints: HTMLSpanElement[] = [];
  let open = false;

  for (let i = 0; i < 10; i++) {
    const heart = document.createElement('span');
    heart.className = 'survival-icon heart empty';
    heart.textContent = '♥';
    heart.setAttribute('aria-hidden', 'true');
    healthIcons.appendChild(heart);
    hearts.push(heart);

    const food = document.createElement('span');
    food.className = 'survival-icon food empty';
    food.textContent = '🍗';
    food.setAttribute('aria-hidden', 'true');
    hungerIcons.appendChild(food);
    hungerPoints.push(food);
  }

  for (let i = 0; i < 9; i++) {
    const button = document.createElement('button');
    button.className = 'slot';
    button.type = 'button';
    button.dataset.slot = String(i);
    button.innerHTML = `<span class="slot-key">${i + 1}</span><span class="item-icon"></span><span class="item-count"></span>`;
    button.addEventListener('click', (event) => {
      event.preventDefault();
      onSelect(i);
    });
    hotbar.appendChild(button);
    slots.push(button);
  }

  const setCraftOpen = (value: boolean) => {
    open = value;
    craftPanel.classList.toggle('hidden', !open);
    craftToggle.classList.toggle('active', open);
    craftToggle.setAttribute('aria-expanded', String(open));
  };
  const toggleCraft = () => setCraftOpen(!open);
  craftToggle.addEventListener('click', toggleCraft);
  document.getElementById('craft-close')?.addEventListener('click', () => setCraftOpen(false));

  const recipes = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-craft]'));
  for (const button of recipes) {
    button.addEventListener('click', (event) => {
      event.preventDefault();
      onCraft(Number(button.dataset.craft));
    });
  }

  function update(p: PlayerView, fps: number, time: number) {
    for (let i = 0; i < 9; i++) {
      const id = p.slots[i] || 0;
      const info = itemInfo(id);
      const button = slots[i];
      button.classList.toggle('selected', i === p.selected);
      const icon = button.querySelector('.item-icon') as HTMLSpanElement;
      const count = button.querySelector('.item-count') as HTMLSpanElement;
      icon.textContent = info.short;
      icon.style.background = info.color;
      icon.style.color = id === 8 ? '#23313a' : '#ffffff';
      count.textContent = p.counts[i] > 0 ? String(p.counts[i]) : '';
      button.title = id ? `${info.name} × ${p.counts[i]}` : `Empty slot ${i + 1}`;
      button.setAttribute('aria-label', button.title);
    }

    for (let i = 0; i < hearts.length; i++) {
      const points = Math.max(0, Math.min(2, p.health - i * 2));
      hearts[i].className = `survival-icon heart ${points >= 2 ? 'full' : points === 1 ? 'half' : 'empty'}`;
    }
    for (let i = 0; i < hungerPoints.length; i++) {
      const points = Math.max(0, Math.min(2, p.hunger - i * 2));
      hungerPoints[i].className = `survival-icon food ${points >= 2 ? 'full' : points === 1 ? 'half' : 'empty'}`;
    }
    healthValue.textContent = `${p.health}/20`;
    hungerValue.textContent = `${p.hunger}/20`;

    const phase = (time % DAY_TICKS) / DAY_TICKS;
    const daylight = Math.max(0, Math.sin((phase + 0.25) * Math.PI * 2));
    const dayNumber = Math.floor(time / DAY_TICKS) + 1;
    const timeName = daylight > 0.08 ? 'DAY' : 'NIGHT';
    status.textContent = `XYZ ${p.x.toFixed(1)}, ${p.y.toFixed(1)}, ${p.z.toFixed(1)}  ·  ${timeName} ${dayNumber}  ·  ${Math.round(fps)} FPS`;
    message.textContent = time < p.noticeUntil ? p.notice : 'Hold left click to mine  ·  Right click to place/eat  ·  Space to jump';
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
    };
    for (const recipe of recipes) {
      const id = Number(recipe.dataset.craft);
      recipe.classList.toggle('ready', !!available[id]);
      recipe.setAttribute('aria-disabled', String(!available[id]));
    }
  }

  return { update, toggleCraft, setCraftOpen, isCraftOpen: () => open };
}
