/* Mesin Firmware Real-Time 100ms: ID Run, Scalar/Vector, Interlock 06.18, Ramp/Limits/Proteksi */
/* ============================================================================
 * WARNING & FAULT HELPERS (UP TO 3 ACTIVE + SNAPSHOT 05.80..05.88)
 * ============================================================================ */
function setWarning(code, aux = '0000') {
  if (state.activeWarnings.some(w => w.code === code)) return;
  const info = ACS580_DB.warningCatalog[code] || { name: 'Warning', desc: 'Check firmware manual.' };
  const now = new Date().toTimeString().slice(0, 8);
  state.activeWarnings.unshift({ code, aux, name: info.name, desc: info.desc, time: now });
  if (state.activeWarnings.length > 5) state.activeWarnings.pop();
  syncWarningRegisters();
}
function clearWarning(code) {
  state.activeWarnings = state.activeWarnings.filter(w => w.code !== code);
  syncWarningRegisters();
}
function syncWarningRegisters() {
  getParam('04.06').val = state.activeWarnings[0] ? (parseInt(state.activeWarnings[0].code, 16) || 0) : 0;
  getParam('04.07').val = state.activeWarnings[1] ? (parseInt(state.activeWarnings[1].code, 16) || 0) : 0;
  getParam('04.08').val = state.activeWarnings[2] ? (parseInt(state.activeWarnings[2].code, 16) || 0) : 0;
}
function syncFaultRegisters() {
  getParam('04.01').val = state.activeFaults[0] ? (parseInt(state.activeFaults[0].code, 16) || 0) : 0;
  getParam('04.02').val = state.activeFaults[1] ? (parseInt(state.activeFaults[1].code, 16) || 0) : 0;
  getParam('04.03').val = state.activeFaults[2] ? (parseInt(state.activeFaults[2].code, 16) || 0) : 0;
}
function captureSnapshot() {
  const snap = {
    spd: Number(state.actualSpeed.toFixed(2)),
    frq: Number(state.actualFreq.toFixed(2)),
    dc:  Number(getParam('01.11').val.toFixed(2)),
    cur: Number(getParam('01.07').val.toFixed(2)),
    trq: Number(getParam('01.10').val.toFixed(1)),
    msw: getParam('06.11').val,
    di:  getParam('10.02').val,
    invT: Number(getParam('05.11').val.toFixed(1)),
    ref: Number(state.activeRefHz.toFixed(2))
  };
  getParam('05.80').val = snap.spd;
  getParam('05.81').val = snap.frq;
  getParam('05.82').val = snap.dc;
  getParam('05.83').val = snap.cur;
  getParam('05.84').val = snap.trq;
  getParam('05.85').val = snap.msw;
  getParam('05.86').val = snap.di;
  getParam('05.87').val = snap.invT;
  getParam('05.88').val = snap.ref;
  return snap;
}
function triggerFault(code, aux = '0000', popup = true) {
  if (state.activeFaults.some(f => f.code === code)) return;
  const info = ACS580_DB.faultCatalog[code] || { name: 'Drive fault', crit: false, autoBit: -1, desc: 'Refer to FW manual Ch. 9.' };
  const now = new Date().toTimeString().slice(0, 8);
  const snap = captureSnapshot();
  const f = { code, aux, name: info.name, desc: info.desc, crit: info.crit, time: now, snap };
  state.activeFaults.unshift(f);
  if (state.activeFaults.length > 3) state.activeFaults.pop();
  state.running = false;
  state.idRun = null;

  // Shift historical latest faults (04.11 -> 04.12 -> 04.13)
  getParam('04.13').val = getParam('04.12').val;
  getParam('04.12').val = getParam('04.11').val;
  getParam('04.11').val = parseInt(code, 16) || 0;
  syncFaultRegisters();

  state.eventLog.unshift({ type: 'FAULT', code, aux, name: info.name, time: now, snap });

  // Prepare Autoreset timer if eligible (31.12..31.16)
  const mask = getParam('31.12').val;
  const trialsMax = getParam('31.14').val;
  const selFaultHex = (getParam('31.13').val >>> 0).toString(16).toUpperCase().padStart(4, '0');
  const matchBit = (info.autoBit >= 0 && ((mask >>> info.autoBit) & 1) === 1) ||
                   (((mask >>> 10) & 1) === 1 && code.toUpperCase() === selFaultHex);
  const windowMs = (getParam('31.15').val || 30) * 1000;
  state.autoResetTrials = state.autoResetTrials.filter(ts => (Date.now() - ts) < windowMs);
  if (matchBit && trialsMax > 0 && state.autoResetTrials.length < trialsMax && !state.autoResetTimer) {
    state.autoResetTimer = Math.max(0.5, getParam('31.16').val || 1.0);
  }

  if (popup) pushView({ type: 'fault_view', idx: 0 });
  updateIndicators();
}

function resetFaults(fromAuto = false) {
  if (!state.hwSTOClosed && state.activeFaults.some(f => f.code === '5091')) {
    if (!fromAuto) showToast('STO X4 still open!');
    return;
  }
  if (state.activeFaults.length > 0 || state.activeWarnings.length > 0) {
    state.eventLog.unshift({ type: 'RESET', code: '----', aux: fromAuto ? 'AUTO' : 'MAN ', name: fromAuto ? 'Autoreset' : 'Fault reset', time: new Date().toTimeString().slice(0, 8) });
  }
  state.activeFaults = [];
  state.autoResetTimer = 0;
  // Clear transient warnings but keep persistent condition warnings (AFF6, A5A0, AFEB, AFED)
  state.activeWarnings = state.activeWarnings.filter(w => ['AFF6', 'A5A0', 'AFEB', 'AFED'].includes(w.code));
  syncFaultRegisters();
  syncWarningRegisters();
  state.faultResetLatch = true;
  if (state.controlLoc === 'Remote') state.edgeArmed = false; // Require fresh 0->1 for Edge mode
  setTimeout(() => { state.faultResetLatch = false; }, 1200);
  updateIndicators();
  renderLCD();
}

