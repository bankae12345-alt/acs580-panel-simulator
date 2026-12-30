/* Navigasi Menu Lengkap, Editor Parameter/Passcode 96.02, dan Keypad Handlers */
/* ============================================================================
 * EDITOR FUNCTIONS
 * ============================================================================ */
function openPasscodeEditor(returnAction = null) {
  pushView({ type: 'edit_passcode', digits: ['0','0','0','0','0','0','0','0'], cursor: 7, returnAction });
}
function openParamEditor(p) {
  if (!p) return;
  if (p.type === 'passcode') { openPasscodeEditor(); return; }
  if (p.type.startsWith('readonly')) { pushView({ type: 'param_view', code: p.code, idx: 0 }); return; }
  if (state.settingsLocked) { pushView({ type: 'lock_prompt', nextAction: () => openParamEditor(p) }); return; }
  if (state.running && RO_WHILE_RUNNING.has(p.code)) { showToast('Stop drive first!<br>(' + p.code + ' locked on run)'); return; }
  if (p.type === 'bitfield') pushView({ type: 'edit_bitfield', code: p.code, tempVal: Number(p.val) >>> 0, idx: 0 });
  else if (p.type === 'enum' || p.type === 'pointer') openEnumEditor(p.code);
  else openNumericEditor(p.code, false);
}
function openNumericEditor(code, isLocalRef = false) {
  if (!isLocalRef && state.settingsLocked) { pushView({ type: 'lock_prompt', nextAction: () => openNumericEditor(code, false) }); return; }
  const vector = isVectorMode();
  const p = isLocalRef
    ? (isTorqueMode()
        ? { val: state.torqueRefPct, min: getParam('30.19').val, max: getParam('30.20').val, dec: 1 }
        : { val: vector ? hzToRpm(state.localRefHz) : state.localRefHz, min: vector ? getParam('30.11').val : getParam('30.13').val, max: vector ? getParam('30.12').val : getParam('30.14').val, dec: vector ? 0 : 1 })
    : getParam(code);
  const absMax = Math.max(Math.abs(p.min), Math.abs(p.max));
  const intDigits = Math.max(1, Math.min(7, String(Math.floor(absMax)).length));
  const sign = p.min < 0 ? (p.val < 0 ? '-' : '+') : '';
  const dec = Math.min(3, p.dec || 0);
  const fixed = Math.abs(p.val).toFixed(dec).padStart(intDigits + (dec ? dec + 1 : 0), '0');
  pushView({ type: 'edit_num', code, isLocalRef, chars: (sign + fixed).split(''), cursor: (sign + fixed).length - 1, dec, min: p.min, max: p.max });
}
function openEnumEditor(code) {
  if (state.settingsLocked) { pushView({ type: 'lock_prompt', nextAction: () => openEnumEditor(code) }); return; }
  if (state.running && RO_WHILE_RUNNING.has(code)) { showToast('Stop drive first!'); return; }
  const p = getParam(code);
  pushView({ type: 'edit_enum', code, idx: Math.max(0, p.options.findIndex(o => o.v === p.val)) });
}
function adjustNumericDigit(delta) {
  const v = state.view;
  const ch = v.chars[v.cursor];
  let nextVal = parseFloat(v.chars.join(''));
  if (ch === '+' || ch === '-') nextVal = -nextVal;
  else if (ch >= '0' && ch <= '9') {
    const dotIdx = v.chars.indexOf('.');
    const power = dotIdx === -1 ? (v.chars.length - 1) - v.cursor : (v.cursor < dotIdx ? (dotIdx - 1) - v.cursor : -(v.cursor - dotIdx));
    nextVal = nextVal + delta * Math.pow(10, power);
  }
  nextVal = Math.max(v.min, Math.min(v.max, nextVal));
  const sign = v.min < 0 ? (nextVal < 0 ? '-' : '+') : '';
  const bodyLen = v.chars.filter(c => c !== '+' && c !== '-').length;
  v.chars = (sign + Math.abs(nextVal).toFixed(v.dec).padStart(bodyLen, '0')).split('');
  renderLCD();
}
function revertNumericToDefault() {
  const v = state.view;
  if (v.type !== 'edit_num') return;
  const defVal = v.isLocalRef ? (isTorqueMode() ? 50 : (isVectorMode() ? getParam('99.09').val : 50.0)) : getParam(v.code).def;
  const sign = v.min < 0 ? (defVal < 0 ? '-' : '+') : '';
  const bodyLen = v.chars.filter(c => c !== '+' && c !== '-').length;
  v.chars = (sign + Math.abs(defVal).toFixed(v.dec).padStart(bodyLen, '0')).split('');
  showToast('Default restored');
}
function moveNumericCursor(dir) {
  const v = state.view;
  let next = v.cursor + dir;
  if (next >= 0 && next < v.chars.length && v.chars[next] === '.') next += dir;
  if (next >= 0 && next < v.chars.length) v.cursor = next;
  renderLCD();
}
function afterMotorParamEdited(code) {
  recalcMotorDerived();
  if (MOTOR_DATA_CODES.has(code) && isVectorMode()) {
    state.idRunDone = false;
    getParam('99.13').val = 3; // Request Standstill ID run
    setWarning('AFF6');
    showToast('Motor data changed!<br>ID run (99.13) requested', 2000);
  }
}

