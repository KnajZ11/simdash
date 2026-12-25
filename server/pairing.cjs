/**
 * Подключение телефона к серверу телеметрии: адреса ПК в локальной сети,
 * QR `simdash://connect?host=<IP>&port=8088`, печать в консоль и страница
 * `http://127.0.0.1:8089` с крупным QR — её открывает SIMDASH-Server.exe,
 * чтобы новичку не нужны были Node.js, npm и терминал.
 */
const http = require('http');
const os = require('os');
const qrcode = require('qrcode-terminal');

const PAIRING_PORT = 8088;
const PAIRING_PAGE_PORT = 8089;

/** Ссылка для QR: схема simdash разбирается в `src/serverAddress.ts`. */
function buildPairingUrl(host, port = PAIRING_PORT) {
  return `simdash://connect?host=${encodeURIComponent(host)}&port=${port}`;
}

/**
 * IPv4-адреса ПК в локальной сети без loopback и link-local (169.254.*):
 * по ним телефон в той же Wi-Fi сети или на хот-споте Windows найдёт сервер.
 */
function listLanAddresses(interfaces = os.networkInterfaces()) {
  const addresses = [];

  for (const entries of Object.values(interfaces)) {
    if (!entries) continue;
    for (const entry of entries) {
      if (entry.family !== 'IPv4' && entry.family !== 4) continue;
      if (entry.internal) continue;
      if (entry.address.startsWith('169.254.')) continue;
      if (!addresses.includes(entry.address)) addresses.push(entry.address);
    }
  }

  const rank = (address) => {
    if (address.startsWith('192.168.')) return 0;
    if (address.startsWith('10.')) return 1;
    return 2;
  };

  return addresses.sort((left, right) => rank(left) - rank(right));
}

/** Печатает адрес и QR для каждого LAN-интерфейса ПК. */
function printPairing({
  port = PAIRING_PORT,
  interfaces = os.networkInterfaces(),
  log = console.log,
} = {}) {
  const addresses = listLanAddresses(interfaces);
  log('');

  if (addresses.length === 0) {
    log('Подключение телефона: LAN-адрес ПК не найден — проверьте Wi-Fi или хот-спот Windows.');
    return addresses;
  }

  log('Подключение телефона SIMDASH: приборка → тап по строке связи внизу → «Найти ПК» или «Сканировать QR»');
  for (const address of addresses) {
    const url = buildPairingUrl(address, port);
    log('');
    log(`  ${address}:${port}   (${url})`);
    qrcode.generate(url, { small: true }, (code) => log(code));
  }

  return addresses;
}

/**
 * QR-код в SVG из таблицы модулей qrcode-terminal. Свой рендер нужен для
 * страницы в браузере: HTML показывает крупный чёткий QR на белом фоне.
 */
function buildQrSvg(text) {
  const QRCode = require('qrcode-terminal/vendor/QRCode');
  const QRErrorCorrectLevel = require('qrcode-terminal/vendor/QRCode/QRErrorCorrectLevel');
  const code = new QRCode(-1, QRErrorCorrectLevel.L);
  code.addData(text);
  code.make();

  const count = code.getModuleCount();
  const quiet = 4;
  const size = count + quiet * 2;
  let cells = '';

  for (let row = 0; row < count; row += 1) {
    for (let col = 0; col < count; col += 1) {
      if (code.modules[row][col]) {
        cells += `<rect x="${col + quiet}" y="${row + quiet}" width="1" height="1"/>`;
      }
    }
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges" role="img" aria-label="QR для подключения"><rect width="${size}" height="${size}" fill="#ffffff"/><g fill="#000000">${cells}</g></svg>`;
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[character]);
}

