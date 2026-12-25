import { gameLabel } from './fmt.js';

export const state = {
  frame: null,
  laps: [],
  connected: false,
  socket: null,
  activeTab: 'live',
};

export function emit(name, detail) {
  window.dispatchEvent(new CustomEvent(name, { detail }));
}

export function onFrame(handler) {
  window.addEventListener('frame', (event) => handler(event.detail));
}

export function onLapsChanged(handler) {
  window.addEventListener('laps-changed', () => handler(state.laps));
}

function updateHeader() {
  const status = document.getElementById('status');
  const statusText = document.getElementById('status-text');
  const context = document.getElementById('context');
  if (!status || !statusText || !context) return;

  const frame = state.frame;
  const live = Boolean(state.connected && frame && frame.live);
  status.classList.toggle('is-live', live);
  status.classList.toggle('is-off', !state.connected);

  if (!state.connected) {
    statusText.textContent = 'нет связи с сервером';
  } else if (live) {
    statusText.textContent = 'телеметрия идёт';
  } else {
    statusText.textContent = 'ПК на связи · ждём игру';
  }

  if (frame && frame.track) {
    const parts = [frame.track, frame.car, gameLabel(frame.game)].filter(Boolean);
    context.textContent = parts.join(' · ');
  } else if (frame && frame.game) {
    context.textContent = `${gameLabel(frame.game)} · машина в гараже или меню`;
  } else {
    context.textContent = 'Игра не запущена — запустите ACC, AC, AC Evo, AC Rally или AMS2';
  }
}

function applyFrame(frame) {
  state.frame = frame;
  updateHeader();
  emit('frame', frame);
}

export async function fetchLaps() {
  try {
    const response = await fetch('/api/laps', { cache: 'no-store' });
    if (!response.ok) return;
    const data = await response.json();
    state.laps = Array.isArray(data.laps) ? data.laps : [];
    emit('laps-changed', state.laps);
  } catch (error) {
    console.warn('не удалось получить список кругов', error);
  }
}

export function connectSocket() {
  if (state.socket && state.socket.readyState <= 1) return;
  const protocol = location.protocol === 'https:' ? 'wss' : 'ws';
  const socket = new WebSocket(`${protocol}://${location.host}/ws`);
  state.socket = socket;

  socket.addEventListener('open', () => {
    state.connected = true;
    updateHeader();
    void fetchLaps();
  });

  socket.addEventListener('message', (event) => {
    let message;
    try {
      message = JSON.parse(event.data);
    } catch {
      return;
    }
    if (message.type === 'live' && message.frame) {
      applyFrame(message.frame);
    } else if (message.type === 'lap') {
      void fetchLaps();
      emit('lap-finished', message.lap);
    }
  });

  socket.addEventListener('close', () => {
    state.connected = false;
    state.socket = null;
    updateHeader();
    setTimeout(connectSocket, 1500);
  });

  socket.addEventListener('error', () => {
    socket.close();
  });
}
