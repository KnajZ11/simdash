import {
  EMPTY,
  clamp01,
  fmtDelta,
  fmtGap,
  fmtInt,
  fmtLap,
  fmtNum,
  fmtSteer,
  gameLabel,
  isNum,
  tyreClass,
} from './fmt.js';
import { onFrame, state } from './store.js';

const WHEELS = ['Перед лев.', 'Перед прав.', 'Зад лев.', 'Зад прав.'];
const RPM_SEGMENTS = 18;

function shell(container) {
  container.innerHTML = `
    <div class="live-grid">
      <div class="card cluster" id="live-cluster">
        <div class="cluster-top">
          <div class="gear-box">
            <span class="label">Передача</span>
            <span class="gear-big mono" id="live-gear">—</span>
          </div>
          <div class="speed-box">
            <span class="speed-big mono" id="live-speed">—</span>
            <span class="speed-unit">км/ч</span>
          </div>
        </div>
        <div class="rpm-box">
          <div class="rpm-read">
            <span class="label">Обороты</span>
            <span class="rpm-value"><b class="mono" id="live-rpm">—</b> <span class="dim">об/мин</span></span>
          </div>
          <div class="rpm-bar" id="live-rpm-bar"></div>
        </div>
        <div class="pedal-row">
          <div class="pedal">
            <span class="label">Газ</span>
            <div class="pedal-track"><div class="pedal-fill gas" id="live-throttle"></div></div>
            <span class="mono" id="live-throttle-text">—</span>
          </div>
          <div class="pedal">
            <span class="label">Тормоз</span>
            <div class="pedal-track"><div class="pedal-fill brk" id="live-brake"></div></div>
            <span class="mono" id="live-brake-text">—</span>
          </div>
        </div>
        <div class="cluster-foot">
          <div class="kv"><span class="label">Руль</span><span class="mono" id="live-steer">—</span></div>
          <div class="kv"><span class="label">Топливо</span><span class="mono" id="live-fuel">—</span></div>
          <div>
            <div class="fuel-bar" id="live-fuel-bar"><div id="live-fuel-fill"></div></div>
            <div class="label" id="live-fuel-cap" style="margin-top:5px">бак —</div>
          </div>
        </div>
      </div>

      <div class="card lap-card" id="live-lap-card">
        <h2>Круг</h2>
        <div class="lap-times">
          <div class="cell"><span>Текущий</span><strong class="mono" id="live-lap-cur">—</strong></div>
          <div class="cell"><span>Последний</span><strong class="mono" id="live-lap-last">—</strong></div>
          <div class="cell"><span>Лучший</span><strong class="mono good" id="live-lap-best">—</strong></div>
          <div class="cell"><span>Дельта</span><strong class="mono" id="live-delta">—</strong></div>
        </div>
        <div class="lap-meta">
          <span>Круги <b class="mono" id="live-laps">—</b></span>
          <span>Позиция <b class="mono" id="live-pos">—</b></span>
          <span>Впереди <b class="mono" id="live-gap-a">—</b></span>
          <span>Позади <b class="mono" id="live-gap-b">—</b></span>
        </div>
      </div>

      <div class="card tyres-card" id="live-tyres-card">
        <h2>Шины и тормоза</h2>
        <div class="tyre-grid" id="live-tyres"></div>
      </div>

      <div class="card offline-card" id="live-offline" hidden>
        <h3 id="live-offline-title">Ждём телеметрию</h3>
        <p id="live-offline-text"></p>
      </div>
    </div>
  `;
}

const el = (id) => document.getElementById(id);

function buildTyres() {
  const grid = el('live-tyres');
  grid.innerHTML = WHEELS.map(
    (name, index) => `
      <div class="tyre" data-wheel="${index}">
        <div class="tyre-top">
          <span class="tyre-name">${name}</span>
        </div>
        <div class="tyre-temp mono" data-role="temp">—</div>
        <div class="tyre-sub">
          <span>давл. <b class="mono" data-role="pressure">—</b></span>
          <span>диск <b class="mono" data-role="brake">—</b></span>
        </div>
        <div class="wear-track"><div class="wear-fill" data-role="wear-fill"></div></div>
        <div class="tyre-sub">
          <span>износ <b class="mono" data-role="wear">—</b></span>
        </div>
      </div>`,
  ).join('');
}

function buildRpmBar() {
  const bar = el('live-rpm-bar');
  bar.innerHTML = Array.from({ length: RPM_SEGMENTS }, () => '<span class="rpm-seg"></span>').join('');
}

function setText(id, value) {
  const node = el(id);
  if (node) node.textContent = value;
}

