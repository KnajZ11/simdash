import {
  EMPTY,
  escapeHtml,
  fmtLap,
  fmtNum,
  fmtTime,
  gameLabel,
  isNum,
  validBadge,
} from './fmt.js';
import { onLapsChanged, state } from './store.js';

let mode = 'laps';
let timer = null;
let seq = 0;
let lastPlan = null;

const root = () => document.getElementById('tab-pit');

function shell(container) {
  container.innerHTML = `
    <div class="card">
      <h2>План топлива</h2>
      <div class="pit-inputs">
        <div class="field">
          <label for="pit-remaining">Осталось</label>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            <div class="segmented" id="pit-mode" role="group" aria-label="Единицы остатка">
              <button type="button" data-mode="laps" class="is-active">Круги</button>
              <button type="button" data-mode="minutes">Минуты</button>
            </div>
            <input type="number" id="pit-remaining" min="1" step="1" value="10" inputmode="decimal" aria-label="Сколько осталось">
          </div>
        </div>
        <div class="field">
          <label for="pit-reserve">Резерв, кругов</label>
          <input type="number" id="pit-reserve" min="0" max="10" step="0.5" value="1" inputmode="decimal">
        </div>
      </div>
    </div>
    <div id="pit-plan"></div>
    <div class="section-title">Круги этой сессии</div>
    <div class="card" id="pit-laps"></div>
  `;
}

function schedulePlan(delay = 250) {
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => {
    timer = null;
    void requestPlan();
  }, delay);
}

async function requestPlan() {
  const remainingInput = document.getElementById('pit-remaining');
  const reserveInput = document.getElementById('pit-reserve');
  if (!remainingInput || !reserveInput) return;

  const remaining = Number(String(remainingInput.value).replace(',', '.'));
  const reserve = Number(String(reserveInput.value).replace(',', '.'));
  const params = new URLSearchParams();
  if (Number.isFinite(remaining) && remaining > 0) {
    if (mode === 'laps') params.set('laps_left', String(Math.round(remaining)));
    else params.set('minutes_left', String(remaining));
  }
  if (Number.isFinite(reserve) && reserve >= 0) params.set('reserve', String(reserve));

  const requestId = ++seq;
  try {
    const response = await fetch(`/api/pitwall?${params.toString()}`, { cache: 'no-store' });
    const data = await response.json();
    if (requestId !== seq) return;
    lastPlan = data.plan;
    renderPlan(data.plan);
  } catch (error) {
    if (requestId !== seq) return;
    const node = document.getElementById('pit-plan');
    if (node) node.innerHTML = `<div class="card empty error">Не удалось получить расчёт: ${escapeHtml(error?.message || error)}</div>`;
  }
}

function kpi(label, value, sub = '', cls = '') {
  return `<div class="kpi ${cls}"><span>${label}</span><strong class="mono">${value}</strong>${sub ? `<small>${sub}</small>` : ''}</div>`;
}

function numOrDash(value, digits, suffix = '') {
  return isNum(value) ? `${value.toFixed(digits)}${suffix}` : EMPTY;
}

function renderPlan(plan) {
  const node = document.getElementById('pit-plan');
  if (!node || !plan) return;

  let verdictClass = '';
  let big = EMPTY;
  let label = 'Долить на пите';
  const toAdd = plan.fuelToAddL;

  if (!isNum(plan.fuelPerLapL)) {
    label = 'Расчёт появится после 3 чистых кругов';
  } else if (!isNum(toAdd)) {
    label = 'Нужны живые данные о топливе';
  } else if (toAdd <= 0) {
    verdictClass = 'ok';
    big = '0.0 л';
    label = 'Доливать не нужно';
  } else {
    verdictClass = isNum(plan.tankShortfallL) && plan.tankShortfallL > 0 ? 'bad' : '';
    big = `+${toAdd.toFixed(1)} л`;
    label = isNum(plan.tankShortfallL) && plan.tankShortfallL > 0 ? 'Долить: бака не хватит' : 'Долить на пите';
  }

  const remaining = isNum(plan.lapsRemaining)
    ? `${Math.round(plan.lapsRemaining * 10) / 10}`
    : EMPTY;
  const remainingSub = mode === 'minutes' ? 'пересчёт по времени' : 'из ввода';
  const finishNegative = isNum(plan.fuelAtFinishL) && plan.fuelAtFinishL < 0;
  const reserveLabel = isNum(plan.reserveLaps) ? plan.reserveLaps : 1;

  const cards = [
    kpi('Расход на круг', numOrDash(plan.fuelPerLapL, 2, ' л'), `${plan.cleanLaps} чист. кругов`),
    kpi('Круг типичный', fmtLap(plan.typicalLapMs), `лучший ${fmtLap(plan.bestLapMs)}`),
    kpi('Кругов осталось', remaining, remainingSub),
    kpi('Нужно топлива', numOrDash(plan.fuelNeededL, 1, ' л'), `с резервом ${reserveLabel} кр.`),
    kpi('В баке', numOrDash(plan.fuelNowL, 1, ' л'), isNum(plan.capacityL) ? `бак ${fmtNum(plan.capacityL, 1)} л` : 'бак —'),
    kpi('Хватит на', numOrDash(plan.lapsOnBoard, 1, ' кр.'), 'без дозаправки'),
    kpi(
      'Остаток на финише',
      numOrDash(plan.fuelAtFinishL, 1, ' л'),
      finishNegative ? 'уйдёт в минус — нужен пит' : 'без пита',
      finishNegative ? 'bad' : isNum(plan.fuelAtFinishL) ? 'good' : '',
    ),
  ];
  if (isNum(plan.tankShortfallL) && plan.tankShortfallL > 0) {
    cards.push(kpi('Дефицит бака', numOrDash(plan.tankShortfallL, 1, ' л'), 'сверх полного бака', 'bad'));
  }

  node.innerHTML = `
    <div class="pit-verdict ${verdictClass}">
      <div>
        <span class="label">${label}</span>
        <div class="big mono">${big}</div>
      </div>
      <div class="mono" style="color:var(--dim);font-size:13px">${isNum(plan.lapsRemaining) ? `${remaining} кр. + резерв ${reserveLabel}` : ''}</div>
    </div>
    <div class="kpi-grid">${cards.join('')}</div>
    ${plan.note ? `<div class="note">${escapeHtml(plan.note)}</div>` : ''}
  `;
}

