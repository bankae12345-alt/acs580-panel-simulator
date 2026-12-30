/* Event Bindings, Keyboard Shortcuts & Inisialisasi Simulator */
/* ============================================================================
 * INDICATORS & SIDE PANEL CONTROLS
 * ============================================================================ */
function updateIndicators() {
  const led = document.getElementById('statusLed');
  const badge = document.getElementById('simDriveBadge');
  led.className = 'status-led';

  if (state.idRun) {
    led.classList.add('blink-green');
    badge.textContent = `ID RUN ${state.idRun.pct}%`;
    badge.className = 'badge-state idrun';
  } else if (state.usbConnected || state.switchingLoc || state.lockAnim) {
    led.classList.add('blink-green');
    badge.textContent = state.lockAnim ? 'UPDATING...' : (state.switchingLoc ? 'SWITCHING...' : 'USB ACTIVE');
    badge.className = 'badge-state';
  } else if (state.activeFaults.length > 0) {
    led.classList.add(state.activeFaults[0].crit ? 'blink-red' : 'red');
    badge.textContent = `FAULT ${state.activeFaults[0].code}`;
    badge.className = 'badge-state fault';
  } else if (state.activeWarnings.length > 0 || state.ramping) {
    led.classList.add('blink-green');
    badge.textContent = state.ramping ? 'RAMPING' : `WARN ${state.activeWarnings[0].code}`;
    badge.className = state.ramping ? 'badge-state run' : 'badge-state warn';
  } else if (state.running) {
    badge.textContent = isVectorMode() ? `RUN ${Math.round(state.actualSpeed)} rpm` : `RUN ${state.actualFreq.toFixed(1)} Hz`;
    badge.className = 'badge-state run';
  } else {
    badge.textContent = state.startInhibited ? 'INHIBITED' : 'STOPPED';
    badge.className = state.startInhibited ? 'badge-state warn' : 'badge-state';
  }

  document.getElementById('pillRO1').classList.toggle('on', state.ro[0] === 1);
  document.getElementById('pillRO2').classList.toggle('on', state.ro[1] === 1);
  document.getElementById('pillRO3').classList.toggle('on', state.ro[2] === 1);

  document.getElementById('miniFreq').textContent = `${state.actualFreq.toFixed(1)} Hz`;
  document.getElementById('miniSpeed').textContent = `${Math.round(state.actualSpeed)} rpm`;
  document.getElementById('miniCurr').textContent = `${getParam('01.07').val.toFixed(1)} A`;
  document.getElementById('miniDc').textContent = `${Math.round(getParam('01.11').val)} V`;
  document.getElementById('miniTherm').textContent = `${state.overloadI2t.toFixed(0)}% / ${getParam('35.01').val.toFixed(0)}°`;
  document.getElementById('lblActiveMode').textContent = `${isVectorMode()?'Vector':'Scalar'} • ${getEnumLabel(getParam('96.05'), getParam('96.05').val)}`;
  document.getElementById('lblExtLoc').textContent = state.activeExt + (state.activeExt === 'EXT1' ? ' (Hand)' : ' (Auto)');

  const lockLbl = document.getElementById('lblLockState');
  lockLbl.textContent = state.settingsLocked ? 'LOCKED (b14=1)' : 'OPEN (b14=0)';
  lockLbl.style.color = state.settingsLocked ? '#fbbf24' : '#4ade80';

  updateScadaGauges();
}