/* ============================================================================
 * I/O, HELP & MENU TREE
 * ============================================================================ */
function getMacroDILabels() {
  const macro = getParam('96.05').val;
  if (macro === 2)  return ['Start (Hand)', 'Dir (Hand)', 'Hand/Auto', 'Run En(Mod)', 'Dir (Auto)', 'Start (Auto)'];
  if (macro === 11) return ['Start (pulse)', 'Stop (pulse)', 'Fwd/Rev', 'Const F1', 'Const F2', 'Not used'];
  if (macro === 12) return ['Start Fwd', 'Start Rev', 'Const F1', 'Const F2', 'Ramp Set 2', 'Run enable'];
  if (macro === 13) return ['Start/Stop', 'Fwd/Rev', 'Ref Up', 'Ref Down', 'Const F1', 'Run enable'];
  if (macro === 14) return ['Start PID', 'Int SP sel1', 'Int SP sel2', 'Const F1', 'Run enable', 'Not used'];
  if (macro === 15) return ['Start PID', 'Not used', 'Not used', 'Const F1', 'Run enable', 'Not used'];
  if (macro === 16) return ['Not used', 'Run enable', 'Not used', 'Not used', 'Not used', 'Start/Stop'];
  return ['Start/Stop', 'Direction', 'Const F1', 'Const F2', 'Ramp Set 2', 'Not used'];
}
function getIOItems() {
  const labels = getMacroDILabels();
  return [
    ...state.di.map((val, i) => ({ label: `DI${i+1}: ${val}`, val: labels[i], detail: `Terminal X2/X3 Pin ${13+i}\nSignal: ${val?'24 VDC (ON)':'0 VDC (OFF)'}\nFunction: ${labels[i]}` })),
    { label: `RO1: ${state.ro[0]}`, val: getEnumLabel(getParam('10.24'), getParam('10.24').val), detail: `Relay RO1 (X6: 19-21)\nState: ${state.ro[0]?'Energized':'Open'}\nSource: 10.24` },
    { label: `RO2: ${state.ro[1]}`, val: getEnumLabel(getParam('10.27'), getParam('10.27').val), detail: `Relay RO2 (X7: 22-24)\nState: ${state.ro[1]?'Energized':'Open'}\nSource: 10.27` },
    { label: `RO3: ${state.ro[2]}`, val: getEnumLabel(getParam('10.30'), getParam('10.30').val), detail: `Relay RO3 (X8: 25-27)\nState: ${state.ro[2]?'Energized':'Open'}\nSource: 10.30` },
    { label: `AI1`, val: `${state.ai1.toFixed(2)} V`, detail: `Analog In AI1 (X1: Pin 2)\nActual: ${state.ai1.toFixed(2)} V\nScaled (12.12): ${getParam('12.12').val.toFixed(2)}` },
    { label: `AI2`, val: `${state.ai2.toFixed(1)} mA`, detail: `Analog In AI2 (X1: Pin 5)\nActual: ${state.ai2.toFixed(1)} mA\nScaled (12.22): ${(getParam('12.22')?.val||0).toFixed(2)}` },
    { label: `AO1`, val: `${state.ao1.toFixed(1)} mA`, detail: `Analog Out AO1 (X1: Pin 7)\nActual: ${state.ao1.toFixed(2)} mA\nSource (13.12): ${getEnumLabel(getParam('13.12'),getParam('13.12').val)}` },
    { label: `AO2`, val: `${state.ao2.toFixed(1)} mA`, detail: `Analog Out AO2 (X1: Pin 8)\nActual: ${state.ao2.toFixed(2)} mA\nSource (13.22): ${getEnumLabel(getParam('13.22'),getParam('13.22').val)}` }
  ];
}
function getCurrentHelpText() {
  const v = state.view;
  if (v.type === 'home') return 'ACS580 R10 (EP060-0003).\nHeader icons: ◊=Panel Start/Stop, ▲▼=Panel Ref, Lock=96.02.\nRemote + ▲▼: Par 28.11/22.11 = [18] saved or [19] copied.';
  if (v.type === 'menu') return ACS580_DB.rootMenu[v.idx]?.help || 'Main menu.';
  if (v.type === 'edit_passcode') return '96.02 Pass code (8 digits).\nEnter 00000358 to TOGGLE Parameter Lock (Unlock <-> Lock).';
  if (v.type === 'param_list') { const p = v.getParams()[v.idx]; return p ? `${p.code} ${p.name}\nDefault: ${p.options?getEnumLabel(p,p.def):p.def} ${p.unit}\n\n${p.help}` : 'Empty.'; }
  if (v.type === 'fault_view' && state.activeFaults[v.idx || 0]) { const f = state.activeFaults[v.idx || 0]; return `Fault ${f.code} Aux:${f.aux}\n${f.desc}`; }
  if (v.type === 'param_view' || v.type === 'edit_num' || v.type === 'edit_enum' || v.type === 'edit_bitfield') {
    const p = v.isLocalRef ? { code:'Ref', name:'Panel Ref', help:'Use [◄/►] digit, [▲/▼] +/-, [Save].' } : getParam(v.code);
    return `${p.code} ${p.name}\n\n${p.help}`;
  }
  return 'Use [▲/▼] to highlight, Right softkey to Select/Edit, Left softkey to go Back.';
}

