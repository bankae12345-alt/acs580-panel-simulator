/* State Simulator Global, Checksum 96.68/96.69, Motor Derived & Header Permissions */
/* ============================================================================
 * RECALCULATE CHECKSUMS (96.68 / 96.69) & MOTOR CALCULATIONS (99.15 / 01.30)
 * ============================================================================ */
function recalcChecksums() {
  let hA = 2166136261 >>> 0;
  let hB = 0x9e3779b9 >>> 0;
  ALL_EDITABLE_CODES.forEach((k, idx) => {
    const num = Math.round(Number(PARAM_MAP[k].val) * 100);
    hA = Math.imul(hA ^ (num & 0xFFFF), 16777619) >>> 0;
    hB = Math.imul(hB ^ ((num + idx * 31) >>> 0), 2246822519) >>> 0;
  });
  if (getParam('96.68')) getParam('96.68').val = hA;
  if (getParam('96.69')) getParam('96.69').val = hB;
}

function recalcMotorDerived() {
  const nomF = getParam('99.08').val || 50;
  const nomSpd = getParam('99.09').val || 1490;
  const nomP = getParam('99.10').val || 355;
  const poles = Math.max(1, Math.round((60 * nomF) / Math.max(1, nomSpd)));
  if (getParam('99.15')) getParam('99.15').val = poles;
  if (getParam('01.30')) getParam('01.30').val = Number(((9550 * nomP) / Math.max(1, nomSpd)).toFixed(3));
}

/* ============================================================================
 * STATE SIMULATOR
 * ============================================================================ */
const DEFAULT_PASSCODE = '00000358';
const initialLockBit = ((getParam('96.03').val >>> 14) & 1) === 1;

const state = {
  controlLoc: 'Local',      // 'Local' | 'Remote'
  switchingLoc: null,
  lockAnim: null,
  running: false,
  modulating: false,
  ramping: false,
  startInhibited: false,
  inhibitBits: 0,
  inhibitList: [],
  activeLimits: [],
  activeExt: 'EXT1',
  prevExt: 'EXT1',

  /* Hardware Simulation Switches */
  hwSTOClosed: true,
  hwMotorConnected: true,
  hwMainsNormal: true,      // false = AC Mains loss / sag -> test 30.31 ride-through
  mainsLossTimer: 0,

  /* Edge-trigger & Remote tracking */
  prevExtStart1: 0,
  prevExtStart2: 0,
  threeWireLatched: false,
  ctrlLocChangedLatch: false,
  faultResetLatch: false,
  idRunEndedLatch: false,
  edgeArmed: true,

  /* ID Run State Machine */
  idRun: null,              // { mode, pct, phase, elapsed, duration, tempLimits }
  idRunDone: getParam('99.14').val > 0,

  /* References: Local / EXT1 / EXT2 separate saved slots for [18] vs [19] */
  direction: 1,
  savedRefs: {
    Local: 50.0,
    EXT1: 48.6,
    EXT2: 30.0
  },
  localRefHz: 50.0,         // Current panel ref (Hz equivalent)
  activeRefHz: 50.0,
  torqueRefPct: 65.0,
  actualFreq: 0.0,
  actualSpeed: 0.0,
  rampSlopeCurr: 0.0,
  motorPotRef: 25.0,
  stallTimer: 0.0,
  overloadI2t: 16.0,        // Sync with 35.05 from R10 backup
  loadPct: 65,
  di: [0, 0, 0, 0, 0, 0],
  ro: [1, 0, 1],
  ai1: 6.0,
  ai2: 12.0,
  ao1: 0.0,
  ao2: 0.0,

  freqHistory: new Array(60).fill(0),
  currHistory: new Array(60).fill(0),
  histTimer: 0,

  /* Faults / Warnings / Autoreset / Event Log (seeded from R10 backup!) */
  activeFaults: [],         // up to 3 active faults [{code, aux, name, desc, crit, time, snap}]
  activeWarnings: [],       // up to 3 active warnings + dynamic
  autoResetTimer: 0,
  autoResetTrials: [],      // timestamps (ms) of past trials
  eventLog: [
    { type: 'FAULT', code: '7081', aux: '0000', name: 'Control panel loss', time: 'R10 Log #1', snap: { spd: 0, frq: 0, dc: 526.96, cur: 0, trq: 0, msw: 0x1033, di: 0, invT: 34, ref: 0 } },
    { type: 'FAULT', code: '5091', aux: '0000', name: 'Safe torque off', time: 'R10 Log #2', snap: { spd: 0, frq: 0, dc: 526.5, cur: 0, trq: 0, msw: 0x1033, di: 0, invT: 33, ref: 0 } },
    { type: 'WARN',  code: 'A3A2', aux: '0000', name: 'DC link undervoltage', time: 'R10 Log #3' },
    { type: 'WARN',  code: 'A5EA', aux: '0001', name: 'Measurement circuit', time: 'R10 Log #4' },
    { type: 'INFO',  code: '0000', aux: '0000', name: 'R10 EP060-0003 loaded', time: new Date().toTimeString().slice(0, 8) }
  ],

  /* Parameter Lock */
  settingsLocked: initialLockBit,
  passcodeTarget: DEFAULT_PASSCODE,

  /* Panel Settings */
  driveName: 'EP060–0003',
  homePage: 0,
  homeSlots: ['01.06', '01.01', '01.07'],
  favorites: ['96.02', '96.03', '99.04', '99.13', '99.14', '28.11', '30.11', '30.13', '20.21', '28.72'],
  inverted: false,
  contrast: 100,
  brightness: 100,
  usbConnected: false,
  timeOffsetMin: 0,
  backupsMem: [],
  autoBackupPending: false,
  toastMsg: '',
  toastUntil: 0,

  view: { type: 'home' },
  navStack: [],
  helpOpen: false,
  progressTask: null
};

