import { initLaps } from './laps.js';
import { initLive } from './live.js';
import { initPit } from './pit.js';
import { connectSocket, emit, state } from './store.js';

const liveNode = document.getElementById('tab-live');
const lapsNode = document.getElementById('tab-laps');
const pitNode = document.getElementById('tab-pit');

if (liveNode) initLive(liveNode);
if (lapsNode) initLaps(lapsNode);
if (pitNode) initPit(pitNode);

function activate(tab) {
  state.activeTab = tab;
  document.querySelectorAll('.tab-btn').forEach((button) => {
    const active = button.dataset.tab === tab;
    button.classList.toggle('is-active', active);
    button.setAttribute('aria-selected', active ? 'true' : 'false');
  });
  document.querySelectorAll('.tab').forEach((section) => {
    section.classList.toggle('is-active', section.id === `tab-${tab}`);
  });
  emit('show', tab);
}

document.querySelectorAll('.tab-btn').forEach((button) => {
  button.addEventListener('click', () => activate(button.dataset.tab));
});

connectSocket();