function openIDRunAssistant() {
  pushView({
    type: 'assistant', title: 'ID run wizard', stepIdx: 0,
    steps: [
      { heading: '1. Motor Control Mode', paramCode: '99.04', body: () => `Current: ${getEnumLabel(getParam('99.04'),getParam('99.04').val)}\nID run is mandatory in Vector mode (99.04=0).` },
      { heading: '2. Check Temp Limits', actionLabel: 'Apply -1500..1500', action: () => { getParam('30.11').val = -1500; getParam('30.12').val = 1500; showToast('Temp limits applied'); }, body: () => `30.11 Min: ${getParam('30.11').val} rpm\n30.12 Max: ${getParam('30.12').val} rpm\nNormal/Adv ID needs 30.11 < 0.` },
      { heading: '3. Select ID Run Type', paramCode: '99.13', body: () => `99.13: ${getEnumLabel(getParam('99.13'),getParam('99.13').val)}\nOptions: [1] Normal, [2] Reduced, [3] Standstill, [5] Calib, [6] Advanced.` },
      { heading: '4. Execute ID Run', actionLabel: 'Run Now', action: () => { popView(); if (getParam('99.13').val === 0) getParam('99.13').val = 3; startIDRun(); }, body: () => `Ensure motor is stopped & safe.\nPress 'Run Now' or switch to Local and press Start.` }
    ]
  });
}

