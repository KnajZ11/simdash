# Сборка портативного сервера SIMDASH для Windows x64:
# dist\SIMDASH-Server-win64.zip (SIMDASH-Server.exe + runtime\node.exe + app\).
# Node.js на компьютере игрока устанавливать не нужно: node.exe кладётся внутрь.
param(
  [string]$NodeExe = ""
)

$ErrorActionPreference = "Stop"

$serverDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$projectDir = Split-Path -Parent $serverDir
$distDir = Join-Path $projectDir "dist"
$stageName = "SIMDASH-Server-win64"
$stageDir = Join-Path $distDir $stageName
$appDir = Join-Path $stageDir "app"
$runtimeDir = Join-Path $stageDir "runtime"
$zipPath = Join-Path $distDir "$stageName.zip"

if (-not $NodeExe) {
  $NodeExe = (Get-Command node).Source
}
if (-not (Test-Path $NodeExe)) {
  throw "node.exe не найден: $NodeExe"
}

$csc = Join-Path $env:WINDIR "Microsoft.NET\Framework64\v4.0.30319\csc.exe"
if (-not (Test-Path $csc)) {
  throw "csc.exe не найден: $csc"
}

if (Test-Path $stageDir) {
  Remove-Item -Recurse -Force $stageDir
}
New-Item -ItemType Directory -Path $appDir, $runtimeDir -Force | Out-Null

# Совместимый рантайм: тот же node.exe, которым проверен сервер.
Copy-Item $NodeExe (Join-Path $runtimeDir "node.exe")

$launcher = Join-Path $serverDir "launcher.cs"
$exePath = Join-Path $stageDir "SIMDASH-Server.exe"
& $csc /nologo /optimize+ /codepage:65001 /target:exe /out:$exePath $launcher
if ($LASTEXITCODE -ne 0 -or -not (Test-Path $exePath)) {
  throw "csc не собрал SIMDASH-Server.exe"
}

$files = @(
  "telemetry-server.cjs",
  "discovery.cjs",
  "games.cjs",
  "games-extra.cjs",
  "shared-memory.cjs",
  "broadcast.cjs",
  "pairing.cjs",
  "package.json"
)
foreach ($file in $files) {
  Copy-Item (Join-Path $serverDir $file) (Join-Path $appDir $file)
}

# Rust-сервер веб-пульта (если уже собран в dist\SIMDASH-Web.exe).
$webExe = Join-Path $distDir "SIMDASH-Web.exe"
if (Test-Path $webExe) {
  Copy-Item $webExe (Join-Path $stageDir "SIMDASH-Web.exe")
} else {
  Write-Host "Внимание: $webExe не найден — архив соберётся без веб-пульта."
}

# Только нужные зависимости сервера: koffi, ws, qrcode-terminal и их хвосты.
$modules = Join-Path $appDir "node_modules"
New-Item -ItemType Directory -Path $modules -Force | Out-Null
foreach ($name in @("koffi", "ws", "qrcode-terminal", "@koromix")) {
  Copy-Item (Join-Path $serverDir "node_modules\$name") (Join-Path $modules $name) -Recurse
}

$readme = @"
SIMDASH MV — сервер телеметрии для ПК (Windows 64 бит)
====================================================

Как запустить
-------------
1. Если архив ещё не распакован — распакуйте его целиком в любую папку
   (например, на Рабочий стол). Не запускайте exe прямо из архива.
2. Дважды щёлкните по SIMDASH-Server.exe. Ничего доустанавливать не нужно —
   всё уже внутри этой папки.
3. Если Windows спросит «Разрешить доступ к сети?» — нажмите «Разрешить»
   (галочка «Частные сети»). Без этого телефон не увидит ПК.
4. Откроется браузер со страницей подключения: крупный QR-код и адрес.
   Если браузер не открылся — зайдите вручную на http://127.0.0.1:8089
5. Запустите игру (ACC, AC, AC Evo, AC Rally или AMS2) и заезд.
   Чёрное окно «SIMDASH Сервер» не закрывайте, пока играете.
   Для AMS2 включите в настройках игры общую память в режиме Project CARS 2.

Веб-пульт в браузере (телеметрия, круги, пит-волл)
-------------------------------------------------
SIMDASH-Web.exe запускается вместе с сервером и работает на порту 8090.
На ПК: http://127.0.0.1:8090/ (ссылка есть и на странице подключения).
С телефона в той же сети: http://<IP ПК>:8090/ — адрес напечатан в чёрном окне.

Как подключить телефон
-----------------------
1. Телефон и ПК должны быть в одной Wi-Fi сети. Можно по USB — см. ниже.
2. В приложении SIMDASH MV откройте вкладку «Приборка».
3. Внизу нажмите на строку связи («○ ПК молчит»).
4. Нажмите «Найти ПК» — приложение само найдёт сервер в сети за несколько
   секунд и подключится. Не нашёлся — нажмите «Сканировать QR» и наведите
   камеру на QR на открытой странице ПК. Или введите адрес со страницы
   вручную, например 192.168.1.5:8088
5. Готово: строка внизу станет «● ПК на связи» — можно ехать.

USB без Wi-Fi и хот-спота
-------------------------
1. Подключите телефон к ПК кабелем (кабель должен передавать данные).
2. На телефоне откройте: Настройки → Сеть и интернет → Точка доступа и
   модем → USB-модем. На Huawei: Настройки → Мобильная сеть →
   Точка доступа → USB-модем.
3. Через несколько секунд в приложении нажмите «Найти ПК» (или откройте
   экран «Подключение» — поиск начнётся сам). Приложение найдёт ПК в
   USB-сети 192.168.42.x. Wi-Fi и Bluetooth для этого не нужны.

Если не работает
----------------
- «ПК не видит сеть» на странице: подключите Wi-Fi или включите хот-спот
  Windows и обновите страницу (F5).
- Телефон не подключается: проверьте брандмауэр Windows — разрешите
  SIMDASH-Серверу частные сети или порт 8088.
- Порт 8088 занят другой программой: закройте её и запустите сервер снова.
- Подробная инструкция для разработчика — в README.md проекта simdash.
"@
Set-Content -Path (Join-Path $stageDir "README.txt") -Value $readme -Encoding UTF8

if (Test-Path $zipPath) {
  Remove-Item -Force $zipPath
}
Compress-Archive -Path $stageDir -DestinationPath $zipPath -CompressionLevel Optimal

$zip = Get-Item $zipPath
$hash = (Get-FileHash $zipPath -Algorithm SHA256).Hash
$exe = Get-Item $exePath
$node = Get-Item (Join-Path $runtimeDir "node.exe")
Write-Host "Собрано: $($zip.FullName)"
Write-Host "Размер: $($zip.Length) байт"
Write-Host "SHA256: $hash"
Write-Host "SIMDASH-Server.exe: $($exe.Length) байт, runtime\node.exe: $($node.Length) байт"

# Рабочую папку сборки после упаковки убираем, остаётся только zip.
Remove-Item -Recurse -Force $stageDir
