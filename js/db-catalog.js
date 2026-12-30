/* Katalog Menu, Fault/Warning, Hidrasi PARAM_MAP & Formatter */
const ACS580_DB = {
  driveInfo: {
    panelBusId: '1',
    productName: 'EP060 – 0003',
    productType: 'ACS580-04-657A-4 (R10)',
    controlBoard: 'CCON-24',
    fwVersion: 'ASCK4 v2.08.0.7',
    lpVersion: 'ASCD4 v2.08.0.7',
    backupVersion: '00.01.00.00',
    serialNumber: 'EP060-0003-R10',
    panelType: 'ACS-AP-S',
    panelHw: 'L (Flash SFDP)',
    panelFw: 'GPAPS v6.06.200.255',
    panelSn: 'I1010031SB',
    author: '@soekisnow.id'
  },

  rootMenu: [
    { id: 'parameters',  label: 'Parameters',        icon: '≡', help: 'View and edit all 47 parameter groups (1,058 params), Favorites, or Modified.' },
    { id: 'assistants',  label: 'Assistants',        icon: '*', help: 'First start, Basic settings, ID run wizard, Control macros, Process PID.' },
    { id: 'energy',      label: 'Energy efficiency', icon: 'E', help: 'Saved kWh, money saved, CO2 reduction, energy optimizer (45.11).' },
    { id: 'diagnostics', label: 'Diagnostics',       icon: '!', help: 'Start/stop/ref summary, Limit status, Active faults/warnings/inhibits, Event log.' },
    { id: 'backups',     label: 'Backups',           icon: 'B', help: '2 manual + 1 auto-backup in panel memory (localStorage) + JSON export/import.' },
    { id: 'io',          label: 'I/O',               icon: 'I', help: 'Monitor DI1–DI6, RO1–RO3, AI1–AI2, AO1–AO2 status and logic.' },
    { id: 'primary',     label: 'Primary settings',  icon: '⚙', help: 'Macro, Motor & ID run, Start/stop/ref, Ramps, Limits, Reset to defaults.' },
    { id: 'sysinfo',     label: 'System info',       icon: 'i', help: 'Drive info (EP060-0003 R10), Control panel info, QR code.' },
    { id: 'settings',    label: 'Settings',          icon: 'S', help: 'Language, Date & time, Drive name, Edit Home view, Display, Pass code (96.02).' }
  ],

  faultCatalog: {
    '2310': { name: 'Overcurrent', crit: false, autoBit: 0, desc: 'Output current exceeded internal fault limit. Check motor load, accel time (28.72/23.12), cable and motor.' },
    '3130': { name: 'Input phase loss', crit: false, autoBit: -1, desc: 'DC bus ripple excessive due to missing input supply phase or blown fuse (31.21).' },
    '3210': { name: 'DC link overvoltage', crit: false, autoBit: 1, desc: 'DC bus exceeded 842 V trip limit. Increase decel time or enable 30.30 Overvoltage control.' },
    '3220': { name: 'DC link undervoltage', crit: false, autoBit: 2, desc: 'DC bus dropped below undervoltage trip limit. Check AC mains supply and fuses.' },
    '3381': { name: 'Output phase loss', crit: false, autoBit: -1, desc: 'Motor phase missing or disconnected (31.19). Check motor cable and connections.' },
    '4310': { name: 'Excess temperature', crit: false, autoBit: -1, desc: 'Drive IGBT/cabinet temperature exceeded fault limit (31.51 = 85°C). Check cooling fan & airflow.' },
    '5091': { name: 'Safe torque off', crit: true, autoBit: -1, desc: 'STO circuit X4 (IN1/IN2) open while running (31.22). Restore safety relay and reset.' },
    '7081': { name: 'Control panel loss', crit: false, autoBit: -1, desc: 'Communication lost between control panel and drive. Check RJ45 cable & par 49.05.' },
    '7121': { name: 'Motor stall', crit: false, autoBit: -1, desc: 'Motor operating in stall region (I > 31.25% & spd < 31.26/31.27 for 31.28 s).' },
    '7122': { name: 'Motor overload', crit: false, autoBit: -1, desc: 'Motor I2t overload reached 100% or temp >= 35.12. Check motor load and cooling.' },
    '7310': { name: 'Overspeed', crit: false, autoBit: -1, desc: 'Motor speed exceeded 30.11/30.12 + 31.30 Overspeed trip margin (Vector mode).' },
    '73F0': { name: 'Overfrequency', crit: false, autoBit: -1, desc: 'Output frequency exceeded 30.13/30.14 + 31.31 Frequency trip margin (Scalar mode).' },
    '9081': { name: 'External fault 1', crit: false, autoBit: 11, desc: 'Fault triggered via external digital input defined by 31.01 External event 1 source.' },
    'FF61': { name: 'ID run', crit: false, autoBit: -1, desc: 'Motor ID run failed. Check aux code: 0001 Imax<=Inom, 0002 Speed limits/30.11>=0, 0003 Tmax<=100%, 0005 Motor disconnected.' }
  },
  warningCatalog: {
    'A3A1': { name: 'DC link overvoltage', desc: 'DC bus near overvoltage limit (745 V) during braking.' },
    'A3A2': { name: 'DC link undervoltage', desc: 'DC bus dropped below warning threshold (85%).' },
    'A581': { name: 'Fan warning', desc: 'Main cooling fan speed below expected value or maintenance counter reached.' },
    'A5A0': { name: 'Safe torque off', desc: 'STO safety circuit X4 is open while drive is stopped (31.22).' },
    'A5EA': { name: 'Measurement circuit', desc: 'Historical measurement circuit warning from R10 backup log.' },
    'A780': { name: 'Motor stall', desc: 'Motor approaching stall condition (31.24 = Warning).' },
    'A783': { name: 'Motor overload', desc: 'Motor I2t >= 88% or estimated temperature >= 35.13.' },
    'A8B0': { name: 'Signal supervision 1', desc: 'Supervised signal 1 exceeded configured limits (Group 32).' },
    'AFEB': { name: 'Run enable missing', desc: 'No Run enable signal from 20.12 Run enable 1 source.' },
    'AFED': { name: 'Enable to rotate', desc: 'Signal 20.22 Enable to rotate is 0.' },
    'AFF6': { name: 'Identification run', desc: 'Motor ID run requested (99.13). Press Start in Local mode to execute.' }
  },

  groups: []
};