function openRootMenuItem(id) {
  if (id === 'parameters') {
    pushView({
      type: 'list', title: 'Parameters', idx: 0,
      items: [
        { label: `Complete list (${ACS580_DB.groups.length} grp)`, arrow: true, act: () => pushView({ type: 'list', title: 'Complete list', idx: 0, items: ACS580_DB.groups.map(g => ({ label: `${g.num} ${g.name}`, arrow: true, act: () => pushView({ type: 'param_list', title: `${g.num} ${g.name}`, idx: 0, getParams: () => g.params }) })) }) },
        { label: 'Favorites', arrow: true, act: () => pushView({ type: 'favorites_list', idx: 0 }) },
        { label: 'Modified', arrow: true, act: () => pushView({ type: 'param_list', title: 'Modified parameters', idx: 0, getParams: () => Object.values(PARAM_MAP).filter(p => !p.type.startsWith('readonly') && p.type !== 'passcode' && Math.abs(Number(p.val) - Number(p.def)) > 1e-4) }) }
      ]
    });
  } else if (id === 'assistants') {
    pushView({
      type: 'list', title: 'Assistants', idx: 0,
      items: [
        { label: 'First start assistant', arrow: true, act: () => pushView({ type: 'assistant', title: 'First start', stepIdx: 0, steps: [
          { heading: '1. Language', body: () => `Language: ${getEnumLabel(getParam('96.01'), getParam('96.01').val)}\nPress Next.` },
          { heading: '2. Motor Nom Current', paramCode: '99.06', body: () => `99.06: ${formatParamVal(getParam('99.06'))}` },
          { heading: '3. Motor Nom Voltage', paramCode: '99.07', body: () => `99.07: ${formatParamVal(getParam('99.07'))}` },
          { heading: '4. Setup Complete', body: () => `Drive ${state.driveName} ready.` }
        ]}) },
        { label: 'ID run wizard', arrow: true, act: openIDRunAssistant },
        { label: 'Basic settings', arrow: true, act: () => pushView({ type: 'assistant', title: 'Basic settings', stepIdx: 0, steps: [
          { heading: 'Accel time 1', paramCode: '28.72', body: () => `28.72: ${formatParamVal(getParam('28.72'))}` },
          { heading: 'Decel time 1', paramCode: '28.73', body: () => `28.73: ${formatParamVal(getParam('28.73'))}` },
          { heading: 'Min frequency', paramCode: '30.13', body: () => `30.13: ${formatParamVal(getParam('30.13'))}` }
        ]}) },
        { label: 'Control macros', arrow: true, act: () => openEnumEditor('96.04') },
        { label: 'Process PID', arrow: true, act: () => pushView({ type: 'param_list', title: '40 Process PID set 1', idx: 0, getParams: () => ACS580_DB.groups.find(g => g.num === '40').params }) }
      ]
    });
  } else if (id === 'energy') {
    pushView({ type: 'energy', idx: 0 });
  } else if (id === 'diagnostics') {
    pushView({
      type: 'list', title: 'Diagnostics', idx: 0,
      getItems: () => [
        { label: 'Start/stop/ref summary', arrow: true, act: () => pushView({ type: 'drive_status' }) },
        { label: 'Limit status', val: state.activeLimits.length ? 'ACTIVE' : 'OK', arrow: true, act: () => pushView({ type: 'limit_status' }) },
        { label: 'Active faults', val: String(state.activeFaults.length), arrow: true, act: () => pushView({ type: 'fault_view', idx: 0 }) },
        { label: 'Active warnings', val: String(state.activeWarnings.length), arrow: true, act: () => pushView({ type: 'info_text', title: 'Active warnings', text: state.activeWarnings.length ? state.activeWarnings.map(w => `${w.code} ${w.name}\n${w.desc}`).join('\n\n') : 'No active warnings.' }) },
        { label: 'Active inhibits', val: String(state.inhibitList.length), arrow: true, act: () => pushView({ type: 'info_text', title: 'Active inhibits (06.18)', text: state.inhibitList.length ? `Word: ${formatParamVal(getParam('06.18'))}\n- ` + state.inhibitList.join('\n- ') : 'No active start inhibits.' }) },
        { label: 'Fault & event log', arrow: true, act: () => pushView({ type: 'list', title: 'Fault & event log', idx: 0, items: state.eventLog.map(e => ({ label: `${e.code} ${e.name}`, val: e.time, arrow: !!e.snap, act: () => {
          if (e.snap) pushView({ type: 'info_text', title: `Snapshot ${e.code}`, text: `Time: ${e.time} | Aux: ${e.aux}\nSpeed (05.80): ${e.snap.spd} rpm\nFreq  (05.81): ${e.snap.frq} Hz\nDC V  (05.82): ${e.snap.dc} V\nCurr  (05.83): ${e.snap.cur} A\nTorq  (05.84): ${e.snap.trq} %\nMSW   (05.85): 0x${(e.snap.msw>>>0).toString(16).toUpperCase()}\nInvT  (05.87): ${e.snap.invT} °C` });
        }})) }) }
      ]
    });
  } else if (id === 'backups') {
    pushView({
      type: 'list', title: 'Backups', idx: 0,
      getItems: () => [
        { label: 'Create manual backup', arrow: true, act: () => { createBackupNow(false); showToast('Manual backup saved'); } },
        { label: 'Save/Load User Sets', arrow: true, act: () => openEnumEditor('96.11') },
        ...loadBackups().map((b, i) => ({
          label: (b.isAuto ? '[A] ' : '') + b.name, arrow: true,
          act: () => pushView({ type: 'list', title: 'Backup options', idx: 0, items: [
            { label: 'Restore all parameters', act: () => { restoreBackupIndex(i); popView(); showToast('Restore complete'); } },
            { label: 'View info', act: () => pushView({ type: 'info_text', title: 'Backup info', text: `Name: ${b.name}\nType: ${b.isAuto?'Auto-backup':'Manual (max 2)'}\nParams: ${b.count}\nStorage: localStorage` }) },
            { label: 'Delete backup', act: () => { const l = loadBackups(); l.splice(i, 1); saveBackups(l); popView(); } }
          ]})
        }))
      ]
    });
  } else if (id === 'io') {
    pushView({ type: 'io', idx: 0 });
  } else if (id === 'primary') {
    pushView({
      type: 'list', title: 'Primary settings', idx: 0,
      getItems: () => [
        { label: 'Macro', val: getEnumLabel(getParam('96.05'), getParam('96.05').val), arrow: true, act: () => openEnumEditor('96.04') },
        { label: 'Motor & ID run', arrow: true, act: () => pushView({ type: 'param_list', title: '99 Motor data', idx: 0, getParams: () => ACS580_DB.groups.find(g => g.num === '99').params }) },
        { label: 'Start, stop, reference', arrow: true, act: () => pushView({ type: 'param_list', title: 'Start, stop, ref', idx: 0, getParams: () => ['19.11','19.12','19.14','19.16','20.01','20.02','20.06','20.11','20.12','20.19','20.21','20.22','22.11','28.11','28.15'].map(getParam).filter(Boolean) }) },
        { label: 'Ramps', arrow: true, act: () => pushView({ type: 'param_list', title: 'Ramps', idx: 0, getParams: () => ['28.71','28.72','28.73','28.82','23.11','23.12','23.13','23.23','23.32','21.03','21.04'].map(getParam).filter(Boolean) }) },
        { label: 'Limits', arrow: true, act: () => pushView({ type: 'param_list', title: '30 Limits', idx: 0, getParams: () => ACS580_DB.groups.find(g => g.num === '30').params }) },
        { label: 'Reset to defaults', arrow: true, act: () => pushView({ type: 'list', title: 'Reset to defaults', idx: 0, items: [
          { label: 'Selective (96.06)', arrow: true, act: () => openEnumEditor('96.06') },
          { label: 'Reset Home view', act: () => executeRestore(512) },
          { label: 'Clear fault/event log', act: () => { state.eventLog = []; getParam('04.11').val = 0; getParam('04.12').val = 0; getParam('04.13').val = 0; showToast('Log cleared (96.51)'); } }
        ]}) }
      ]
    });
  } else if (id === 'sysinfo') {
    const d = ACS580_DB.driveInfo;
    pushView({
      type: 'list', title: 'System info', idx: 0,
      items: [
        { label: 'Drive', arrow: true, act: () => pushView({ type: 'info_text', title: 'Drive', text: `Name     : ${state.driveName}\nType     : ${d.productType}\nBoard    : ${d.controlBoard}\nFW ver   : ${d.fwVersion}\nChk A    : ${formatParamVal(getParam('96.68'))}\nChk B    : ${formatParamVal(getParam('96.69'))}` }) },
        { label: 'Control panel', arrow: true, act: () => pushView({ type: 'info_text', title: 'Control panel', text: `Type     : ${d.panelType}\nHW ver   : ${d.panelHw}\nFW ver   : ${d.panelFw}\nS/N      : ${d.panelSn}\nMod by   : ${d.author}` }) },
        { label: 'QR code', arrow: true, act: () => pushView({ type: 'qr_code' }) }
      ]
    });
  } else if (id === 'settings') {
    pushView({
      type: 'list', title: 'Settings', idx: 0,
      getItems: () => [
        { label: 'Language', val: getEnumLabel(getParam('96.01'), getParam('96.01').val), arrow: true, act: () => openEnumEditor('96.01') },
        { label: 'Drive name', val: state.driveName, arrow: true, act: () => {
          const n = prompt('Edit Drive Name (max 10 chars):', state.driveName);
          if (n !== null && n.trim()) { state.driveName = n.trim().slice(0, 10); renderLCD(); }
        }},
        { label: 'Edit Home view', arrow: true, act: () => pushView({ type: 'edit_home', idx: 0 }) },
        { label: 'Display settings', arrow: true, act: () => pushView({ type: 'list', title: 'Display settings', idx: 0, getItems: () => [
          { label: 'Invert colors', val: state.inverted ? 'On' : 'Off', act: () => { state.inverted = !state.inverted; renderLCD(); } },
          { label: 'Contrast +', val: `${state.contrast}%`, act: () => { state.contrast = Math.min(150, state.contrast + 10); renderLCD(); } },
          { label: 'Contrast -', val: `${state.contrast}%`, act: () => { state.contrast = Math.max(60, state.contrast - 10); renderLCD(); } },
          { label: 'Backlight +', val: `${state.brightness}%`, act: () => { state.brightness = Math.min(120, state.brightness + 10); renderLCD(); } },
          { label: 'Backlight -', val: `${state.brightness}%`, act: () => { state.brightness = Math.max(60, state.brightness - 10); renderLCD(); } }
        ]}) },
        { label: 'Pass code (96.02)', val: state.settingsLocked ? 'Locked' : 'Open', arrow: true, act: () => openPasscodeEditor() }
      ]
    });
  }
}