/** Страница подключения: крупные QR и короткая инструкция для новичка. */
function buildPairingPage(addresses, port = PAIRING_PORT) {
  const cards = addresses.map((address, index) => {
    const label = escapeHtml(address) + ':' + port;
    const title = addresses.length > 1 ? `<p class="label">Адрес ${index + 1}</p>` : '';
    return `<section class="card">
      ${title}
      <div class="qr">${buildQrSvg(buildPairingUrl(address, port))}</div>
      <p class="address"><code>${label}</code></p>
      <button type="button" data-address="${label}">Скопировать адрес</button>
      <p class="hint">Или введите этот адрес в приложении вручную.</p>
    </section>`;
  }).join('');

  const content = addresses.length === 0
    ? `<section class="card warn">
        <h2>ПК не видит сеть</h2>
        <p>Подключите Wi-Fi или включите хот-спот Windows, затем обновите эту страницу (F5).</p>
        <p>Если сеть уже есть — проверьте, что адаптер не отключён и не в режиме «только локальная сеть».</p>
      </section>`
    : `${cards}
      <ol class="steps">
        <li>Запустите приложение <b>SIMDASH MV</b> на телефоне.</li>
        <li>Вкладка <b>«Приборка»</b> → нажмите на строку связи внизу (<b>○ ПК молчит</b>).</li>
        <li>Нажмите <b>«Найти ПК»</b> — приложение само найдёт сервер в сети. Или нажмите <b>«Сканировать QR»</b> и наведите камеру на код выше.</li>
      </ol>
      <p class="note">Телефон и ПК должны быть в одной Wi-Fi сети или на USB-модеме: Настройки → Сеть и интернет → Точка доступа и модем → USB-модем. Если Windows спросит про доступ к сети — нажмите «Разрешить».</p>`;

  return `<!doctype html>
<html lang="ru">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>SIMDASH MV — подключение телефона</title>
<style>
  * { box-sizing: border-box; }
  body { margin: 0; background: #0B0B0C; color: #FFFFFF; font: 16px/1.45 "Segoe UI", Arial, sans-serif; }
  main { max-width: 760px; margin: 0 auto; padding: 28px 18px 40px; }
  h1 { margin: 0; font-size: 15px; letter-spacing: 2px; color: #9A9A9A; }
  h2 { margin: 0 0 8px; font-size: 24px; }
  .lead { margin: 4px 0 20px; font-size: 28px; font-weight: 800; }
  .card { background: #141417; border: 1px solid #22222A; border-radius: 14px; padding: 18px; margin-bottom: 16px; text-align: center; }
  .card.warn { border-color: #FF6B5A; text-align: left; }
  .label { margin: 0 0 8px; color: #9A9A9A; font-size: 12px; letter-spacing: 1px; text-transform: uppercase; }
  .qr { width: min(320px, 82vw); margin: 0 auto; background: #fff; padding: 8px; border-radius: 10px; }
  .qr svg { display: block; width: 100%; height: auto; }
  .address { margin: 14px 0 8px; font-size: 20px; font-weight: 700; }
  code { font-family: Consolas, monospace; color: #FFB020; }
  button { background: #FFB020; color: #0B0B0C; border: 0; border-radius: 9px; padding: 10px 16px; font-size: 15px; font-weight: 700; cursor: pointer; }
  button:active { opacity: 0.7; }
  .hint { margin: 8px 0 0; color: #9A9A9A; font-size: 13px; }
  .steps { margin: 0 0 16px; padding-left: 24px; font-size: 17px; }
  .steps li { margin-bottom: 8px; }
  .note { margin: 0 0 10px; color: #9A9A9A; font-size: 14px; }
</style>
</head>
<body>
<main>
  <h1>SIMDASH MV</h1>
  <p class="lead">Подключение телефона к ПК</p>
  ${content}
  <section class="card" style="text-align:left">
    <h2 style="font-size:18px">Веб-пульт в браузере</h2>
    <p class="note" style="margin-bottom:10px">Приборка, разбор кругов и пит-волл на ПК или с телефона.</p>
    <a id="web-link" href="http://127.0.0.1:8090/" target="_blank" rel="noreferrer" style="color:#FFB020;font-weight:700">Открыть веб-пульт: http://127.0.0.1:8090/</a>
  </section>
  <p class="note">Не закрывайте чёрное окно <b>SIMDASH-Сервер</b>, пока играете. Если Windows спросит про доступ к сети — нажмите «Разрешить» (иначе телефон не увидит ПК). Приложение ищет ПК само по Wi-Fi или USB-модему.</p>
</main>
<script>
var webLink = document.getElementById('web-link');
if (webLink && location.hostname && location.hostname !== '127.0.0.1' && location.hostname !== 'localhost') {
  var webUrl = 'http://' + location.hostname + ':8090/';
  webLink.href = webUrl;
  webLink.textContent = 'Открыть веб-пульт: ' + webUrl;
}
document.querySelectorAll('button[data-address]').forEach(function (button) {
  button.addEventListener('click', function () {
    var address = button.getAttribute('data-address');
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(address).then(function () {
        button.textContent = 'Скопировано';
      }, function () {});
    }
  });
});
</script>
</body>
</html>`;
}

/** Локальная страница подключения: слушает только 127.0.0.1, наружу не открыта. */
function startPairingPage({
  port = PAIRING_PAGE_PORT,
  pairingPort = PAIRING_PORT,
  interfaces = os.networkInterfaces,
  log = console.log,
} = {}) {
  const server = http.createServer((request, response) => {
    if (request.method !== 'GET' || (request.url !== '/' && request.url !== '/index.html')) {
      response.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      response.end('Не найдено');
      return;
    }

    const addresses = listLanAddresses(interfaces());
    response.writeHead(200, {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
    });
    response.end(buildPairingPage(addresses, pairingPort));
  });

  server.on('error', (error) => {
    log(`страница подключения не открылась: ${error.message}`);
  });

  server.listen(port, '127.0.0.1', () => {
    const actualPort = server.address()?.port;
    if (port !== 0) log(`страница подключения: http://127.0.0.1:${actualPort}`);
  });

  return server;
}

/** Открывает страницу подключения в браузере по умолчанию. */
function openPairingBrowser(url) {
  try {
    const { spawn } = require('child_process');
    const options = { detached: true, stdio: 'ignore', windowsHide: true };
    const opener = process.platform === 'win32'
      ? spawn('cmd', ['/c', 'start', '', url], options)
      : spawn(process.platform === 'darwin' ? 'open' : 'xdg-open', [url], options);

    opener.on('error', (error) => console.warn('браузер не открылся', error.message));
    opener.unref();
  } catch (error) {
    console.warn('браузер не открылся', error.message);
  }
}

module.exports = {
  PAIRING_PORT,
  PAIRING_PAGE_PORT,
  buildPairingUrl,
  listLanAddresses,
  printPairing,
  buildQrSvg,
  buildPairingPage,
  startPairingPage,
  openPairingBrowser,
};