/* ============================================================================
 * ID RUN ENGINE (FW MANUAL p. 35–40, 434–436, 503 FF61 AUX CODES)
 * ============================================================================ */
function startIDRun() {
  const mode = getParam('99.13').val;
  if (mode === 0) return;

  // R10 check: Adaptive [8] is for R1–R5 only
  if (mode === 8) {
    showToast('Adaptive ID: R1-R5 only!<br>Use Normal/Standstill', 2200);
    getParam('99.13').val = 3;
    return;
  }
  // Pre-checks -> trigger FF61 with exact aux codes (FW Manual p. 503)
  if (!state.hwMotorConnected) {
    triggerFault('FF61', '0005');
    return;
  }
  if (getParam('30.17').val <= getParam('99.06').val) {
    triggerFault('FF61', '0001');
    return;
  }
  if (getParam('30.20').val <= 100) {
    triggerFault('FF61', '0003');
    return;
  }
  const nomSpd = getParam('99.09').val || 1490;
  const maxSpd = getParam('30.12').val;
  const minSpd = getParam('30.11').val;
  if (mode === 1 || mode === 2 || mode === 6) {
    if (maxSpd <= 0.55 * nomSpd || (mode !== 2 && minSpd >= 0)) {
      triggerFault('FF61', '0002');
      return;
    }
  }
  const durationMap = { 1: 5.5, 2: 4.5, 3: 3.5, 5: 2.5, 6: 6.5 };
  const phaseMap = { 1: 'Normal ID run (80% rpm)', 2: 'Reduced ID run (55% rpm)', 3: 'Standstill DC magn.', 5: 'Current offset calib.', 6: 'Advanced ID run' };
  state.idRun = {
    mode,
    elapsed: 0,
    duration: durationMap[mode] || 4.0,
    pct: 0,
    phase: phaseMap[mode] || 'Identifying motor...'
  };
  state.eventLog.unshift({ type: 'INFO', code: 'IDRN', aux: '000' + mode, name: `ID run started (${phaseMap[mode]})`, time: new Date().toTimeString().slice(0, 8) });
  pushView({ type: 'id_run_view' });
}

function finishIDRun() {
  const mode = state.idRun.mode;
  state.idRun = null;
  // Update 99.14, motor model Group 98, clear 99.13 & AFF6, set 06.17 b0
  getParam('99.14').val = mode;
  getParam('99.13').val = 0;
  state.idRunDone = true;
  clearWarning('AFF6');
  recalcMotorDerived();
  // Slightly refresh identified motor model parameters (realistic variance)
  if (mode !== 5) {
    const jitter = () => (0.985 + Math.random() * 0.03);
    getParam('98.02').val = Number((0.01166 * jitter()).toFixed(5));
    getParam('98.03').val = Number((0.00462 * jitter()).toFixed(5));
    getParam('98.04').val = Number((2.69117 * jitter()).toFixed(5));
    getParam('98.05').val = Number((0.15984 * jitter()).toFixed(5));
    getParam('98.09').val = Number((getParam('98.02').val * 0.375).toFixed(5));
    getParam('98.10').val = Number((getParam('98.03').val * 0.375).toFixed(5));
    getParam('98.11').val = Number((3.21 * jitter()).toFixed(2));
    getParam('98.12').val = Number((0.19 * jitter()).toFixed(2));
  }
  state.running = false;
  state.actualFreq = 0;
  state.actualSpeed = 0;
  state.idRunEndedLatch = true;
  setTimeout(() => { state.idRunEndedLatch = false; }, 1500);
  recalcChecksums();
  state.eventLog.unshift({ type: 'INFO', code: 'IDOK', aux: '000' + mode, name: 'ID run completed', time: new Date().toTimeString().slice(0, 8) });
  if (state.view.type === 'id_run_view') popView();
  showToast('ID run done!<br>99.14 updated', 2000);
}

/* ============================================================================
 * LOCK / GEAR ANIMATIONS
 * ============================================================================ */
function runLockToggleAnimation(targetLocked, onComplete) {
  state.lockAnim = { stage: 'gears', title: 'Changing other parameters', targetLocked };
  renderLCD();
  setTimeout(() => {
    state.lockAnim = { stage: 'key', title: targetLocked ? 'Access: Parameter lock' : 'Access: End user', targetLocked };
    renderLCD();
    setTimeout(() => {
      state.settingsLocked = targetLocked;
      const p9603 = getParam('96.03');
      if (targetLocked) p9603.val = (p9603.val | (1 << 14)) | 1;
      else p9603.val = (p9603.val & ~(1 << 14)) | 1;
      getParam('96.02').val = 0;
      state.lockAnim = null;
      if (onComplete) onComplete();
      updateIndicators();
      renderLCD();
    }, 1250);
  }, 850);
}
function runChangingParamsAnimation(onComplete) {
  state.lockAnim = { stage: 'gears', title: 'Changing other parameters', targetLocked: state.settingsLocked };
  renderLCD();
  setTimeout(() => {
    state.lockAnim = null;
    if (onComplete) onComplete();
    recalcChecksums();
    updateIndicators();
    renderLCD();
  }, 850);
}

/* ============================================================================
 * CRITICAL FREQ / SPEED SKIP LOGIC (22.51..22.57 & 28.51..28.57)
 * ============================================================================ */