/* ============================================================================
 * KEYPAD HANDLERS
 * ============================================================================ */
function flashBtn(id) { const el = document.getElementById(id); if (el) { el.classList.add('pressed'); setTimeout(() => el.classList.remove('pressed'), 120); } }

function handleSoftLeft() {
  flashBtn('btnSoftLeft');
  if (state.lockAnim || state.switchingLoc) return;
  if (state.idRun) { state.idRun = null; state.actualFreq = 0; state.actualSpeed = 0; popView(); showToast('ID run canceled'); return; }
  if (state.usbConnected) { state.usbConnected = false; renderLCD(); return; }
  if (state.progressTask) { state.progressTask = null; renderLCD(); return; }
  if (state.helpOpen) { state.helpOpen = false; renderLCD(); return; }
  if (state.view.type === 'home') { pushView({ type: 'options', idx: 0 }); return; }
  if (state.view.type === 'assistant' && state.view.stepIdx > 0) { state.view.stepIdx--; renderLCD(); return; }
  popView();
}

function handleSoftRight() {
  flashBtn('btnSoftRight');
  if (state.lockAnim || state.switchingLoc || state.usbConnected || state.progressTask || state.helpOpen || state.idRun) return;
  const v = state.view;
  const perms = getPanelPermissions();

  if (v.type === 'home') { pushView({ type: 'menu', idx: 0 }); return; }
  if (v.type === 'menu') { openRootMenuItem(ACS580_DB.rootMenu[v.idx].id); return; }
  if (v.type === 'lock_prompt') { const na = v.nextAction || null; popView(); openPasscodeEditor(na); return; }
  if (v.type === 'edit_passcode') {
    const entered = v.digits.join('');
    if (entered === state.passcodeTarget) {
      const targetLocked = !state.settingsLocked;
      const na = (!targetLocked && v.returnAction) ? v.returnAction : null;
      popView();
      runLockToggleAnimation(targetLocked, () => { if (na) na(); });
    } else if (entered === '00000000') popView();
    else showToast('Invalid pass code!');
    return;
  }
  if (v.type === 'options') {
    if (v.idx === 0) { if (perms.refEdit) openNumericEditor(null, true); else showToast('Ref controlled by Remote!'); }
    else if (v.idx === 1) {
      if (getParam('20.21').val === 1) { showToast('Blocked: 20.21=Forward'); return; }
      state.direction *= -1; state.localRefHz = Math.abs(state.localRefHz) * state.direction; syncSliders(); popView(); showToast(state.direction > 0 ? 'Forward' : 'Reverse');
    } else if (v.idx === 2) pushView({ type: 'edit_home', idx: 0 });
    else if (v.idx === 3) pushView({ type: 'fault_view', idx: 0 });
    else if (v.idx === 4) pushView({ type: 'info_text', title: 'Active warnings', text: state.activeWarnings.length ? state.activeWarnings.map(w => `${w.code} ${w.name}\n${w.desc}`).join('\n\n') : 'No active warnings.' });
    return;
  }
  if (v.type === 'list') { const items = typeof v.getItems === 'function' ? v.getItems() : v.items; if (items[v.idx]?.act) items[v.idx].act(); return; }
  if (v.type === 'favorites_list') { if (v.idx === 0) pushView({ type: 'favorites_edit', idx: 0 }); else openParamEditor(getParam(state.favorites[v.idx - 1])); return; }
  if (v.type === 'favorites_edit') { const all = Object.values(PARAM_MAP); const c = all[v.idx].code; const pos = state.favorites.indexOf(c); if (pos >= 0) state.favorites.splice(pos, 1); else state.favorites.push(c); renderLCD(); return; }
  if (v.type === 'param_list') { openParamEditor(v.getParams()[v.idx]); return; }
  if (v.type === 'param_view') {
    const p = getParam(v.code); if (p.type !== 'readonly') return;
    pushView({ type: 'list', title: 'Add to Home view', idx: 0, items: [0,1,2].map(sl => ({ label: `Replace slot ${sl+1} (${state.homeSlots[sl]})`, act: () => { state.homeSlots[sl] = v.code; popView(); showToast(`Added to slot ${sl+1}`); } })) }); return;
  }
  if (v.type === 'edit_bitfield') { getParam(v.code).val = v.tempVal; recalcChecksums(); state.autoBackupPending = true; popView(); showToast('Saved'); return; }
  if (v.type === 'edit_num') {
    const newVal = parseFloat(v.chars.join(''));
    if (v.isLocalRef) {
      if (isTorqueMode()) state.torqueRefPct = newVal;
      else {
        state.localRefHz = isVectorMode() ? rpmToHz(newVal) : newVal;
        state.savedRefs[state.controlLoc === 'Local' ? 'Local' : state.activeExt] = state.localRefHz;
        state.direction = state.localRefHz < 0 ? -1 : 1;
      }
      syncSliders(); popView(); showToast('Ref updated'); return;
    }
    getParam(v.code).val = Number(newVal.toFixed(v.dec));
    recalcChecksums(); createBackupNow(true);
    popView(); afterMotorParamEdited(v.code); syncSliders();
    if (!MOTOR_DATA_CODES.has(v.code)) showToast('Saved');
    return;
  }
  if (v.type === 'edit_enum') {
    const p = getParam(v.code);
    const chosen = p.options[v.idx].v;
    if (v.code === '96.04' && chosen !== 0) { popView(); runChangingParamsAnimation(() => applyMacro(chosen)); return; }
    if (v.code === '96.06' && chosen !== 0) { popView(); runChangingParamsAnimation(() => executeRestore(chosen)); return; }
    if (v.code === '96.11' && chosen !== 0) { popView(); handleUserSetOp(chosen); return; }
    if (v.code === '96.51' && chosen === 1) { state.eventLog = []; p.val = 0; popView(); showToast('Log cleared'); return; }
    if (v.code === '99.04' && chosen !== p.val) {
      p.val = chosen; popView();
      runChangingParamsAnimation(() => {
        if (chosen === 0 && getParam('99.14').val === 0) { getParam('99.13').val = 3; state.idRunDone = false; setWarning('AFF6'); showToast('Vector: ID run req (AFF6)', 2000); }
        else showToast(chosen === 0 ? 'Vector mode active' : 'Scalar mode active');
        syncSliders();
      });
      return;
    }
    p.val = chosen;
    recalcChecksums(); createBackupNow(true);
    if (MOTOR_DATA_CODES.has(v.code)) afterMotorParamEdited(v.code);
    if (v.code === '99.13' && chosen > 0) setWarning('AFF6');
    else if (v.code === '99.13' && chosen === 0) clearWarning('AFF6');
    popView(); syncSliders(); showToast('Saved');
    return;
  }
  if (v.type === 'io') { const it = getIOItems()[v.idx]; if (it) pushView({ type: 'info_text', title: it.label, text: it.detail }); return; }
  if (v.type === 'energy') {
    if (v.idx === 3) openEnumEditor('45.11');
    else if (v.idx === 4) openNumericEditor('45.12');
    else if (v.idx === 5) openNumericEditor('45.19');
    else if (v.idx === 6) { getParam('45.03').val = 0; getParam('45.06').val = 0; getParam('45.09').val = 0; showToast('Counters reset'); }
    return;
  }
  if (v.type === 'fault_view') { resetFaults(false); popView(); return; }
  if (v.type === 'edit_home') {
    const avail = ACS580_DB.groups.filter(g => ['01','03','05','12','13','35','40','45'].includes(g.num)).flatMap(g => g.params).filter(p => p.type === 'readonly');
    pushView({ type: 'list', title: `Slot ${v.idx+1} signal`, idx: 0, items: avail.map(p => ({ label: `${p.code} ${p.name}`, act: () => { state.homeSlots[v.idx] = p.code; popView(); } })) });
    return;
  }
  if (v.type === 'assistant') {
    const step = v.steps[v.stepIdx];
    if (step.paramCode) { openParamEditor(getParam(step.paramCode)); return; }
    if (step.action) { step.action(); return; }
    if (v.stepIdx < v.steps.length - 1) { v.stepIdx++; renderLCD(); } else { goHome(); showToast('Setup saved'); }
  }
}

