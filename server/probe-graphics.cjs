const koffi = require('koffi');
const k = koffi.load('kernel32.dll');
const open = k.func('void *OpenFileMappingA(uint32, bool, const char *)');
const map = k.func('void *MapViewOfFile(void *, uint32, uint32, uint32, size_t)');
const h = open(4, false, 'Local\\acpmf_graphics');
if (!h) { console.log('graphics: нет маппинга'); process.exit(0); }
const p = map(h, 4, 0, 0, 0);
const int = (o) => koffi.decode(p, o, 'int32');
const flt = (o) => koffi.decode(p, o, 'float32');
console.log('known: completedLaps=' + int(132) + ' position=' + int(136) + ' current=' + int(140) + ' last=' + int(144) + ' best=' + int(148) + ' sector=' + int(164) + ' progress=' + flt(248).toFixed(4));
const names = { 264: 'penaltyTime', 268: 'flag', 272: 'idealLineOn', 276: 'isInPitLane', 280: 'surfaceGrip', 284: 'mandatoryPitDone', 288: 'windSpeed', 292: 'windDirection', 296: 'isSetupMenuVisible', 300: 'mainDisplayIndex', 304: 'secondaryDisplayIndex', 308: 'TC', 312: 'TCCut', 316: 'EngineMap', 320: 'ABS', 324: 'fuelXLap', 328: 'rainLights', 332: 'flashingLights', 336: 'lightsStage', 340: 'exhaustTemp', 344: 'wiperLv', 348: 'stintTotalTimeLeft', 352: 'stintTimeLeft', 356: 'rainTyres', 360: 'sessionIndex', 364: 'usedFuel', 398: 'iDeltaLapTime', 432: 'iEstimatedLapTime', 436: 'isDeltaPositive', 440: 'iSplit', 444: 'isValidLap', 448: 'fuelEstimatedLaps', 518: 'missingMandatoryPits', 522: 'clock', 526: 'dirLightsLeft', 530: 'dirLightsRight', 534: 'globalYellow', 538: 'globalYellow1', 542: 'globalYellow2', 546: 'globalYellow3', 550: 'globalWhite', 554: 'globalGreen', 558: 'globalChequered', 562: 'globalRed', 566: 'mfdTyreSet', 570: 'mfdFuelToAdd', 574: 'mfdTyrePressureLF' };
for (const [off, name] of Object.entries(names)) {
  console.log(off + ' ' + name + ' int=' + int(Number(off)) + ' float=' + flt(Number(off)).toFixed(3));
}
