/** In-game region/server picker for modd.io. It uses the platform's supported room APIs. */
import { pageRooms, switchRoom } from '@moddio/client/browser';

type RegionId = 'na' | 'sa' | 'eu' | 'asia';
type RegionInfo = { id: RegionId; name: string };
type RoomInfo = {
  name: string;
  label: string;
  players: number;
  maxPlayers: number;
  versionLabel: string;
  full: boolean;
  spectators: number;
  region: RegionId | null;
};
type RoomsSnapshot = {
  current: string | null;
  region: RegionId | null;
  regions: RegionInfo[];
  rooms: RoomInfo[];
};

function el<T extends HTMLElement>(id: string): T {
  const value = document.getElementById(id);
  if (!value) throw new Error(`Missing server menu element #${id}`);
  return value as T;
}

export function createServerMenu(onOpen?: () => void, onEnterCurrentRoom?: () => void) {
  const toggleButton = el<HTMLButtonElement>('server-menu-toggle');
  const panel = el<HTMLElement>('server-panel');
  const closeButton = el<HTMLButtonElement>('server-close');
  const refreshButton = el<HTMLButtonElement>('server-refresh');
  const quickPlayButton = el<HTMLButtonElement>('server-quick-play');
  const newServerButton = el<HTMLButtonElement>('server-new');
  const tabs = el<HTMLDivElement>('server-region-tabs');
  const list = el<HTMLDivElement>('server-list');
  const feedback = el<HTMLParagraphElement>('server-feedback');

  let isOpen = false;
  let snapshot: RoomsSnapshot | null = null;
  let selectedRegion: RegionId | null = null;
  let loading = false;

  const setFeedback = (message: string) => { feedback.textContent = message; };

  function setOpen(value: boolean) {
    isOpen = value;
    panel.classList.toggle('hidden', !value);
    toggleButton.classList.toggle('active', value);
    toggleButton.setAttribute('aria-expanded', String(value));
    if (value) {
      // Release pointer lock so the mouse can interact with the menu.
      if (document.pointerLockElement) document.exitPointerLock?.();
      onOpen?.();
      void refresh();
      if (closeButton.offsetParent) closeButton.focus();
      else refreshButton.focus();
    }
  }

  function toggle() { setOpen(!isOpen); }
  function close() { setOpen(false); }

  function switchFailed(reason: unknown) {
    setFeedback(`Could not join server: ${String(reason)}`);
    refreshButton.disabled = false;
  }

  function render() {
    tabs.replaceChildren();
    list.replaceChildren();
    if (!snapshot) {
      const empty = document.createElement('p');
      empty.className = 'server-empty';
      empty.textContent = loading ? 'Loading servers…' : 'The server list has not been loaded yet.';
      list.appendChild(empty);
      return;
    }

    const currentSnapshot = snapshot;
    const regions = currentSnapshot.regions || [];
    // In local dev, pageRooms() can list four regions while the only dev room has region=null.
    const regionRoutingAvailable = regions.length > 0 &&
      (currentSnapshot.region !== null || currentSnapshot.rooms.some((room) => room.region !== null));
    if (!regionRoutingAvailable) {
      const allTab = document.createElement('button');
      allTab.type = 'button';
      allTab.className = 'region-tab active';
      allTab.textContent = 'All servers';
      allTab.disabled = true;
      tabs.appendChild(allTab);
      selectedRegion = null;
    } else {
      // The nearby region is shown first; region names/IDs come from pageRooms(), not a hard-coded list.
      const orderedRegions = [...regions].sort((a, b) => {
        if (a.id === currentSnapshot.region && b.id !== currentSnapshot.region) return -1;
        if (b.id === currentSnapshot.region && a.id !== currentSnapshot.region) return 1;
        return regions.findIndex((item) => item.id === a.id) - regions.findIndex((item) => item.id === b.id);
      });
      if (!selectedRegion || !regions.some((region) => region.id === selectedRegion)) {
        selectedRegion = currentSnapshot.region && regions.some((region) => region.id === currentSnapshot.region)
          ? currentSnapshot.region
          : orderedRegions[0].id;
      }
      for (const region of orderedRegions) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = `region-tab${selectedRegion === region.id ? ' active' : ''}`;
        button.textContent = region.id === currentSnapshot.region ? `${region.name} · Nearest` : region.name;
        button.setAttribute('aria-pressed', String(selectedRegion === region.id));
        button.addEventListener('click', () => {
          selectedRegion = region.id;
          setFeedback('');
          render();
        });
        tabs.appendChild(button);
      }
    }

    const selectedRegionInfo = regions.find((region) => region.id === selectedRegion);
    const regionName = regionRoutingAvailable ? (selectedRegionInfo?.name || 'All servers') : 'Current / local servers';
    const regionRooms = currentSnapshot.rooms.filter((room) => !regionRoutingAvailable || room.region === selectedRegion);
    const heading = document.createElement('div');
    heading.className = 'server-region-heading';
    const headingName = document.createElement('strong');
    headingName.textContent = regionName;
    const headingMeta = document.createElement('span');
    headingMeta.textContent = `${regionRooms.length} ${regionRooms.length === 1 ? 'server' : 'servers'}`;
    heading.append(headingName, headingMeta);
    list.appendChild(heading);

    if (regionRooms.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'server-empty';
      empty.textContent = 'No active servers in this region. You can create one here.';
      list.appendChild(empty);
    }

    for (const room of regionRooms) {
      const row = document.createElement('div');
      row.className = `server-row${currentSnapshot.current === room.name ? ' current' : ''}`;
      const info = document.createElement('div');
      info.className = 'server-row-info';
      const roomName = document.createElement('strong');
      const ordinal = regionRooms.indexOf(room) + 1;
      roomName.textContent = `${selectedRegionInfo?.name || 'Server'} ${ordinal}`;
      const roomMeta = document.createElement('span');
      roomMeta.textContent = `${room.players}/${room.maxPlayers} players${currentSnapshot.current === room.name ? ' · You are here' : room.full ? ' · Full' : ' · Available'}`;
      info.append(roomName, roomMeta);
      const action = document.createElement('button');
      action.type = 'button';
      action.className = 'server-join';
      if (currentSnapshot.current === room.name) {
        action.textContent = 'Play';
        action.classList.add('server-play-current');
        action.setAttribute('aria-label', `Play in current server ${roomName.textContent}`);
        action.addEventListener('click', () => {
          setFeedback('Entering this server…');
          onEnterCurrentRoom?.();
        });
      } else if (room.full) {
        action.textContent = 'Full';
        action.disabled = true;
      } else {
        action.textContent = 'Join';
        action.addEventListener('click', () => {
          setFeedback(`Joining ${roomName.textContent}…`);
          switchRoom(room.name, { onFailed: switchFailed });
        });
      }
      row.append(info, action);
      list.appendChild(row);
    }
  }

  async function refresh() {
    if (loading) return;
    loading = true;
    refreshButton.disabled = true;
    refreshButton.textContent = 'Refreshing…';
    if (!snapshot) render();
    setFeedback('Loading the latest server list…');
    try {
      const loaded = await pageRooms() as RoomsSnapshot;
      snapshot = loaded;
      if (loaded.region) selectedRegion = loaded.region;
      const localDevMode = loaded.regions.length > 0 && !loaded.region && loaded.rooms.length > 0 &&
        loaded.rooms.every((room) => room.region === null);
      if (localDevMode) {
        setFeedback('Local dev room detected. Region switching and creating servers are unavailable in this test mode.');
        quickPlayButton.disabled = true;
        newServerButton.disabled = true;
      } else {
        setFeedback(loaded.region
          ? `Nearest region: ${loaded.regions.find((r) => r.id === loaded.region)?.name || loaded.region}.`
          : 'List updated. Servers are shown using the information provided by the platform.');
        quickPlayButton.disabled = false;
        newServerButton.disabled = false;
      }
      render();
    } catch (error) {
      setFeedback(`Could not load servers: ${error instanceof Error ? error.message : String(error)}`);
      quickPlayButton.disabled = false;
      newServerButton.disabled = false;
      render();
    } finally {
      loading = false;
      refreshButton.disabled = false;
      refreshButton.textContent = 'Refresh list';
      if (!snapshot) render();
    }
  }

  function quickPlay() {
    if (snapshot?.regions.length && snapshot.rooms.length && snapshot.region === null &&
      snapshot.rooms.every((room) => room.region === null)) {
      setFeedback('Server switching is unavailable in local dev mode.');
      return;
    }
    if (snapshot?.region) {
      setFeedback('Finding an available server in your nearest region…');
      switchRoom('region', { region: snapshot.region, onFailed: switchFailed });
    } else {
      setFeedback('Opening a new server…');
      switchRoom('new', { onFailed: switchFailed });
    }
  }

  function createNew() {
    if (snapshot?.regions.length && snapshot.rooms.length && snapshot.region === null &&
      snapshot.rooms.every((room) => room.region === null)) {
      setFeedback('Creating servers is unavailable in local dev mode.');
      return;
    }
    if (selectedRegion) {
      setFeedback(`Creating a server in ${snapshot?.regions.find((region) => region.id === selectedRegion)?.name || selectedRegion}…`);
      switchRoom('new', { region: selectedRegion, onFailed: switchFailed });
    } else {
      setFeedback('Creating a server…');
      switchRoom('new', { onFailed: switchFailed });
    }
  }

  toggleButton.addEventListener('click', toggle);
  closeButton.addEventListener('click', close);
  refreshButton.addEventListener('click', () => { void refresh(); });
  quickPlayButton.addEventListener('click', quickPlay);
  newServerButton.addEventListener('click', createNew);
  panel.addEventListener('pointerdown', (event) => event.stopPropagation());

  return { toggle, open: () => setOpen(true), close, isOpen: () => isOpen, refresh: () => refresh() };
}