function handleArrow(dir) {
  flashBtn({ up:'btnUp', down:'btnDown', left:'btnLeft', right:'btnRight' }[dir]);
  if (state.lockAnim || state.switchingLoc || state.usbConnected || state.progressTask || state.helpOpen || state.idRun) return;
  const v = state.view;
  const perms = getPanelPermissions();

  if (v.type === 'home') {
    if (dir === 'left') { state.homePage = (state.homePage + 3) % 4; renderLCD(); }
    else if (dir === 'right') { state.homePage = (state.homePage + 1) % 4; renderLCD(); }
    else if (perms.refEdit) {
      if (isTorqueMode()) {
        state.torqueRefPct = Math.max(getParam('30.19').val, Math.min(getParam('30.20').val, state.torqueRefPct + (dir === 'up' ? 2 : -2)));
      } else {
        const stepHz = isVectorMode() ? rpmToHz(dir === 'up' ? 20 : -20) : (dir === 'up' ? 0.5 : -0.5);
        state.localRefHz = Math.max(-500, Math.min(500, state.localRefHz + stepHz));
        const slotKey = state.controlLoc === 'Local' ? 'Local' : state.activeExt;
        state.savedRefs[slotKey] = state.localRefHz;
        if (state.controlLoc === 'Local') getParam('03.01').val = isVectorMode() ? hzToRpm(state.localRefHz) : state.localRefHz;
        else if (getParam('03.02')) getParam('03.02').val = isVectorMode() ? hzToRpm(state.localRefHz) : state.localRefHz;
      }
      syncSliders(); renderLCD();
    } else showToast('Ref locked (Remote)');
    return;
  }
  if (v.type === 'fault_view' && state.activeFaults.length > 1) {
    if (dir === 'up' || dir === 'down') { v.idx = ((v.idx || 0) + (dir === 'down' ? 1 : -1) + state.activeFaults.length) % state.activeFaults.length; renderLCD(); return; }
  }
  if (v.type === 'edit_passcode') {
    if (dir === 'left') v.cursor = (v.cursor + 7) % 8;
    else if (dir === 'right') v.cursor = (v.cursor + 1) % 8;
    else if (dir === 'up') v.digits[v.cursor] = String((parseInt(v.digits[v.cursor], 10) + 1) % 10);
    else if (dir === 'down') v.digits[v.cursor] = String((parseInt(v.digits[v.cursor], 10) + 9) % 10);
    renderLCD(); return;
  }
  if (v.type === 'edit_bitfield') {
    const p = getParam(v.code);
    if (dir === 'up') v.idx = (v.idx - 1 + p.bits.length) % p.bits.length;
    else if (dir === 'down') v.idx = (v.idx + 1) % p.bits.length;
    else v.tempVal = (v.tempVal ^ (1 << p.bits[v.idx].b)) >>> 0;
    renderLCD(); return;
  }
  if (v.type === 'param_view') {
    const p = getParam(v.code);
    if (p.type === 'readonly_bin' && p.bits && p.bits.length) {
      if (dir === 'up') { v.idx = ((v.idx||0) - 1 + p.bits.length) % p.bits.length; renderLCD(); return; }
      if (dir === 'down') { v.idx = ((v.idx||0) + 1) % p.bits.length; renderLCD(); return; }
    }
    if (dir === 'left') handleSoftLeft(); return;
  }
  if (v.type === 'edit_num') {
    if (dir === 'left') moveNumericCursor(-1);
    else if (dir === 'right') moveNumericCursor(1);
    else if (dir === 'up') adjustNumericDigit(1);
    else if (dir === 'down') adjustNumericDigit(-1);
    return;
  }
  if (v.type === 'assistant') {
    if (dir === 'right' && v.stepIdx < v.steps.length - 1) { v.stepIdx++; renderLCD(); }
    else if (dir === 'left' && v.stepIdx > 0) { v.stepIdx--; renderLCD(); }
    return;
  }
  if (v.type === 'lock_prompt') { if (dir === 'left') handleSoftLeft(); else if (dir === 'right') handleSoftRight(); return; }
  if (dir === 'left') { handleSoftLeft(); return; }
  if (dir === 'right') { handleSoftRight(); return; }

  let count = 0;
  if (v.type === 'menu') count = ACS580_DB.rootMenu.length;
  else if (v.type === 'options') count = 5;
  else if (v.type === 'list') count = (typeof v.getItems === 'function' ? v.getItems() : v.items).length;
  else if (v.type === 'favorites_list') count = state.favorites.length + 1;
  else if (v.type === 'favorites_edit') count = Object.keys(PARAM_MAP).length;
  else if (v.type === 'param_list') count = v.getParams().length;
  else if (v.type === 'edit_enum') count = getParam(v.code).options.length;
  else if (v.type === 'io') count = getIOItems().length;
  else if (v.type === 'energy') count = 7;
  else if (v.type === 'edit_home') count = 3;
  if (count > 0) { v.idx = (v.idx + (dir === 'down' ? 1 : -1) + count) % count; renderLCD(); }
}

