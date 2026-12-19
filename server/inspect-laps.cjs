const fs = require('fs');
const path = require('path');
const dir = path.join(__dirname, 'logs');
const file = fs.readdirSync(dir).filter(n => n.endsWith('.jsonl')).sort().at(-1);
const lines = fs.readFileSync(path.join(dir, file), 'utf8').split('\n').filter(Boolean);
const byLap = new Map();
for (const line of lines) {
  let s; try { s = JSON.parse(line); } catch { continue; }
  const l = s.lap; if (!l) continue;
  if (!byLap.has(l.count)) byLap.set(l.count, []);
  byLap.get(l.count).push({ p: l.progress, t: l.current, last: l.last, best: l.best });
}
for (const [count, arr] of [...byLap.entries()].sort((a,b)=>a[0]-b[0])) {
  console.log('=== круг ' + count + ', замеров ' + arr.length);
  console.log('  первые: ' + arr.slice(0, 5).map(x => x.p.toFixed(3) + '@' + x.t).join(', '));
  console.log('  последние: ' + arr.slice(-3).map(x => x.p.toFixed(3) + '@' + x.t).join(', '));
  console.log('  last=' + arr.at(-1).last + ' best=' + arr.at(-1).best);
}