function updateScadaGauges() {
  const arcMax = 75.4;
  const maxRpm = Math.max(1500, getParam('30.12').val || 1500);
  const maxHz = Math.max(50, getParam('30.14').val || 50);
  const rpm = Math.abs(state.actualSpeed || 0);
  const hz = Math.abs(state.actualFreq || 0);
  const loadPct = Math.min(150, Math.abs(state.loadPct || 0));

  const setArc = (id, frac) => {
    const el = document.getElementById(id);
    if (el) el.style.strokeDashoffset = (arcMax * (1 - Math.max(0, Math.min(1, frac)))).toFixed(1);
  };
  setArc('scadaArcSpeed', rpm / maxRpm);
  setArc('scadaArcFreq', hz / maxHz);
  setArc('scadaArcLoad', loadPct / 150);

  const vSpd = document.getElementById('scadaValSpeed');
  const vHz = document.getElementById('scadaValFreq');
  const vLd = document.getElementById('scadaValLoad');
  if (vSpd) vSpd.textContent = `${Math.round(state.actualSpeed)}`;
  if (vHz) vHz.textContent = `${state.actualFreq.toFixed(1)}`;
  if (vLd) vLd.textContent = `${Math.round(state.loadPct)}%`;

  const mState = document.getElementById('scadaMotorState');
  const mSub = document.getElementById('scadaMotorDir');
  const mRing = document.getElementById('scadaMotorRing');
  if (mState && mSub && mRing) {
    if (state.activeFaults.length > 0) {
      mState.textContent = 'MOTOR FAULT';
      mState.className = 'scada-motor-title fault';
      mRing.setAttribute('stroke', '#ef4444');
    } else if (state.running && rpm > 1) {
      mState.textContent = state.actualSpeed >= 0 ? 'MOTOR RUN (FWD)' : 'MOTOR RUN (REV)';
      mState.className = 'scada-motor-title run';
      mRing.setAttribute('stroke', '#22c55e');
    } else {
      mState.textContent = 'MOTOR IDLE';
      mState.className = 'scada-motor-title';
      mRing.setAttribute('stroke', '#38bdf8');
    }
    mSub.textContent = `${Math.round(state.actualSpeed)} rpm • Load ${Math.round(state.loadPct)}%`;
  }
}

function updateDILabels() {
  const labels = getMacroDILabels();
  const grid = document.getElementById('diGrid');
  grid.innerHTML = '';
  state.di.forEach((v, i) => {
    const btn = document.createElement('button');
    btn.className = 'di-btn' + (v ? ' on' : '');
    btn.innerHTML = `<strong>DI${i+1}: ${v}</strong><span>${labels[i]}</span>`;
    btn.onclick = () => { state.di[i] = state.di[i] ? 0 : 1; if (typeof initPanel3DControls === 'function') initPanel3DControls();
updateDILabels(); };
    grid.appendChild(btn);
  });
}

function syncSliders() {
  const sl = document.getElementById('slLocalRef');
  const valEl = document.getElementById('valLocalRef');
  const lbl = document.getElementById('lblLocalRef');
  if (isTorqueMode()) {
    lbl.textContent = 'Torque Ref'; sl.min = -150; sl.max = 150; sl.step = 5; sl.value = state.torqueRefPct;
    valEl.textContent = `${state.torqueRefPct.toFixed(0)} %`;
  } else if (isVectorMode()) {
    lbl.textContent = 'Speed Ref'; sl.min = Math.min(0, getParam('30.11').val); sl.max = Math.max(1500, getParam('30.12').val); sl.step = 10;
    const rpm = Math.round(hzToRpm(state.localRefHz)); sl.value = rpm; valEl.textContent = `${rpm} rpm`;
  } else {
    lbl.textContent = 'Freq Ref'; sl.min = Math.min(0, getParam('30.13').val); sl.max = Math.max(50, getParam('30.14').val); sl.step = 0.2;
    sl.value = state.localRefHz.toFixed(1); valEl.textContent = `${state.localRefHz.toFixed(1)} Hz`;
  }
}

/* EVENT BINDINGS */
function bindHoldButton(id, action) {
  const el = document.getElementById(id);
  if (!el) return;
  let holdTimer = null;
  let repeatTimer = null;
  const stopHold = () => {
    clearTimeout(holdTimer);
    clearInterval(repeatTimer);
    holdTimer = null;
    repeatTimer = null;
  };
  el.addEventListener('pointerdown', e => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    stopHold();
    action();
    holdTimer = setTimeout(() => {
      repeatTimer = setInterval(action, 85);
    }, 280);
  });
  ['pointerup', 'pointerleave', 'pointercancel'].forEach(evt => {
    el.addEventListener(evt, stopHold);
  });
  window.addEventListener('pointerup', stopHold);
  window.addEventListener('blur', stopHold);
}

document.getElementById('btnSoftLeft').onclick = handleSoftLeft;
document.getElementById('btnSoftRight').onclick = handleSoftRight;
bindHoldButton('btnUp', () => handleArrow('up'));
bindHoldButton('btnDown', () => handleArrow('down'));
document.getElementById('btnLeft').onclick = () => handleArrow('left');
document.getElementById('btnRight').onclick = () => handleArrow('right');
document.getElementById('btnHelp').onclick = () => { flashBtn('btnHelp'); state.helpOpen = !state.helpOpen; renderLCD(); };
document.getElementById('btnStart').onclick = handleStart;
document.getElementById('btnStop').onclick = handleStop;
document.getElementById('btnLocRem').onclick = handleLocRem;
document.getElementById('btnUsbFlap').onclick = () => { state.usbConnected = !state.usbConnected; renderLCD(); };