/* ============================================================================
 * START / STOP / LOC-REM
 * ============================================================================ */
function handleStart() {
  flashBtn('btnStart');
  if (state.lockAnim || state.switchingLoc || state.usbConnected || state.idRun) return;
  const perms = getPanelPermissions();
  if (!perms.startStop) { showToast('Start blocked!<br>Remote control (DI/PLC)'); return; }
  if (state.activeFaults.length > 0) { showToast('Reset fault first'); return; }
  if (state.startInhibited && getParam('99.13').val === 0) { showToast('Start inhibited!<br>' + (state.inhibitList[0]||'')); return; }

  // If ID run requested in Local mode, execute ID Run first!
  if (state.controlLoc === 'Local' && getParam('99.13').val > 0) { startIDRun(); return; }
  state.running = true;
  renderLCD();
}

function handleStop() {
  flashBtn('btnStop');
  if (state.lockAnim || state.switchingLoc || state.usbConnected) return;
  if (state.idRun) { state.idRun = null; state.actualFreq = 0; state.actualSpeed = 0; popView(); showToast('ID run stopped'); return; }
  const perms = getPanelPermissions();
  if (!perms.stopOverride && !perms.startStop) { showToast('Controlled by Remote'); return; }
  state.running = false;
  if (state.controlLoc === 'Remote') { state.threeWireLatched = false; state.edgeArmed = false; }
  renderLCD();
}