function applyCriticalBand(val, isVec) {
  const enParam = isVec ? getParam('22.51') : getParam('28.51');
  if (!enParam || (enParam.val & 1) === 0) return val;
  const pairs = isVec
    ? [[22.52,22.53],[22.54,22.55],[22.56,22.57]]
    : [[28.52,28.53],[28.54,28.55],[28.56,28.57]];
  for (const [loC, hiC] of pairs) {
    const lo = getParam(loC).val, hi = getParam(hiC).val;
    if (hi > lo && Math.abs(val) > lo && Math.abs(val) < hi) {
      return Math.sign(val || 1) * lo;
    }
  }
  return val;
}

/* ============================================================================
 * MAIN SIMULATION ENGINE (100 ms tick)
 * ============================================================================ */
function simTick() {
  const dt = 0.1;
  const nomF = getParam('99.08').val || 50;
  const nomI = getParam('99.06').val || 616;
  const nomV = getParam('99.07').val || 400;
  const nomSpd = getParam('99.09').val || 1490;
  const nomP = getParam('99.10').val || 355;
  const macro = getParam('96.05').val;
  const vector = isVectorMode();

  // 1. Analog Inputs Scaling
  const ai1Min = getParam('12.17').val, ai1Max = getParam('12.18').val;
  const ai1Ratio = (ai1Max > ai1Min) ? Math.max(0, Math.min(1, (state.ai1 - ai1Min) / (ai1Max - ai1Min))) : 0;
  const ai1Scaled = getParam('12.19').val + ai1Ratio * (getParam('12.20').val - getParam('12.19').val);
  getParam('12.11').val = state.ai1;
  getParam('12.12').val = ai1Scaled;
  if (getParam('12.101')) getParam('12.101').val = ai1Ratio * 100;

  const ai2Min = getParam('12.27').val, ai2Max = getParam('12.28').val;
  const ai2Ratio = (ai2Max > ai2Min) ? Math.max(0, Math.min(1, (state.ai2 - ai2Min) / (ai2Max - ai2Min))) : 0;
  const ai2Scaled = getParam('12.29').val + ai2Ratio * (getParam('12.30').val - getParam('12.29').val);
  getParam('12.21').val = state.ai2;
  if (getParam('12.22')) getParam('12.22').val = ai2Scaled;
  if (getParam('12.102')) getParam('12.102').val = ai2Ratio * 100;

  // 2. DI bitmask & external fault reset (31.11)
  let diBits = 0;
  state.di.forEach((b, i) => { if (b) diBits |= (1 << i); });
  getParam('10.01').val = diBits;
  getParam('10.02').val = diBits;

  const rstSrc = getParam('31.11').val;
  if (rstSrc >= 2 && rstSrc <= 7 && state.di[rstSrc - 2] === 1 && state.activeFaults.length > 0) {
    resetFaults(false);
  }

  // 3. Autoreset countdown (31.12..31.16)
  if (state.autoResetTimer > 0 && state.activeFaults.length > 0) {
    state.autoResetTimer -= dt;
    if (state.autoResetTimer <= 0) {
      state.autoResetTrials.push(Date.now());
      resetFaults(true);
    }
  }

  // 4. STO & Hardware Protections
  if (!state.hwSTOClosed) {
    const stoInd = getParam('31.22').val;
    if (state.running || stoInd === 0) {
      if (!state.activeFaults.some(f => f.code === '5091')) triggerFault('5091', '0000', true);
    } else if (stoInd === 1 || stoInd === 3) {
      setWarning('A5A0');
    }
  } else {
    clearWarning('A5A0');
  }

  // 5. Handle Active ID Run State Machine
  if (state.idRun) {
    state.idRun.elapsed += dt;
    state.idRun.pct = Math.min(100, Math.round((state.idRun.elapsed / state.idRun.duration) * 100));
    const p = state.idRun.pct / 100;
    if (state.idRun.mode === 3 || state.idRun.mode === 5) {
      state.actualFreq = 0; state.actualSpeed = 0;
      getParam('01.07').val = nomI * (state.idRun.mode === 3 ? 0.45 : 0.08);
    } else if (state.idRun.mode === 2) {
      state.actualFreq = nomF * 0.55 * Math.sin(p * Math.PI);
      state.actualSpeed = hzToRpm(state.actualFreq);
      getParam('01.07').val = nomI * 0.42;
    } else if (state.idRun.mode === 1) {
      state.actualFreq = nomF * 0.80 * Math.sin(p * Math.PI);
      state.actualSpeed = hzToRpm(state.actualFreq);
      getParam('01.07').val = nomI * 0.55;
    } else if (state.idRun.mode === 6) {
      state.actualFreq = nomF * 0.90 * Math.sin(p * Math.PI * 2);
      state.actualSpeed = hzToRpm(state.actualFreq);
      getParam('01.07').val = nomI * 0.65;
    }
    getParam('01.01').val = state.actualSpeed;
    getParam('01.06').val = state.actualFreq;
    if (state.idRun.elapsed >= state.idRun.duration) finishIDRun();
    updateIndicators();
    if (state.view.type === 'id_run_view') renderLCD();
    return;
  }

  // 6. Check Enable / Interlock Sources (20.12 Run Enable, 20.19 Start Enable, 20.22 Enable to Rotate, 21.05 E-Stop)
  const evalBinSrc = (v) => {
    if (v === 0) return false;
    if (v === 1) return true;
    if (v >= 2 && v <= 7) return state.di[v - 2] === 1;
    return true;
  };
  const runEnOk = evalBinSrc(getParam('20.12').val);
  const startEnOk = evalBinSrc(getParam('20.19').val);
  const rotEnOk = evalBinSrc(getParam('20.22').val);
  const emStopSrc = getParam('21.05').val;
  const emStopActive = (emStopSrc === 0) || (emStopSrc >= 3 && emStopSrc <= 8 && state.di[emStopSrc - 3] === 0);

  if (!runEnOk) setWarning('AFEB'); else clearWarning('AFEB');
  if (!rotEnOk) setWarning('AFED'); else clearWarning('AFED');
  if (getParam('99.13').val > 0) setWarning('AFF6'); else clearWarning('AFF6');

  const hasFault = state.activeFaults.length > 0;
  let inhBits = 0;
  const inhList = [];
  if (hasFault) { inhBits |= (1 << 0); inhList.push(`Active fault ${state.activeFaults[0].code}`); }
  if (state.ctrlLocChangedLatch) { inhBits |= (1 << 1); inhList.push('Ctrl location changed*'); }
  if (state.faultResetLatch) { inhBits |= (1 << 3); inhList.push('Fault reset*'); }
  if (!startEnOk) { inhBits |= (1 << 4); inhList.push('Lost start enable (20.19)'); }
  if (!runEnOk) { inhBits |= (1 << 5); inhList.push('Lost run enable (20.12)'); }
  if (!state.hwSTOClosed) { inhBits |= (1 << 7); inhList.push('STO active (X4)'); }
  if (state.idRunEndedLatch) { inhBits |= (1 << 9); inhList.push('ID run ended*'); }
  if (emStopActive) {
    const emMode = getParam('21.04').val;
    inhBits |= (1 << (11 + emMode));
    inhList.push(`Emergency stop (Off${emMode + 1})`);
  }
  if (state.autoResetTimer > 0) { inhBits |= (1 << 14); inhList.push(`Auto reset wait (${state.autoResetTimer.toFixed(1)}s)`); }
  state.inhibitBits = inhBits;
  state.inhibitList = inhList;
  state.startInhibited = (inhBits !== 0);
  if (getParam('06.18')) getParam('06.18').val = inhBits;

  // 7. Evaluate EXT1 / EXT2 (19.11)
  const extSel = getParam('19.11').val;
  let useExt2 = false;
  if (extSel === 1) useExt2 = true;
  else if (extSel >= 3 && extSel <= 8) useExt2 = state.di[extSel - 3] === 1;
  const newExt = useExt2 ? 'EXT2' : 'EXT1';

  // Handle switching EXT1 <-> EXT2 saved/copied ref
  if (state.controlLoc === 'Remote' && newExt !== state.prevExt) {
    const tgtSrc = vector
      ? (newExt === 'EXT2' ? getParam('22.18').val : getParam('22.11').val)
      : (newExt === 'EXT2' ? getParam('28.15').val : getParam('28.11').val);
    if (tgtSrc === 19) state.savedRefs[newExt] = state.activeRefHz; // Ref copied!
    if (tgtSrc === 18 || tgtSrc === 19) {
      state.localRefHz = state.savedRefs[newExt];
      syncSliders();
    }
    state.prevExt = newExt;
  }
  state.activeExt = newExt;

  const perms = getPanelPermissions();
  const opMode = activeCtrlMode(); // 2=Speed, 3=Torque, 10=Scalar

  // 8. Command Start/Stop & Raw Reference
  let cmdRun = state.running;
  let rawRefHz = state.localRefHz;

  if (state.controlLoc === 'Remote') {
    const cmdMode = useExt2 ? getParam('20.06').val : getParam('20.01').val;
    const trigType = useExt2 ? getParam('20.07').val : getParam('20.02').val; // 0=Edge, 1=Level
    const s1Code = useExt2 ? getParam('20.08').val : getParam('20.03').val;
    const s2Code = useExt2 ? getParam('20.09').val : getParam('20.04').val;
    const s3Code = useExt2 ? getParam('20.10').val : getParam('20.05').val;
    const s1 = evalBinSrc(s1Code) ? 1 : 0;
    const s2 = evalBinSrc(s2Code) ? 1 : 0;
    const s3 = evalBinSrc(s3Code) ? 1 : 0;
    const prev1 = useExt2 ? state.prevExtStart2 : state.prevExtStart1;

    let dir = 1;
    if (cmdMode === 11) {
      // Control panel Start/Stop while in Remote!
      cmdRun = state.running;
      dir = state.direction;
    } else if (cmdMode === 0) {
      cmdRun = false;
    } else if (cmdMode === 1) {
      if (trigType === 0) { if (s1 === 1 && prev1 === 0) state.edgeArmed = true; if (s1 === 0) state.edgeArmed = false; cmdRun = s1 === 1 && state.edgeArmed; }
      else cmdRun = s1 === 1;
    } else if (cmdMode === 2) {
      if (trigType === 0) { if (s1 === 1 && prev1 === 0) state.edgeArmed = true; if (s1 === 0) state.edgeArmed = false; cmdRun = s1 === 1 && state.edgeArmed; }
      else cmdRun = s1 === 1;
      dir = s2 ? -1 : 1;
    } else if (cmdMode === 3) {
      cmdRun = (s1 !== s2);
      dir = s2 ? -1 : 1;
    } else if (cmdMode === 4 || cmdMode === 5) {
      if (s1 === 1 && prev1 === 0 && s2 === 0) state.threeWireLatched = true;
      if (s2 === 1) state.threeWireLatched = false;
      cmdRun = state.threeWireLatched;
      if (cmdMode === 5) dir = s3 ? -1 : 1;
    } else {
      cmdRun = s1 === 1;
      dir = s2 ? -1 : 1;
    }
    if (useExt2) state.prevExtStart2 = s1; else state.prevExtStart1 = s1;
    state.direction = dir;

    // External Reference Source Selection
    const refSrc = vector
      ? (useExt2 ? getParam('22.18').val : getParam('22.11').val)
      : (useExt2 ? getParam('28.15').val : getParam('28.11').val);

    let baseHz = 0;
    if (refSrc === 0) baseHz = 0;
    else if (refSrc === 1) baseHz = vector ? rpmToHz(ai1Scaled) : ai1Scaled;
    else if (refSrc === 2) baseHz = vector ? rpmToHz(ai2Scaled) : ai2Scaled;
    else if (refSrc === 15) {
      const upS = evalBinSrc(getParam('22.73').val);
      const dnS = evalBinSrc(getParam('22.74').val);
      if (upS && !dnS) state.motorPotRef = Math.min(getParam('22.77').val, state.motorPotRef + 5 * dt);
      if (dnS && !upS) state.motorPotRef = Math.max(getParam('22.76').val, state.motorPotRef - 5 * dt);
      if (getParam('22.80')) getParam('22.80').val = state.motorPotRef;
      baseHz = vector ? rpmToHz(state.motorPotRef) : state.motorPotRef;
    } else if (refSrc === 16) {
      const sp = (getParam('40.16').val === 13 || getParam('40.16').val === 14)
        ? (state.localRefHz / nomF) * 100 : (state.ai1 / 10) * 100;
      const fb = ((state.ai2 - 4) / 16) * 100;
      const pidOut = Math.max(getParam('40.36').val, Math.min(getParam('40.37').val, 50 + (sp - fb) * getParam('40.32').val));
      if (getParam('40.01')) getParam('40.01').val = pidOut;
      if (getParam('40.02')) getParam('40.02').val = fb;
      if (getParam('40.03')) getParam('40.03').val = sp;
      if (getParam('40.04')) getParam('40.04').val = sp - fb;
      baseHz = (pidOut / 100) * nomF;
    } else if (refSrc === 18 || refSrc === 19) {
      // REMOTE PANEL REFERENCE ([18] ref saved / [19] ref copied)!
      baseHz = Math.abs(state.localRefHz);
      if (getParam('03.02')) getParam('03.02').val = vector ? hzToRpm(state.localRefHz) : state.localRefHz;
      if (state.localRefHz < 0 && cmdMode === 11) dir = -1;
    }

    // Constant freq/speed override (if DI selected)
    const c1 = evalBinSrc(vector ? getParam('22.22').val : getParam('28.22').val);
    const c2 = evalBinSrc(vector ? getParam('22.23').val : getParam('28.23').val);
    const c3 = evalBinSrc(vector ? getParam('22.24').val : getParam('28.24').val);
    const cIdx = (c1 ? 1 : 0) + (c2 ? 2 : 0) + (c3 ? 4 : 0);
    if (cIdx > 0) {
      const cCode = (vector ? '22.' : '28.') + (25 + cIdx);
      const cVal = getParam(cCode)?.val || 0;
      baseHz = vector ? rpmToHz(cVal) : cVal;
    }

    rawRefHz = baseHz * dir;
    // Start Enable (20.19): blocks NEW starts, does NOT stop running drive!
    if (cmdRun && !state.running && !startEnOk) cmdRun = false;
    state.running = cmdRun && !hasFault && runEnOk && rotEnOk && !emStopActive;
  } else {
    if (hasFault || !runEnOk || !rotEnOk || emStopActive) state.running = false;
    rawRefHz = state.localRefHz;
    getParam('03.01').val = vector ? hzToRpm(state.localRefHz) : state.localRefHz;
  }

  // 9. Critical Frequencies/Speeds Skip
  rawRefHz = applyCriticalBand(rawRefHz, vector);

  // 10. Direction Lock (20.21) & Exact Manual Bipolar/Unipolar Limits (Group 30)
  const activeLimits = [];
  let limW1 = 0, limW2 = 0;
  const dirLock = getParam('20.21').val; // 0=Request, 1=Forward, 2=Reverse
  if (dirLock === 1 && rawRefHz < 0) { rawRefHz = 0; activeLimits.push('Dir lock: Forward (20.21)'); }
  else if (dirLock === 2 && rawRefHz > 0) { rawRefHz = -Math.abs(rawRefHz); activeLimits.push('Dir lock: Reverse (20.21)'); }

  const minSpd = getParam('30.11').val, maxSpd = getParam('30.12').val;
  const minFrq = getParam('30.13').val, maxFrq = getParam('30.14').val;
  const effMin = vector ? rpmToHz(minSpd) : Math.max(minFrq, minSpd !== -1500 ? rpmToHz(minSpd) : -500);
  const effMax = vector ? rpmToHz(maxSpd) : Math.min(maxFrq, maxSpd !== 1500 ? rpmToHz(maxSpd) : 500);

  let clampedRefHz = rawRefHz;
  if (effMin >= 0) {
    // Unipolar or symmetric dual-band per FW Manual p. 303-304
    if (dirLock === 1) {
      if (clampedRefHz < effMin) { clampedRefHz = effMin; limW1 |= (1 << (vector ? 8 : 10)); activeLimits.push(vector ? `Min speed (${minSpd.toFixed(0)} rpm)` : `Min freq (${minFrq.toFixed(2)} Hz)`); }
      if (clampedRefHz > effMax) { clampedRefHz = effMax; limW1 |= (1 << (vector ? 7 : 9));  activeLimits.push(vector ? `Max speed (${maxSpd.toFixed(0)} rpm)` : `Max freq (${maxFrq.toFixed(2)} Hz)`); }
    } else if (dirLock === 2) {
      clampedRefHz = -Math.min(effMax, Math.max(effMin, Math.abs(clampedRefHz)));
    } else {
      // Request: two ranges [+min..+max] and [-max..-min]
      const s = clampedRefHz < 0 ? -1 : 1;
      const mag = Math.abs(clampedRefHz);
      if (mag < effMin) { clampedRefHz = s * effMin; limW1 |= (1 << (vector ? 8 : 10)); activeLimits.push(vector ? `Min speed (${minSpd.toFixed(0)} rpm)` : `Min freq (${minFrq.toFixed(2)} Hz)`); }
      else if (mag > effMax) { clampedRefHz = s * effMax; limW1 |= (1 << (vector ? 7 : 9)); activeLimits.push(vector ? `Max speed (${maxSpd.toFixed(0)} rpm)` : `Max freq (${maxFrq.toFixed(2)} Hz)`); }
    }
  } else {
    if (clampedRefHz < effMin) { clampedRefHz = effMin; limW1 |= (1 << (vector ? 8 : 10)); activeLimits.push(vector ? `Min speed (${minSpd.toFixed(0)} rpm)` : `Min freq (${minFrq.toFixed(2)} Hz)`); }
    if (clampedRefHz > effMax) { clampedRefHz = effMax; limW1 |= (1 << (vector ? 7 : 9));  activeLimits.push(vector ? `Max speed (${maxSpd.toFixed(0)} rpm)` : `Max freq (${maxFrq.toFixed(2)} Hz)`); }
  }

  state.activeRefHz = clampedRefHz;
  getParam('19.01').val = vector ? opMode : 10;
  if (getParam('28.01')) getParam('28.01').val = clampedRefHz;
  if (getParam('23.01')) getParam('23.01').val = hzToRpm(clampedRefHz);

  // 11. Ramping + S-Curve Shape (23.32/23.33, 28.82/28.83) + Run Enable Stop Mode (20.11) + E-Stop (21.04)
  const rampSel = vector ? getParam('23.11').val : getParam('28.71').val;
  const rampSet2 = (rampSel === 1) || (rampSel === 6 && state.di[4] === 1);
  const accTime = vector
    ? (rampSet2 ? getParam('23.14').val : getParam('23.12').val)
    : (rampSet2 ? getParam('28.74').val : getParam('28.72').val);
  let decTime = vector
    ? (rampSet2 ? getParam('23.15').val : getParam('23.13').val)
    : (rampSet2 ? getParam('28.75').val : getParam('28.73').val);
  const shapeTime = vector
    ? (rampSet2 ? getParam('23.33').val : getParam('23.32').val)
    : (rampSet2 ? getParam('28.83').val : getParam('28.82').val);
  const stopMode = emStopActive
    ? (getParam('21.04').val === 1 ? 0 : 1)
    : (!runEnOk ? getParam('20.11').val : getParam('21.03').val);
  if (emStopActive && getParam('21.04').val === 2) decTime = Math.max(0.1, getParam('23.23').val);

  const scaleBase = vector ? rpmToHz(getParam('46.01').val || 1500) : (getParam('46.02').val || 50);
  const goalHz = (state.running && !hasFault) ? (isTorqueMode() ? Math.sign(state.torqueRefPct || 1) * effMax * Math.min(1, Math.abs(state.torqueRefPct) / Math.max(10, state.loadPct)) : clampedRefHz) : 0.0;
  const diff = goalHz - state.actualFreq;
  const isDecel = (state.actualFreq !== 0) && (Math.abs(goalHz) < Math.abs(state.actualFreq));

  // DC Bus Voltage + Mains Loss Ride-Through (30.31) + Overvoltage Control (30.30)
  let regenBoostV = 0;
  if (isDecel && stopMode === 1 && Math.abs(diff) > 1.0) {
    regenBoostV = Math.min(320, (scaleBase / Math.max(0.1, decTime)) * 4.5);
    if (getParam('30.30').val === 1 && (526.5 + regenBoostV) > 779) {
      decTime = Math.max(decTime, 4.0);
      regenBoostV = 252.5;
      limW2 |= (1 << 1);
      activeLimits.push('Overvoltage control (30.30)');
    }
  }

  let dcVolt = hasFault && state.activeFaults.some(f => f.code === '3210') ? 845.0
             : (526.5 + regenBoostV + (Math.random() - 0.5) * 0.5);

  if (!state.hwMainsNormal) {
    state.mainsLossTimer += dt;
    if (getParam('30.31').val === 1 && Math.abs(state.actualFreq) > 3.0 && state.running) {
      // Ride-through: hold DC bus at 400 V while coasting motor generates energy
      dcVolt = 400.0;
      limW2 |= (1 << 0);
      activeLimits.push('Undervoltage control (30.31)');
      state.actualFreq -= Math.sign(state.actualFreq) * 2.5 * dt;
    } else {
      dcVolt = Math.max(330, 526.5 - state.mainsLossTimer * 90);
      if (dcVolt <= 374 && !hasFault) triggerFault('3220', '0000', true);
    }
  } else {
    state.mainsLossTimer = 0;
  }

  let modulating = state.running && !hasFault && state.hwSTOClosed;
  if (!state.running && (stopMode === 0 || !state.hwSTOClosed)) {
    modulating = false;
    const coastStep = (nomF / 2.8) * dt;
    if (Math.abs(state.actualFreq) <= coastStep) state.actualFreq = 0;
    else state.actualFreq -= Math.sign(state.actualFreq) * coastStep;
  } else if (state.hwMainsNormal) {
    if (!state.running && Math.abs(state.actualFreq) > 0.02) modulating = true;
    if (Math.abs(diff) > 0.02) {
      const isAccel = Math.abs(goalHz) > Math.abs(state.actualFreq) || (Math.sign(goalHz) !== Math.sign(state.actualFreq) && state.actualFreq !== 0);
      let maxRate = scaleBase / Math.max(0.1, isAccel ? accTime : decTime);
      // S-curve softening when Shape time > 0
      if (shapeTime > 0.05) {
        const sFactor = Math.min(1.0, Math.abs(diff) / Math.max(0.5, shapeTime * 2.5));
        maxRate *= (0.35 + 0.65 * sFactor);
      }
      const step = maxRate * dt;
      if (Math.abs(diff) <= step) state.actualFreq = goalHz;
      else state.actualFreq += Math.sign(diff) * step;
    } else state.actualFreq = goalHz;
  }

  if (state.running && effMin > 0 && Math.abs(state.actualFreq) >= effMin && Math.abs(goalHz) >= effMin) {
    if (Math.abs(state.actualFreq) < effMin) state.actualFreq = Math.sign(goalHz || 1) * effMin;
  }
  state.modulating = modulating;
  state.ramping = state.running && Math.abs(state.actualFreq - goalHz) > 0.08;
  if (getParam('28.02')) getParam('28.02').val = state.actualFreq;
  if (getParam('23.02')) getParam('23.02').val = hzToRpm(state.actualFreq);

  // 12. Speed, Output Voltage (U/F 97.20 + IR Comp 97.13 + Energy Opt 45.11), Current & Torque
  const absF = Math.abs(state.actualFreq);
  const fRatio = Math.min(1.5, absF / nomF);
  let speedRpm = hzToRpm(state.actualFreq);
  if (!vector && absF > 0.05) {
    const slipGain = (100 - getParam('97.49').val) / 100;
    speedRpm = speedRpm * (1 - 0.012 * (state.loadPct / 100) * slipGain);
    if (state.running && minSpd > 0 && absF >= effMin - 0.05 && Math.abs(speedRpm) < minSpd) {
      speedRpm = Math.sign(state.actualFreq || 1) * minSpd;
    }
  }
  state.actualSpeed = speedRpm;

  // Output voltage curve (Scalar honors 97.20 Linear/Squared, 97.13 IR Comp, overridden by 45.11 Energy Optimizer!)
  let outVolt = 0;
  if (modulating && absF > 0.05) {
    const ufMode = getParam('97.20').val; // 0=Linear, 1=Squared
    const enOpt = getParam('45.11').val === 1;
    let baseRatio = Math.min(1, fRatio);
    if (!vector) {
      if (enOpt) baseRatio = Math.pow(baseRatio, 1.35) * (0.85 + 0.15 * Math.min(1, state.loadPct / 100));
      else if (ufMode === 1) baseRatio = baseRatio * baseRatio;
      const irMaxF = (getParam('97.94').val / 100) * nomF;
      const irBoost = absF < irMaxF ? (getParam('97.13').val / 100) * (1 - absF / Math.max(1, irMaxF)) : 0;
      outVolt = Math.min(nomV, nomV * (baseRatio + irBoost));
    } else {
      outVolt = Math.min(nomV, nomV * baseRatio);
    }
  }

  const maxCur = getParam('30.17').val;
  const maxTrq = getParam('30.20').val;
  let rawTrq = modulating && absF > 0.05 ? (isTorqueMode() ? Math.abs(state.torqueRefPct) : state.loadPct) : 0;
  if (rawTrq > maxTrq) { rawTrq = maxTrq; limW2 |= (1 << 3); activeLimits.push(`Max torque (${maxTrq.toFixed(0)}%)`); }
  const torque = modulating && absF > 0.05 ? (rawTrq * Math.sign(state.actualFreq || 1)) : 0;

  let rawCurr = modulating && absF > 0.05
    ? nomI * (0.26 + 0.74 * (rawTrq / 100) * Math.pow(Math.max(0.15, fRatio), 0.55))
    : 0;
  if (rawCurr > maxCur) { rawCurr = maxCur; limW2 |= (1 << 9); activeLimits.push(`Current limit (${maxCur.toFixed(1)} A)`); }

  const power = modulating && absF > 0.05 ? (nomP * (rawTrq / 100) * Math.pow(fRatio, 1.35)) : 0;

  // Overvoltage Trip check (when 30.30 disabled)
  if (!hasFault && dcVolt >= 842) triggerFault('3210', '0000', true);

  // Stall Protection (31.24..31.28)
  const stallFn = getParam('31.24').val;
  const stallCurLim = (getParam('31.25').val / 100) * nomI;
  const stallSpdHit = vector ? (Math.abs(speedRpm) < getParam('31.26').val) : (absF < getParam('31.27').val);
  if (modulating && rawCurr > stallCurLim && stallSpdHit && stallFn > 0) {
    state.stallTimer += dt;
    if (state.stallTimer >= Math.max(1.5, Math.min(20, getParam('31.28').val))) {
      if (stallFn === 1) setWarning('A780');
      else if (stallFn === 2 && !hasFault) triggerFault('7121', '0000', true);
    }
  } else {
    state.stallTimer = 0;
    clearWarning('A780');
  }

  // Motor I2t Overload & Thermal Model (Group 35)
  const tripLvl = (getParam('35.51').val / 100) * nomI;
  const ratioSq = modulating ? Math.pow(rawCurr / Math.max(1, tripLvl), 2) : 0;
  if (ratioSq > 1.0) state.overloadI2t = Math.min(105, state.overloadI2t + (ratioSq - 0.85) * 4.5 * dt);
  else state.overloadI2t = Math.max(10, state.overloadI2t - 1.8 * dt);
  if (getParam('35.05')) getParam('35.05').val = state.overloadI2t;

  const thermalTarget = modulating ? (getParam('35.50').val + Math.pow(rawCurr / nomI, 2) * getParam('35.54').val) : 26;
  getParam('35.01').val += (thermalTarget - getParam('35.01').val) * 0.02;
  if (!hasFault && getParam('35.11').val === 1) {
    if (state.overloadI2t >= 100 || getParam('35.01').val >= getParam('35.12').val) triggerFault('7122', '0000', true);
    else if (state.overloadI2t >= 88 || getParam('35.01').val >= getParam('35.13').val) setWarning('A783');
    else clearWarning('A783');
  }

  // Signal Supervision 1 (32.05..32.10)
  const sup1Fn = getParam('32.05').val;
  if (sup1Fn > 0) {
    const supSigVal = getParam('32.07').val === 4 ? rawCurr : (getParam('32.07').val === 1 ? speedRpm : absF);
    const hit = (sup1Fn === 1 && supSigVal < getParam('32.09').val) || (sup1Fn === 2 && supSigVal > getParam('32.10').val);
    getParam('32.01').val = hit ? (getParam('32.01').val | 1) : (getParam('32.01').val & ~1);
    if (hit && getParam('32.06').val === 1) setWarning('A8B0'); else clearWarning('A8B0');
  }

  // Update Limit Words & Group 01
  state.activeLimits = activeLimits;
  if (getParam('30.01')) getParam('30.01').val = limW1;
  if (getParam('30.02')) getParam('30.02').val = limW2;

  getParam('01.01').val = speedRpm;
  if (getParam('01.02')) getParam('01.02').val = speedRpm;
  if (getParam('01.03')) getParam('01.03').val = (speedRpm / nomSpd) * 100;
  getParam('01.06').val = state.actualFreq;
  getParam('01.07').val = rawCurr;
  if (getParam('01.08')) getParam('01.08').val = (rawCurr / nomI) * 100;
  if (getParam('01.09')) getParam('01.09').val = (rawCurr / 657) * 100;
  getParam('01.10').val = torque;
  getParam('01.11').val = dcVolt;
  getParam('01.13').val = outVolt;
  getParam('01.14').val = power;
  if (getParam('01.15')) getParam('01.15').val = (power / nomP) * 100;
  if (getParam('01.16')) getParam('01.16').val = (power / 355) * 100;
  getParam('01.17').val = power * 0.94;
  if (getParam('01.61')) getParam('01.61').val = Math.abs(speedRpm);
  if (getParam('01.62')) getParam('01.62').val = Math.abs((speedRpm / nomSpd) * 100);
  if (getParam('01.63')) getParam('01.63').val = absF;
  if (getParam('01.64')) getParam('01.64').val = Math.abs(torque);
  if (getParam('01.65')) getParam('01.65').val = Math.abs(power);

  // Status Words (06.11, 06.16, 06.17)
  let msw = 0;
  if (!hasFault && runEnOk && state.hwSTOClosed) msw |= 0b000000011;
  if (state.running && !hasFault) msw |= 0b000000100;
  if (hasFault) msw |= 0b000001000;
  if (state.activeWarnings.length > 0) msw |= (1 << 7);
  if (state.running && !state.ramping) msw |= (1 << 8);
  if (state.controlLoc === 'Remote') msw |= (1 << 9);
  getParam('06.11').val = msw;

  let dsw1 = 0;
  if (!hasFault && runEnOk && state.hwSTOClosed) dsw1 |= 0b0001001;
  if (state.startInhibited) dsw1 |= (1 << 1);
  if (modulating) dsw1 |= (1 << 5) | (1 << 6);
  if (activeLimits.length > 0) dsw1 |= (1 << 7);
  if (state.controlLoc === 'Local') dsw1 |= (1 << 8);
  else dsw1 |= (useExt2 ? (1 << 11) : (1 << 10));
  if (rotEnOk) dsw1 |= (1 << 13);
  getParam('06.16').val = dsw1;

  let dsw2 = 0;
  if (state.idRunDone) dsw2 |= (1 << 0);
  if (modulating) dsw2 |= (1 << 1);
  if (isTorqueMode()) dsw2 |= (1 << 2);
  else if (vector) dsw2 |= (1 << 3);
  if (getParam('06.17')) getParam('06.17').val = dsw2;

  if (getParam('05.11')) getParam('05.11').val += ((modulating ? (32 + rawTrq * 0.35) : 28) - getParam('05.11').val) * 0.03;

  // Relay & Analog Outputs
  state.ro[0] = (!hasFault && runEnOk && state.hwSTOClosed) ? 1 : 0;
  state.ro[1] = (modulating && absF > 0.1) ? 1 : 0;
  state.ro[2] = hasFault ? 0 : 1;
  getParam('10.21').val = (state.ro[0] ? 1 : 0) | (state.ro[1] ? 2 : 0) | (state.ro[2] ? 4 : 0);

  state.ao1 = Math.min(20, (absF / nomF) * 20);
  state.ao2 = Math.min(20, (rawCurr / nomI) * 20);
  getParam('13.11').val = state.ao1;
  getParam('13.21').val = state.ao2;

  // Energy efficiency & Hours run
  if (state.running && absF > 0.5) {
    const compP = getParam('45.19').val || 355;
    const savedKw = Math.max(0, compP - power);
    const dkwh = (savedKw * dt) / 360;
    getParam('45.03').val += dkwh;
    getParam('45.06').val = getParam('45.03').val * getParam('45.12').val;
    getParam('45.09').val = getParam('45.03').val * getParam('45.18').val;
    getParam('01.50').val += (power * dt) / 360;
    if (getParam('05.03')) getParam('05.03').val += dt / 3600;
  }

  state.histTimer++;
  if (state.histTimer >= 3) {
    state.histTimer = 0;
    state.freqHistory.push(state.actualFreq); state.freqHistory.shift();
    state.currHistory.push(rawCurr); state.currHistory.shift();
  }

  updateIndicators();
  if (state.lockAnim || state.switchingLoc) return;
  const isLiveList = state.view.type === 'param_list' && /^(01|03|04|05|06|10|12|13|30|32|35|40|45)/.test(state.view.title || '');
  if (['home', 'io', 'energy', 'drive_status', 'limit_status', 'param_view', 'fault_view'].includes(state.view.type) || isLiveList || (state.toastUntil && Date.now() >= state.toastUntil)) {
    if (state.toastUntil && Date.now() >= state.toastUntil) state.toastUntil = 0;
    renderLCD();
  }
}

