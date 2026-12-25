import { isNum } from './fmt.js';

const GRID = '#22222A';
const DIM = '#9A9A9A';
const AMBER = '#FFB020';
const BLUE = '#5AA9FF';
const GREEN = '#4ADE80';
const RED = '#FF6B5A';

function prepare(canvas, height) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const width = Math.max(200, canvas.clientWidth || 320);
  canvas.width = Math.round(width * dpr);
  canvas.height = Math.round(height * dpr);
  canvas.style.height = `${height}px`;
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, width, height);
  return { ctx, width, height };
}

function drawEmpty(ctx, width, height, text) {
  ctx.fillStyle = DIM;
  ctx.font = '12px "Segoe UI", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, width / 2, height / 2);
}

function xTicks(ctx, plot, xmin, xmax) {
  ctx.fillStyle = DIM;
  ctx.font = '10px "Segoe UI", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  for (let index = 0; index <= 4; index += 1) {
    const share = index / 4;
    const x = plot.left + share * plot.width;
    const pos = xmin + share * (xmax - xmin);
    ctx.fillText(`${Math.round(pos * 100)}%`, x, plot.top + plot.height + 7);
  }
}

export function drawSpeedChart(canvas, comparison) {
  const { ctx, width, height } = prepare(canvas, 190);
  const points = comparison?.points ?? [];
  const speeds = points.flatMap((point) => [point.speedA, point.speedB]).filter(isNum);
  if (!points.length || !speeds.length) {
    drawEmpty(ctx, width, height, 'нет данных скорости');
    return;
  }

  const xmin = points[0].pos;
  const xmax = points[points.length - 1].pos;
  let vmin = Math.min(...speeds);
  let vmax = Math.max(...speeds);
  const pad = Math.max(4, (vmax - vmin) * 0.12);
  vmin = Math.max(0, Math.floor((vmin - pad) / 10) * 10);
  vmax = Math.ceil((vmax + pad) / 10) * 10;
  if (vmax - vmin < 20) vmax = vmin + 20;

  const plot = { left: 38, top: 10, width: width - 48, height: height - 32 };
  const xOf = (pos) => plot.left + ((pos - xmin) / (xmax - xmin || 1)) * plot.width;
  const yOf = (speed) => plot.top + ((vmax - speed) / (vmax - vmin)) * plot.height;

  ctx.font = '10px "Segoe UI", sans-serif';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  for (let index = 0; index <= 3; index += 1) {
    const value = vmin + ((vmax - vmin) * index) / 3;
    const y = yOf(value);
    ctx.strokeStyle = GRID;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(plot.left, y);
    ctx.lineTo(plot.left + plot.width, y);
    ctx.stroke();
    ctx.fillStyle = DIM;
    ctx.fillText(String(Math.round(value)), plot.left - 6, y);
  }
  xTicks(ctx, plot, xmin, xmax);

  const stroke = (key, color) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    let started = false;
    for (const point of points) {
      const value = point[key];
      if (!isNum(value)) {
        started = false;
        continue;
      }
      const x = xOf(point.pos);
      const y = yOf(value);
      if (!started) {
        ctx.moveTo(x, y);
        started = true;
      } else {
        ctx.lineTo(x, y);
      }
    }
    ctx.stroke();
  };
  stroke('speedA', AMBER);
  stroke('speedB', BLUE);
}

export function drawDeltaChart(canvas, comparison) {
  const { ctx, width, height } = prepare(canvas, 190);
  const points = comparison?.points ?? [];
  const deltas = points.map((point) => point.deltaMs).filter(isNum);
  if (!points.length || !deltas.length) {
    drawEmpty(ctx, width, height, 'нет данных дельты');
    return;
  }

  const xmin = points[0].pos;
  const xmax = points[points.length - 1].pos;
  const maxAbs = Math.max(100, Math.ceil(Math.max(...deltas.map((value) => Math.abs(value))) / 100) * 100);
  const plot = { left: 44, top: 10, width: width - 54, height: height - 32 };
  const zeroY = plot.top + plot.height / 2;
  const yOf = (delta) => zeroY - (delta / maxAbs) * (plot.height / 2);
  const xOf = (pos) => plot.left + ((pos - xmin) / (xmax - xmin || 1)) * plot.width;

  ctx.font = '10px "Segoe UI", sans-serif';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  for (const delta of [maxAbs, 0, -maxAbs]) {
    const y = yOf(delta);
    ctx.strokeStyle = GRID;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(plot.left, y);
    ctx.lineTo(plot.left + plot.width, y);
    ctx.stroke();
    ctx.fillStyle = DIM;
    ctx.fillText(`${delta > 0 ? '+' : ''}${(delta / 1000).toFixed(2)}`, plot.left - 6, y);
  }
  xTicks(ctx, plot, xmin, xmax);

  const step = plot.width / Math.max(1, points.length - 1);
  const barWidth = Math.max(1, step * 0.82);
  const shown = points
    .map((point, index) => ({ point, x: xOf(point.pos), index }))
    .filter(({ point }) => isNum(point.deltaMs));
  for (let index = 0; index < shown.length; index += 1) {
    const { point, x } = shown[index];
    const delta = point.deltaMs;
    const y = yOf(delta);
    const top = Math.min(y, zeroY);
    const heightPx = Math.max(1, Math.abs(y - zeroY));
    ctx.fillStyle = delta < 0 ? 'rgba(74, 222, 128, 0.55)' : 'rgba(255, 107, 90, 0.55)';
    const previousX = index === 0 ? x - barWidth / 2 : (shown[index - 1].x + x) / 2;
    const nextX = index === shown.length - 1 ? x + barWidth / 2 : (x + shown[index + 1].x) / 2;
    ctx.fillRect(previousX, top, Math.max(1, nextX - previousX), heightPx);
  }

  ctx.strokeStyle = '#5A5A60';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(plot.left, zeroY);
  ctx.lineTo(plot.left + plot.width, zeroY);
  ctx.stroke();

  ctx.strokeStyle = AMBER;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  let started = false;
  for (const { point, x } of shown) {
    const y = yOf(point.deltaMs);
    if (!started) {
      ctx.moveTo(x, y);
      started = true;
    } else {
      ctx.lineTo(x, y);
    }
  }
  ctx.stroke();
}

export const CHART_COLORS = { AMBER, BLUE, GREEN, RED };