function handleLocRem() {
  flashBtn('btnLocRem');
  if (state.lockAnim || state.switchingLoc || state.usbConnected || state.idRun) return;
  const target = (state.controlLoc === 'Local') ? 'Remote' : 'Local';
  if (target === 'Local' && getParam('19.17').val === 1) { showToast('Local disabled (19.17)'); return; }
  const prevRef = state.activeRefHz;
  state.switchingLoc = { target, pct: 15 };
  renderLCD();
  const iv = setInterval(() => {
    if (!state.switchingLoc) { clearInterval(iv); return; }
    state.switchingLoc.pct += 30;
    if (state.switchingLoc.pct >= 100) {
      clearInterval(iv);
      state.controlLoc = target;
      state.ctrlLocChangedLatch = true;
      setTimeout(() => { state.ctrlLocChangedLatch = false; }, 900);

      if (target === 'Local') {
        // Bumpless transfer Remote -> Local if running
        state.localRefHz = state.running ? state.actualFreq : state.savedRefs.Local;
      } else {
        const extRefSrc = isVectorMode()
          ? (state.activeExt === 'EXT2' ? getParam('22.18').val : getParam('22.11').val)
          : (state.activeExt === 'EXT2' ? getParam('28.15').val : getParam('28.11').val);
        if (extRefSrc === 19) { state.savedRefs[state.activeExt] = prevRef; state.localRefHz = prevRef; }
        else if (extRefSrc === 18) state.localRefHz = state.savedRefs[state.activeExt];
        // Edge mode: require fresh 0->1 after returning to Remote
        if ((state.activeExt==='EXT2'?getParam('20.07').val:getParam('20.02').val) === 0) state.edgeArmed = false;
      }
      state.switchingLoc = null;
      syncSliders(); showToast(target + ' active', 900);
    } else renderLCD();
  }, 140);
}