function updateTyres(frame) {
  const blocks = el('live-tyres').querySelectorAll('.tyre');
  blocks.forEach((block, index) => {
    const temp = frame.tyreTempC?.[index];
    const tempNode = block.querySelector('[data-role="temp"]');
    if (tempNode) {
      tempNode.textContent = isNum(temp) && temp > 0 ? `${temp.toFixed(1)}°` : EMPTY;
      tempNode.className = `tyre-temp mono ${tyreClass(temp)}`;
    }
    const pressure = frame.tyrePressurePsi?.[index];
    const pressureNode = block.querySelector('[data-role="pressure"]');
    if (pressureNode) pressureNode.textContent = isNum(pressure) ? `${pressure.toFixed(1)} psi` : EMPTY;
    const brake = frame.brakeTempC?.[index];
    const brakeNode = block.querySelector('[data-role="brake"]');
    if (brakeNode) brakeNode.textContent = isNum(brake) ? `${Math.round(brake)}°` : EMPTY;
    const wear = frame.tyreWear?.[index];
    const wearNode = block.querySelector('[data-role="wear"]');
    const wearFill = block.querySelector('[data-role="wear-fill"]');
    if (wearNode) wearNode.textContent = isNum(wear) ? `${Math.round(clamp01(wear) * 100)}%` : EMPTY;
    if (wearFill) wearFill.style.width = isNum(wear) ? `${(1 - clamp01(wear)) * 100}%` : '0%';
  });
}

function updateLive(frame) {
  const cards = ['live-cluster', 'live-lap-card', 'live-tyres-card'];
  const offline = el('live-offline');
  const live = Boolean(frame && frame.live);

  cards.forEach((id) => {
    const node = el(id);
    if (node) node.hidden = !live;
  });
  offline.hidden = live;

  if (!live) {
    const title = el('live-offline-title');
    const text = el('live-offline-text');
    if (frame && frame.game) {
      title.textContent = `${gameLabel(frame.game)} найден, живых замеров нет`;
      text.textContent = 'Обычно так в гараже, на паузе или во время загрузки. Зайдите в сессию и выедьте на трассу.';
    } else {
      title.textContent = 'Игра не запущена';
      text.textContent = 'Запустите ACC, AC, AC Evo, AC Rally или AMS2 на этом ПК и зайдите в сессию — данные появятся сами.';
    }
    setText('live-gear', EMPTY);
    setText('live-speed', EMPTY);
    setText('live-rpm', EMPTY);
    setText('live-throttle-text', EMPTY);
    setText('live-brake-text', EMPTY);
    return;
  }

  setText('live-gear', frame.gear || EMPTY);
  setText('live-speed', fmtNum(frame.speedKmh, 0));
  setText('live-rpm', fmtInt(frame.rpm));

  const ratio = frame.maxRpm > 0 ? clamp01(frame.rpm / frame.maxRpm) : 0;
  const lit = Math.round(ratio * RPM_SEGMENTS);
  const bar = el('live-rpm-bar');
  bar.classList.toggle('is-redline', ratio >= 0.97);
  bar.querySelectorAll('.rpm-seg').forEach((segment, index) => {
    const hot = index >= RPM_SEGMENTS - 3;
    const mid = index >= RPM_SEGMENTS - 6 && !hot;
    segment.className = `rpm-seg${index < lit ? ' on' : ''}${hot ? ' hot' : mid ? ' mid' : ''}`;
  });

  const throttle = clamp01(isNum(frame.throttle) ? frame.throttle : 0);
  const brake = clamp01(isNum(frame.brake) ? frame.brake : 0);
  el('live-throttle').style.width = `${throttle * 100}%`;
  el('live-brake').style.width = `${brake * 100}%`;
  setText('live-throttle-text', `${Math.round(throttle * 100)}%`);
  setText('live-brake-text', `${Math.round(brake * 100)}%`);
  setText('live-steer', frame.steerDeg === null || frame.steerDeg === undefined ? EMPTY : fmtSteer(frame.steerDeg));

  setText('live-fuel', fmtFuelValue(frame.fuelL));
  const capacity = frame.fuelCapacityL;
  const fill = el('live-fuel-fill');
  if (isNum(capacity) && capacity > 0) {
    const share = clamp01(frame.fuelL / capacity);
    fill.style.width = `${share * 100}%`;
    el('live-fuel-bar').classList.toggle('is-low', share < 0.15);
    setText('live-fuel-cap', `бак ${fmtNum(capacity, 1)} л`);
  } else {
    fill.style.width = '0%';
    el('live-fuel-bar').classList.remove('is-low');
    setText('live-fuel-cap', 'бак —');
  }

  const lapBestText = fmtLap(frame.lapBestMs);
  setText('live-lap-cur', fmtLap(frame.lapCurrentMs));
  setText('live-lap-last', fmtLap(frame.lapLastMs));
  setText('live-lap-best', lapBestText);
  const bestNode = el('live-lap-best');
  if (bestNode) bestNode.className = `mono${lapBestText === EMPTY ? '' : ' good'}`;
  const delta = el('live-delta');
  if (isNum(frame.deltaMs)) {
    delta.textContent = fmtDelta(frame.deltaMs);
    delta.className = `mono ${frame.deltaMs <= 0 ? 'good' : 'bad'}`;
  } else {
    delta.textContent = EMPTY;
    delta.className = 'mono';
  }
  setText('live-laps', frame.lapsCompleted ?? EMPTY);
  setText('live-pos', frame.position ?? EMPTY);
  setText('live-gap-a', fmtGap(frame.gapAheadMs));
  setText('live-gap-b', fmtGap(frame.gapBehindMs));

  updateTyres(frame);
}

function fmtFuelValue(value) {
  if (!isNum(value)) return EMPTY;
  return `${value.toFixed(1)} л`;
}

export function initLive(container) {
  shell(container);
  buildRpmBar();
  buildTyres();
  updateLive(state.frame);
  onFrame(updateLive);
}