/* Parameters read-only while drive is running / started (FW Manual) */
const RO_WHILE_RUNNING = new Set(['96.04', '96.06', '96.11', '99.03', '99.04', '99.13']);
const MOTOR_DATA_CODES = new Set(['99.03', '99.04', '99.06', '99.07', '99.08', '99.09', '99.10', '99.11', '99.12']);

/* Hydrate R10 JSON into ACS580_DB.groups & PARAM_MAP */
const PARAM_MAP = {};
const ALL_EDITABLE_CODES = [];
R10_BACKUP_RAW.groups.forEach(rg => {
  const gObj = { num: rg.num, name: rg.name, params: [] };
  rg.params.forEach(arr => {
    const [code, name, type, unit, def, val, min, max, dec, optId, bits] = arr;
    const options = optId >= 0 ? R10_BACKUP_RAW.optTables[optId].map(o => ({ v: o[0], t: o[1] })) : null;
    const bitList = bits ? bits.map(b => ({ b: b[0], t: b[1] })) : null;
    const help = R10_BACKUP_RAW.helpMap[code] ||
      `${code} ${name} (Group ${rg.num} ${rg.name}). Type: ${type}${unit ? ', Unit: ' + unit : ''}. Range: ${min} ... ${max}.`;
    const pObj = { code, name, type, unit, def, val, min, max, dec, options, bits: bitList, help };
    gObj.params.push(pObj);
    PARAM_MAP[code] = pObj;
    if (!type.startsWith('readonly') && type !== 'passcode') ALL_EDITABLE_CODES.push(code);
  });
  ACS580_DB.groups.push(gObj);
});

function getParam(code) { return PARAM_MAP[code]; }
function getEnumLabel(p, val) {
  if (!p || !p.options) return String(val);
  const f = p.options.find(o => o.v === val);
  return f ? f.t : String(val);
}
function decodeAscii5(val) {
  const v = (Number(val) >>> 1);
  let out = '';
  for (const shift of [24, 18, 12, 6, 0]) {
    const c = (v >>> shift) & 0x3F;
    if (c > 0) out += String.fromCharCode(c + 47);
  }
  return out.trim() || '---';
}
function decodeVersion32(val) {
  const v = Number(val) >>> 0;
  return `${(v >>> 24) & 255}.${String((v >>> 16) & 255).padStart(2, '0')}.${(v >>> 8) & 255}.${v & 255}`;
}
function formatParamVal(p) {
  if (!p) return '';
  if (p.type === 'passcode') return String(p.val || 0).padStart(8, '0');
  if (p.type === 'enum' || p.type === 'pointer' || p.type === 'readonly_enum') return getEnumLabel(p, p.val);
  if (p.type === 'readonly_ver') return decodeVersion32(p.val);
  if (p.type === 'readonly_str') return decodeAscii5(p.val);
  if (p.type === 'readonly_hex' || p.type === 'hex') return '0x' + (Number(p.val) >>> 0).toString(16).toUpperCase().padStart(4, '0');
  if (p.type === 'readonly_bin' || p.type === 'bitfield') return '0x' + (Number(p.val) >>> 0).toString(16).toUpperCase().padStart(4, '0');
  const v = Number(p.val).toFixed(p.dec || 0);
  return p.unit ? `${v} ${p.unit}` : v;
}