function sessionLaps() {
  const frame = state.frame;
  if (frame && frame.game && frame.car && frame.track) {
    const match = state.laps.filter(
      (lap) => lap.game === frame.game && lap.car === frame.car && lap.track === frame.track,
    );
    if (match.length) return match;
  }
  if (!state.laps.length) return [];
  const newest = state.laps.reduce((best, lap) =>
    lap.recordedAtMs > best.recordedAtMs ? lap : best,
  );
  return state.laps.filter(
    (lap) => lap.track === newest.track && lap.car === newest.car && lap.game === newest.game,
  );
}

function renderLaps() {
  const node = document.getElementById('pit-laps');
  if (!node) return;
  const laps = sessionLaps().sort((a, b) => b.id - a.id).slice(0, 8);
  if (!laps.length) {
    node.innerHTML = `<div class="empty">Круги появятся после первого завершённого круга — по ним считается расход на круг.</div>`;
    return;
  }
  const frame = state.frame;
  const title = frame?.track
    ? `${escapeHtml(frame.track)}${frame.car ? ` · ${escapeHtml(frame.car)}` : ''}`
    : `${escapeHtml(laps[0].track || '')} · ${gameLabel(laps[0].game)}`;
  node.innerHTML = `
    <div style="color:var(--dim);font-size:12px;margin-bottom:4px">${title}</div>
    <table class="lap-table">
      <thead><tr><th>Круг</th><th>Время</th><th>Топливо</th><th>Статус</th></tr></thead>
      <tbody>
        ${laps
          .map(
            (lap) => `
          <tr>
            <td>#${lap.id} <span style="color:var(--muted)">${fmtTime(lap.recordedAtMs)}</span></td>
            <td class="mono">${fmtLap(lap.lapMs)}</td>
            <td class="mono">${isNum(lap.fuelUsedL) ? `${fmtNum(lap.fuelUsedL, 2)} л` : EMPTY}</td>
            <td>${validBadge(lap.valid)}</td>
          </tr>`,
          )
          .join('')}
      </tbody>
    </table>
  `;
}

export function initPit(container) {
  shell(container);
  const modeNode = container.querySelector('#pit-mode');
  const remainingInput = container.querySelector('#pit-remaining');
  const reserveInput = container.querySelector('#pit-reserve');

  modeNode.addEventListener('click', (event) => {
    const button = event.target.closest('button[data-mode]');
    if (!button) return;
    mode = button.dataset.mode;
    modeNode.querySelectorAll('button').forEach((node) => {
      node.classList.toggle('is-active', node === button);
    });
    if (mode === 'minutes' && Number(remainingInput.value) > 120) remainingInput.value = '30';
    schedulePlan(50);
  });
  remainingInput.addEventListener('input', () => schedulePlan());
  reserveInput.addEventListener('input', () => schedulePlan());

  onLapsChanged(() => {
    renderLaps();
    schedulePlan(100);
  });
  renderLaps();
  void requestPlan();

  window.addEventListener('show', (event) => {
    if (event.detail !== 'pit') return;
    renderLaps();
    void requestPlan();
  });
  setInterval(() => {
    if (state.activeTab === 'pit' && document.visibilityState === 'visible') {
      void requestPlan();
    }
  }, 5000);
}