recalcChecksums();
recalcMotorDerived();

function showToast(msg, ms = 1600) { state.toastMsg = msg; state.toastUntil = Date.now() + ms; renderLCD(); }
function isVectorMode() { return getParam('99.04').val === 0; }
function activeCtrlMode() {
  if (state.controlLoc === 'Local') return getParam('19.16').val; // 2=Speed, 3=Torque
  return state.activeExt === 'EXT2' ? getParam('19.14').val : getParam('19.12').val;
}
function isTorqueMode() { return isVectorMode() && activeCtrlMode() === 3; }

function hzToRpm(hz) {
  const nomF = getParam('99.08').val || 50;
  const nomSpd = getParam('99.09').val || 1490;
  return (hz / nomF) * nomSpd;
}
function rpmToHz(rpm) {
  const nomF = getParam('99.08').val || 50;
  const nomSpd = getParam('99.09').val || 1490;
  return (rpm / nomSpd) * nomF;
}

/* ============================================================================
 * HEADER PERMISSIONS (EXACT FW MANUAL PAGE 43–44)
 * ============================================================================ */
function getPanelPermissions() {
  if (state.usbConnected) {
    return { text: '', startStop: false, refEdit: false, panelCmd: false, panelRefMode: 0 };
  }
  if (state.controlLoc === 'Local') {
    return { text: 'Local', startStop: true, refEdit: true, panelCmd: true, panelRefMode: 18 };
  }
  const vector = isVectorMode();
  const extCmd = state.activeExt === 'EXT2' ? getParam('20.06').val : getParam('20.01').val;
  const panelCmd = (extCmd === 11);
  const extRefSrc = vector
    ? (state.activeExt === 'EXT2' ? getParam('22.18').val : getParam('22.11').val)
    : (state.activeExt === 'EXT2' ? getParam('28.15').val : getParam('28.11').val);
  const pidActive = getParam('40.07').val > 0 && extRefSrc === 16;
  const pidSpSrc = getParam('40.16').val;
  const panelRefMode = (extRefSrc === 18 || extRefSrc === 19)
    ? extRefSrc
    : (pidActive && (pidSpSrc === 13 || pidSpSrc === 14) ? (pidSpSrc === 13 ? 18 : 19) : 0);
  return {
    text: 'Remote',
    startStop: panelCmd,
    stopOverride: panelCmd || panelRefMode > 0, // Matches FW p. 44 Remote ▲▼ row!
    refEdit: panelRefMode > 0,
    panelCmd,
    panelRefMode
  };
}

