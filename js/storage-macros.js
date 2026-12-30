/* Backups (2 Manual + 1 Auto), User Sets 96.11, Selective Restore 96.06, Macros 96.04 */
/* ============================================================================
 * BACKUPS, JSON EXPORT/IMPORT & USER SETS (96.11)
 * ============================================================================ */
const BACKUP_KEY = 'abb_acs580_r10_backups_v4';
const USERSET_KEY = 'abb_acs580_r10_usersets_v4';

function loadBackups() {
  try { const raw = localStorage.getItem(BACKUP_KEY); return raw ? JSON.parse(raw) : state.backupsMem; }
  catch (e) { return state.backupsMem; }
}
function saveBackups(list) {
  state.backupsMem = list;
  try { localStorage.setItem(BACKUP_KEY, JSON.stringify(list)); } catch (e) {}
}
function makeSnapshot(isAuto = false) {
  const snap = {};
  ALL_EDITABLE_CODES.forEach(k => { snap[k] = PARAM_MAP[k].val; });
  const now = new Date();
  const stamp = `${String(now.getDate()).padStart(2,'0')}.${String(now.getMonth()+1).padStart(2,'0')}.${now.getFullYear()} ${String(now.getHours()).padStart(2,'0')}:${String(now.getMinutes()).padStart(2,'0')}`;
  return { name: `${state.driveName} ${stamp}${isAuto ? ' auto' : ''}`, isAuto, count: Object.keys(snap).length, data: snap };
}
function createBackupNow(isAuto = false) {
  const list = loadBackups();
  const entry = makeSnapshot(isAuto);
  if (isAuto) {
    const filtered = list.filter(b => !b.isAuto);
    filtered.push(entry);
    saveBackups(filtered);
  } else {
    const autos = list.filter(b => b.isAuto);
    const manuals = list.filter(b => !b.isAuto);
    manuals.unshift(entry);
    if (manuals.length > 2) manuals.pop(); // ACS-AP-S: max 2 manual + 1 auto!
    saveBackups([...manuals, ...autos]);
  }
}
function restoreBackupIndex(idx) {
  if (state.running) { showToast('Stop drive first!'); return; }
  const bk = loadBackups()[idx];
  if (!bk) return;
  Object.keys(bk.data).forEach(k => {
    if (PARAM_MAP[k] && !PARAM_MAP[k].type.startsWith('readonly')) PARAM_MAP[k].val = bk.data[k];
  });
  recalcMotorDerived(); recalcChecksums(); updateDILabels(); syncSliders();
}
function exportJSONBackup() {
  const payload = makeSnapshot(false);
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `ACS580_R10_Backup.json`;
  a.click();
  URL.revokeObjectURL(a.href);
  showToast('JSON exported');
}
function handleUserSetOp(opVal) {
  let sets = {};
  try { sets = JSON.parse(localStorage.getItem(USERSET_KEY) || '{}'); } catch (e) {}
  if (opVal >= 18 && opVal <= 21) {
    const slot = opVal - 17;
    const snap = {};
    ALL_EDITABLE_CODES.forEach(k => {
      const grp = parseInt(k.split('.')[0], 10);
      if (![15, 47, 50, 51, 52, 53, 58].includes(grp)) snap[k] = PARAM_MAP[k].val;
    });
    sets[slot] = snap;
    try { localStorage.setItem(USERSET_KEY, JSON.stringify(sets)); } catch (e) {}
    getParam('96.10').val = 19 + slot; // UserX backup
    showToast(`Saved User Set ${slot}`);
  } else if (opVal >= 2 && opVal <= 5) {
    const slot = opVal - 1;
    if (!sets[slot]) { showToast(`User Set ${slot} empty!`); return; }
    Object.keys(sets[slot]).forEach(k => { if (PARAM_MAP[k]) PARAM_MAP[k].val = sets[slot][k]; });
    getParam('96.10').val = 19 + slot;
    recalcMotorDerived(); recalcChecksums(); updateDILabels(); syncSliders();
    showToast(`Loaded User Set ${slot}`);
  }
  getParam('96.11').val = 0;
}