document.getElementById('btnToggleSim').onclick = function() {
  const p = document.getElementById('simPanel'); p.classList.toggle('hidden');
  this.textContent = p.classList.contains('hidden') ? 'Tampilkan Panel' : 'Sembunyikan Panel';
};
document.getElementById('slLocalRef').oninput = function() {
  const raw = parseFloat(this.value);
  if (isTorqueMode()) { state.torqueRefPct = raw; document.getElementById('valLocalRef').textContent = `${raw.toFixed(0)} %`; }
  else if (isVectorMode()) { state.localRefHz = rpmToHz(raw); document.getElementById('valLocalRef').textContent = `${Math.round(raw)} rpm`; }
  else { state.localRefHz = raw; document.getElementById('valLocalRef').textContent = `${raw.toFixed(1)} Hz`; }
  state.savedRefs[state.controlLoc === 'Local' ? 'Local' : state.activeExt] = state.localRefHz;
  renderLCD();
};
document.getElementById('slLoad').oninput = function() { state.loadPct = parseInt(this.value, 10); document.getElementById('valLoad').textContent = `${state.loadPct} %`; };
document.getElementById('slAI1').oninput = function() { state.ai1 = parseFloat(this.value); document.getElementById('valAI1').textContent = `${state.ai1.toFixed(2)} V`; };
document.getElementById('slAI2').oninput = function() { state.ai2 = parseFloat(this.value); document.getElementById('valAI2').textContent = `${state.ai2.toFixed(1)} mA`; };

document.getElementById('btnHW_STO').onclick = function() {
  state.hwSTOClosed = !state.hwSTOClosed;
  this.className = 'di-btn ' + (state.hwSTOClosed ? 'on' : 'danger');
  this.innerHTML = state.hwSTOClosed ? '<strong>STO X4: OK</strong><span>Closed (Safe)</span>' : '<strong>STO X4: OPEN</strong><span>Tripped / Safe</span>';
};
document.getElementById('btnHW_Motor').onclick = function() {
  state.hwMotorConnected = !state.hwMotorConnected;
  this.className = 'di-btn ' + (state.hwMotorConnected ? 'on' : 'danger');
  this.innerHTML = state.hwMotorConnected ? '<strong>Motor: ON</strong><span>Connected</span>' : '<strong>Motor: OFF</strong><span>Disconnected</span>';
};
document.getElementById('btnHW_Mains').onclick = function() {
  state.hwMainsNormal = !state.hwMainsNormal;
  this.className = 'di-btn ' + (state.hwMainsNormal ? 'on' : 'danger');
  this.innerHTML = state.hwMainsNormal ? '<strong>Mains: 400V</strong><span>Normal AC</span>' : '<strong>Mains: LOSS</strong><span>Sag / Blackout</span>';
};

document.getElementById('btnQuickRamp').onclick = () => { getParam('28.72').val = 5.0; getParam('28.73').val = 5.0; getParam('23.12').val = 5.0; getParam('23.13').val = 5.0; showToast('Ramp set to 5.0 s'); };
document.getElementById('btnResetRamp').onclick = () => { getParam('28.72').val = 20.0; getParam('28.73').val = 20.0; getParam('23.12').val = 5.0; getParam('23.13').val = 5.0; showToast('Ramp reset to R10'); };
document.getElementById('btnToggleModeQuick').onclick = () => {
  if (state.running) { showToast('Stop drive first!'); return; }
  const next = isVectorMode() ? 1 : 0;
  getParam('99.04').val = next;
  runChangingParamsAnimation(() => {
    if (next === 0 && getParam('99.14').val === 0) { getParam('99.13').val = 3; state.idRunDone = false; setWarning('AFF6'); showToast('Vector: ID run req'); }
    else showToast(next === 0 ? 'Vector mode (rpm)' : 'Scalar mode (Hz)');
    syncSliders();
  });
};
document.getElementById('btnPresetPhoto').onclick = () => {
  // Exact replication of user's real-world photo image_6db275.jpg: Remote ▲▼ 48.6 Hz, 01.01/01.07/05.03
  state.driveName = 'ACS580';
  getParam('99.04').val = 1; // Scalar
  getParam('28.11').val = 18; // Control panel (ref saved)
  getParam('19.11').val = 0; // Force EXT1
  getParam('20.01').val = 2; // DI1 Start/Stop
  getParam('28.72').val = 2.0; // Quick ramp for demo
  state.di[0] = 1; if (typeof initPanel3DControls === 'function') initPanel3DControls();
updateDILabels();
  state.controlLoc = 'Remote';
  state.activeExt = 'EXT1';
  state.savedRefs.EXT1 = 48.6;
  state.localRefHz = 48.6;
  state.loadPct = 98; document.getElementById('slLoad').value = 98; document.getElementById('valLoad').textContent = '98 %';
  state.homeSlots = ['01.01', '01.07', '05.03']; // Motor speed used, Motor current, Hours run!
  state.homePage = 0;
  state.running = true;
  state.actualFreq = 48.6;
  syncSliders(); goHome(); showToast('Preset Remote ▲▼ 48.6 Hz');
};

