import { drawDeltaChart, drawSpeedChart } from './charts.js';
import {
  EMPTY,
  escapeHtml,
  fmtDelta,
  fmtLap,
  fmtNum,
  fmtTime,
  gameLabel,
  isNum,
  validBadge,
} from './fmt.js';
import { onLapsChanged, state } from './store.js';

let groupKey = '';
let selA = null;
let selB = null;
let userPicked = false;
let compareData = null;
let compareError = null;
let compareLoading = false;
let compareSeq = 0;

const root = () => document.getElementById('tab-laps');

function lapKey(lap) {
  return `${lap.track}\u0000${lap.car}\u0000${lap.game}`;
}

function groupLaps() {
  return state.laps.filter((lap) => lapKey(lap) === groupKey);
}

function buildGroups() {
  const map = new Map();
  for (const lap of state.laps) {
    const key = lapKey(lap);
    const current = map.get(key);
    if (!current || lap.recordedAtMs > current.latest) {
      map.set(key, {
        key,
        label: `${lap.track || 'трасса ?'} · ${lap.car || 'машина ?'} · ${gameLabel(lap.game)}`,
        latest: lap.recordedAtMs,
      });
    }
  }
  return [...map.values()].sort((a, b) => b.latest - a.latest);
}

function ensureSelection() {
  const laps = groupLaps();
  if (!laps.length) {
    selA = null;
    selB = null;
    return;
  }
  const ids = new Set(laps.map((lap) => lap.id));
  if (!ids.has(selA)) {
    const sorted = [...laps].sort((a, b) => {
      const left = isNum(a.lapMs) ? a.lapMs : Number.MAX_SAFE_INTEGER;
      const right = isNum(b.lapMs) ? b.lapMs : Number.MAX_SAFE_INTEGER;
      const validBoost = (a.valid === false ? 1 : 0) - (b.valid === false ? 1 : 0);
      return validBoost || left - right;
    });
    selA = sorted[0]?.id ?? null;
  }
  if (selB !== null && !ids.has(selB)) selB = null;
  if (selB === null) {
    const newestOther = [...laps]
      .sort((a, b) => b.id - a.id)
      .find((lap) => lap.id !== selA);
    selB = newestOther?.id ?? null;
  }
}

function buildShell() {
  const container = root();
  container.innerHTML = `
    <div class="toolbar">
      <label for="laps-group">Сессия</label>
      <select id="laps-group" aria-label="Машина и трасса"></select>
    </div>
    <div class="lap-list" id="laps-list"></div>
    <div id="laps-compare" class="compare"></div>
  `;
  container.querySelector('#laps-group').addEventListener('change', (event) => {
    groupKey = event.target.value;
    selA = null;
    selB = null;
    userPicked = false;
    renderList();
    void requestCompare();
  });
  container.querySelector('#laps-list').addEventListener('click', (event) => {
    const button = event.target.closest('[data-pick]');
    if (!button) return;
    const id = Number(button.dataset.id);
    if (button.dataset.pick === 'a') selA = id;
    else selB = id;
    userPicked = true;
    renderList();
    void requestCompare();
  });
}

function renderList() {
  const container = root();
  const select = container.querySelector('#laps-group');
  const listNode = container.querySelector('#laps-list');
  if (!select || !listNode) return;

  const groups = buildGroups();
  if (!groups.length) {
    select.innerHTML = '<option value="">—</option>';
    listNode.innerHTML = `<div class="card empty">Пока нет записанных кругов. Проедь полный круг — он появится здесь, и можно будет сравнить два круга по дистанции.</div>`;
    renderCompare();
    return;
  }

  if (!groups.some((group) => group.key === groupKey)) {
    groupKey = groups[0].key;
    selA = null;
    selB = null;
  }
  select.innerHTML = groups
    .map(
      (group) =>
        `<option value="${escapeHtml(group.key)}" ${group.key === groupKey ? 'selected' : ''}>${escapeHtml(group.label)}</option>`,
    )
    .join('');

  ensureSelection();
  const laps = groupLaps().sort((a, b) => b.id - a.id);
  listNode.innerHTML = laps
    .map((lap) => {
      const maxSpeed = isNum(lap.maxSpeedKmh) ? `${fmtNum(lap.maxSpeedKmh, 0)} км/ч` : EMPTY;
      const fuel = isNum(lap.fuelUsedL) ? `${fmtNum(lap.fuelUsedL, 1)} л` : EMPTY;
      const isA = lap.id === selA;
      const isB = lap.id === selB;
      return `
        <div class="lap-row${isA ? ' is-a' : ''}${isB ? ' is-b' : ''}">
          <div class="lap-main">
            <span class="lap-num">#${lap.id}</span>
            <span class="lap-time mono">${fmtLap(lap.lapMs)}</span>
            ${validBadge(lap.valid)}
          </div>
          <div class="picks">
            <button type="button" class="pick${isA ? ' active-a' : ''}" data-pick="a" data-id="${lap.id}" aria-label="Круг A">A</button>
            <button type="button" class="pick${isB ? ' active-b' : ''}" data-pick="b" data-id="${lap.id}" aria-label="Круг B">B</button>
          </div>
          <div class="lap-detail">
            <span>макс. ${maxSpeed}</span>
            <span>топливо ${fuel}</span>
            <span>${fmtTime(lap.recordedAtMs)}</span>
            <span>${lap.samples} точек</span>
            ${lap.game === 'fake' ? '<span>демо</span>' : ''}
          </div>
        </div>`;
    })
    .join('');
  renderCompare();
}