/* Selective 96.06 Parameter Restore (FW Manual p. 418-419) */
function executeRestore(code) {
  if (code === 2) {
    // Reset motor data (Groups 98 & 99)
    ACS580_DB.groups.filter(g => g.num === '98' || g.num === '99').forEach(g => {
      g.params.forEach(p => { if (!p.type.startsWith('readonly')) p.val = p.def; });
    });
    getParam('99.14').val = 0; state.idRunDone = false;
    if (isVectorMode()) { getParam('99.13').val = 3; setWarning('AFF6'); }
    recalcMotorDerived();
    showToast('Motor data reset');
  } else if (code === 8) {
    // Restore defaults (keep motor 98/99, fieldbus 50-58, macro, HW 95, lock 96)
    ALL_EDITABLE_CODES.forEach(k => {
      const grp = parseInt(k.split('.')[0], 10);
      if (![15, 49, 50, 51, 52, 53, 58, 95, 96, 98, 99].includes(grp)) PARAM_MAP[k].val = PARAM_MAP[k].def;
    });
    showToast('Defaults restored');
  } else if (code === 32) {
    ACS580_DB.groups.filter(g => ['49','50','51','52','53','58'].includes(g.num)).forEach(g => {
      g.params.forEach(p => { if (!p.type.startsWith('readonly')) p.val = p.def; });
    });
    showToast('Fieldbus reset');
  } else if (code === 512) {
    state.homeSlots = ['01.06', '01.01', '01.07'];
    showToast('Home view reset');
  } else if (code === 1024) {
    state.driveName = 'ACS580';
    showToast('End user texts reset');
  } else if (code === 62 || code === 34560) {
    ALL_EDITABLE_CODES.forEach(k => {
      if (code === 62 && ['49','95.20','95.21'].some(px => k.startsWith(px))) return;
      PARAM_MAP[k].val = PARAM_MAP[k].def;
    });
    getParam('99.14').val = 0; state.idRunDone = false;
    state.driveName = code === 34560 ? 'ACS580' : state.driveName;
    recalcMotorDerived();
    showToast(code === 34560 ? 'Factory defaults set' : 'All cleared');
  }
  getParam('96.06').val = 0;
  recalcChecksums(); updateDILabels(); syncSliders();
}

function applyMacro(macroVal) {
  if (macroVal === 0) return;
  getParam('96.05').val = macroVal;
  getParam('96.04').val = 0;
  state.threeWireLatched = false;
  if (macroVal === 17) { getParam('99.04').val = 0; getParam('12.20').val = 1500; getParam('19.11').val = 0; getParam('20.01').val = 2; getParam('40.07').val = 0; }
  else if (macroVal === 2) { getParam('99.04').val = 1; getParam('12.20').val = 50; getParam('19.11').val = 5; getParam('20.01').val = 2; getParam('20.06').val = 2; getParam('40.07').val = 0; }
  else if (macroVal === 11) { getParam('99.04').val = 1; getParam('19.11').val = 0; getParam('20.01').val = 5; getParam('20.05').val = 4; getParam('40.07').val = 0; }
  else if (macroVal === 12) { getParam('99.04').val = 1; getParam('19.11').val = 0; getParam('20.01').val = 3; getParam('20.12').val = 7; getParam('40.07').val = 0; }
  else if (macroVal === 13) { getParam('99.04').val = 1; getParam('19.11').val = 0; getParam('20.01').val = 2; getParam('28.11').val = 15; getParam('40.07').val = 0; }
  else if (macroVal === 14 || macroVal === 15) { getParam('99.04').val = 1; getParam('19.11').val = 0; getParam('20.01').val = 1; getParam('28.11').val = 16; getParam('40.07').val = 2; getParam('40.16').val = macroVal === 15 ? 13 : 11; }
  else if (macroVal === 16) { getParam('99.04').val = 1; getParam('10.24').val = 7; getParam('10.27').val = 15; getParam('10.30').val = 46; getParam('40.07').val = 2; }
  else { getParam('99.04').val = 1; getParam('19.11').val = 0; getParam('20.01').val = 2; getParam('20.12').val = 1; getParam('28.11').val = 1; getParam('40.07').val = 0; }
  state.eventLog.unshift({ type: 'INFO', code: 'MACR', aux: '00' + macroVal, name: getEnumLabel(getParam('96.05'), macroVal), time: new Date().toTimeString().slice(0, 8) });
  updateDILabels(); syncSliders(); recalcChecksums();
}