document.getElementById('btnTrigFault').onclick = () => triggerFault(document.getElementById('selFaultCode').value, '0000', true);
document.getElementById('btnTrigWarn').onclick = () => { setWarning('A581'); showToast('Warning A581'); };
document.getElementById('btnClearAll').onclick = () => resetFaults(false);
document.getElementById('btnOpen9602').onclick = () => openPasscodeEditor();
document.getElementById('btnOpenIDRun').onclick = () => openIDRunAssistant();
document.getElementById('btnExportJSON').onclick = exportJSONBackup;
document.getElementById('btnImportJSON').onclick = () => document.getElementById('fileImportJSON').click();
document.getElementById('fileImportJSON').onchange = (e) => {
  const f = e.target.files[0]; if (!f) return;
  const r = new FileReader();
  r.onload = () => {
    try {
      const obj = JSON.parse(r.result);
      if (obj && obj.data) {
        Object.keys(obj.data).forEach(k => { if (PARAM_MAP[k] && !PARAM_MAP[k].type.startsWith('readonly')) PARAM_MAP[k].val = obj.data[k]; });
        recalcMotorDerived(); recalcChecksums(); if (typeof initPanel3DControls === 'function') initPanel3DControls();
updateDILabels(); syncSliders(); showToast('JSON imported');
      }
    } catch (err) { showToast('Invalid JSON file'); }
  };
  r.readAsText(f);
  e.target.value = '';
};
document.getElementById('btnUsbSim').onclick = () => { state.usbConnected = !state.usbConnected; renderLCD(); };
document.getElementById('btnGoHome').onclick = goHome;

window.addEventListener('keydown', e => {
  if (['INPUT', 'SELECT', 'TEXTAREA'].includes(document.activeElement.tagName)) return;
  const k = e.key;
  if (k === 'ArrowUp') { e.preventDefault(); handleArrow('up'); }
  else if (k === 'ArrowDown') { e.preventDefault(); handleArrow('down'); }
  else if (k === 'ArrowLeft') { e.preventDefault(); handleArrow('left'); }
  else if (k === 'ArrowRight') { e.preventDefault(); handleArrow('right'); }
  else if (k === 'Enter' || k === 'F2') { e.preventDefault(); handleSoftRight(); }
  else if (k === 'Escape' || k === 'Backspace' || k === 'F1') { e.preventDefault(); handleSoftLeft(); }
  else if (k === '?' || k === 'h' || k === 'H') { e.preventDefault(); flashBtn('btnHelp'); state.helpOpen = !state.helpOpen; renderLCD(); }
  else if (k === 'r' || k === 'R') { e.preventDefault(); handleStart(); }
  else if (k === 's' || k === 'S') { e.preventDefault(); handleStop(); }
  else if (k === 'l' || k === 'L') { e.preventDefault(); handleLocRem(); }
  else if ((k === 'd' || k === 'D') && state.view.type === 'edit_num') { e.preventDefault(); revertNumericToDefault(); }
});

if (typeof initPanel3DControls === 'function') initPanel3DControls();
updateDILabels();
syncSliders();
renderLCD();
setInterval(simTick, 100);

(function startScadaMotorAnim() {
  let angle = 0;
  let lastTs = performance.now();
  function step(ts) {
    const dt = Math.min(0.1, (ts - lastTs) / 1000);
    lastTs = ts;
    const rotor = document.getElementById('scadaMotorRotor');
    if (rotor && Math.abs(state.actualSpeed) > 0.5) {
      const loadDrag = 1 - Math.min(0.25, Math.max(0, (state.loadPct - 100) * 0.004));
      const degPerSec = (state.actualSpeed / 1500) * 540 * loadDrag;
      angle = (angle + degPerSec * dt) % 360;
      rotor.setAttribute('transform', `rotate(${angle.toFixed(1)} 46 37)`);
    }
    requestAnimationFrame(step);
  }
  requestAnimationFrame(step);
})();