function drawCharts() {
  if (!compareData) return;
  const speedCanvas = document.getElementById('cmp-speed');
  const deltaCanvas = document.getElementById('cmp-delta');
  if (speedCanvas) drawSpeedChart(speedCanvas, compareData);
  if (deltaCanvas) drawDeltaChart(deltaCanvas, compareData);
}

function renderCompare() {
  const node = root()?.querySelector('#laps-compare');
  if (!node) return;

  if (selA === null || selB === null) {
    node.innerHTML = `<div class="card empty">Выбери два круга кнопками A и B — покажу разницу по времени, скорости и дистанции.</div>`;
    return;
  }
  if (selA === selB) {
    node.innerHTML = `<div class="card empty">Для сравнения нужны два разных круга: нажми A на одном и B на другом.</div>`;
    return;
  }
  if (compareLoading) {
    node.innerHTML = `<div class="card empty">Считаем сравнение…</div>`;
    return;
  }
  if (compareError) {
    node.innerHTML = `<div class="card empty error">${escapeHtml(compareError)}</div>`;
    return;
  }
  if (!compareData) {
    node.innerHTML = '';
    return;
  }

  const data = compareData;
  const final = data.deltaFinalMs;
  let verdict = EMPTY;
  if (final === 0) verdict = 'одинаковое время';
  else if (isNum(final)) {
    const sec = (Math.abs(final) / 1000).toFixed(3);
    verdict = final < 0 ? `B быстрее на ${sec} с` : `A быстрее на ${sec} с`;
  }
  const speedA = isNum(data.a.maxSpeedKmh) ? `${fmtNum(data.a.maxSpeedKmh, 1)} км/ч` : EMPTY;
  const speedB = isNum(data.b.maxSpeedKmh) ? `${fmtNum(data.b.maxSpeedKmh, 1)} км/ч` : EMPTY;

  node.innerHTML = `
    <div class="card">
      <div class="compare-head">
        <div>
          <span class="compare-title">A #${data.a.id}</span>
          <span class="mono"> ${fmtLap(data.a.lapMs)}</span>
          <span style="color:var(--muted)"> · </span>
          <span class="compare-title">B #${data.b.id}</span>
          <span class="mono"> ${fmtLap(data.b.lapMs)}</span>
        </div>
        <div class="delta-big mono">${verdict}</div>
      </div>
      <div class="compare-grid">
        <div>
          <div class="legend">
            <span><i style="background:#FFB020"></i>A · #${data.a.id}</span>
            <span><i style="background:#5AA9FF"></i>B · #${data.b.id}</span>
            <span>скорость, км/ч</span>
          </div>
          <div class="chart-wrap"><canvas id="cmp-speed"></canvas></div>
        </div>
        <div>
          <div class="legend">
            <span>B − A по дистанции, с</span>
            <span><i style="background:#4ADE80"></i>B быстрее</span>
            <span><i style="background:#FF6B5A"></i>B медленнее</span>
          </div>
          <div class="chart-wrap"><canvas id="cmp-delta"></canvas></div>
        </div>
      </div>
      <div class="compare-stats">
        <span>Макс. скорость: A <b>${speedA}</b> · B <b>${speedB}</b></span>
        <span>Дельта по дистанции: от <b>${fmtDelta(data.minDeltaMs)}</b> до <b>${fmtDelta(data.maxDeltaMs)}</b></span>
        <span>Точек: A <b>${data.a.samples}</b> · B <b>${data.b.samples}</b></span>
        <span>Топливо: A <b>${isNum(data.a.fuelUsedL) ? `${fmtNum(data.a.fuelUsedL, 2)} л` : EMPTY}</b> · B <b>${isNum(data.b.fuelUsedL) ? `${fmtNum(data.b.fuelUsedL, 2)} л` : EMPTY}</b></span>
      </div>
    </div>`;

  requestAnimationFrame(drawCharts);
}

async function requestCompare() {
  compareSeq += 1;
  const seq = compareSeq;
  compareData = null;
  compareError = null;

  if (selA === null || selB === null || selA === selB) {
    compareLoading = false;
    renderCompare();
    return;
  }

  compareLoading = true;
  renderCompare();

  try {
    const response = await fetch(`/api/compare?a=${selA}&b=${selB}`, { cache: 'no-store' });
    const data = await response.json().catch(() => ({}));
    if (seq !== compareSeq) return;
    if (!response.ok) throw new Error(data.error || `ошибка сервера (${response.status})`);
    compareData = data;
    compareError = null;
  } catch (error) {
    if (seq !== compareSeq) return;
    compareData = null;
    compareError = error instanceof Error ? error.message : String(error);
  } finally {
    if (seq === compareSeq) {
      compareLoading = false;
      renderCompare();
    }
  }
}

export function initLaps(container) {
  buildShell();
  onLapsChanged(() => {
    // Пока владелец не выбрал круги вручную, по умолчанию A — лучший,
    // B — самый свежий: сравнение сразу показывает, где потеряно время.
    if (!userPicked) {
      selA = null;
      selB = null;
    }
    renderList();
    void requestCompare();
  });
  renderList();
  void requestCompare();
  window.addEventListener('resize', () => {
    if (state.activeTab === 'laps') drawCharts();
  });
  window.addEventListener('show', (event) => {
    if (event.detail !== 'laps') return;
    renderList();
    if (compareData) requestAnimationFrame(drawCharts);
  });
}
