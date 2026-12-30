/* Renderer Layar LCD Monokrom, SVG Roda Gigi & Kunci, Grafik Tren, QR Code */
/* ============================================================================
 * NAVIGASI & RENDER LCD
 * ============================================================================ */
function pushView(newView) { state.navStack.push(state.view); state.view = newView; state.helpOpen = false; renderLCD(); }
function popView() { state.helpOpen = false; state.view = state.navStack.length ? state.navStack.pop() : { type: 'home' }; renderLCD(); }
function goHome() { state.helpOpen = false; state.usbConnected = false; state.navStack = []; state.view = { type: 'home' }; renderLCD(); }
function getClockStr() {
  const d = new Date(Date.now() + state.timeOffsetMin * 60000);
  return `${String(d.getHours()).padStart(2,'0')}:${String(d.getMinutes()).padStart(2,'0')}`;
}

function renderListHTML(items, selIdx, maxRows = 6) {
  const total = items.length;
  if (total === 0) return `<div style="padding:18px;font-size:11px;text-align:center;">&lt;Empty&gt;</div>`;
  let start = 0;
  if (total > maxRows) start = Math.max(0, Math.min(selIdx - Math.floor(maxRows / 2), total - maxRows));
  const slice = items.slice(start, start + maxRows);
  let rows = '';
  slice.forEach((it, i) => {
    const realIdx = start + i;
    const act = realIdx === selIdx ? 'active' : '';
    const rightTxt = it.val !== undefined ? `<span class="lcd-item-val">${it.val}</span>` : (it.arrow ? '<span>&#9656;</span>' : '');
    const prefix = it.icon ? `<span style="width:14px;display:inline-block;text-align:center;font-weight:700;">${it.icon}</span>` : '';
    rows += `<div class="lcd-item ${act}"><span class="lcd-item-label">${prefix}${it.label}</span>${rightTxt}</div>`;
  });
  const thumbH = Math.max(16, Math.round((Math.min(maxRows, total) / total) * 100));
  const thumbTop = total > maxRows ? Math.round((start / (total - maxRows)) * (100 - thumbH)) : 0;
  return `<div class="lcd-list-wrap"><div class="lcd-list">${rows}</div><div class="lcd-scrollbar"><div class="lcd-scroll-thumb" style="height:${thumbH}%;top:${thumbTop}%;"></div></div></div>`;
}

function drawGraphCanvas(canvasId, values, minV, maxV) {
  const cv = document.getElementById(canvasId);
  if (!cv) return;
  const ctx = cv.getContext('2d');
  const w = cv.width, h = cv.height;
  ctx.clearRect(0, 0, w, h);
  const fg = state.inverted ? '#edf3e8' : '#101310';
  ctx.strokeStyle = fg; ctx.globalAlpha = 0.25; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(0, h / 2); ctx.lineTo(w, h / 2); ctx.stroke();
  ctx.globalAlpha = 1; ctx.lineWidth = 2;
  ctx.beginPath();
  values.forEach((v, i) => {
    const x = (i / Math.max(1, values.length - 1)) * w;
    const norm = (v - minV) / Math.max(0.01, maxV - minV);
    const y = h - 4 - Math.max(0, Math.min(1, norm)) * (h - 8);
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  });
  ctx.stroke();
}

function buildGearsSVG() {
  function gearPath(cx, cy, rOut, rIn, teeth) {
    let d = '';
    for (let i = 0; i < teeth; i++) {
      const a0 = (i / teeth) * Math.PI * 2, a1 = ((i + 0.22) / teeth) * Math.PI * 2;
      const a2 = ((i + 0.5) / teeth) * Math.PI * 2, a3 = ((i + 0.72) / teeth) * Math.PI * 2;
      const p = (r, a) => `${(cx + r * Math.cos(a)).toFixed(1)},${(cy + r * Math.sin(a)).toFixed(1)}`;
      d += (i === 0 ? 'M' : 'L') + p(rIn, a0) + 'L' + p(rOut, a1) + 'L' + p(rOut, a2) + 'L' + p(rIn, a3);
    }
    return d + 'Z';
  }
  return `<svg class="gears-svg" viewBox="0 0 112 84"><g class="gear-big"><path d="${gearPath(38, 34, 24, 17, 8)}"/><circle class="gear-hole" cx="38" cy="34" r="9"/><circle cx="38" cy="34" r="4"/></g><g class="gear-small"><path d="${gearPath(76, 56, 20, 14, 8)}"/><circle class="gear-hole" cx="76" cy="56" r="7.5"/><circle cx="76" cy="56" r="3.2"/></g></svg>`;
}
function buildKeySVG(isLocking) {
  return `<svg class="key-svg" viewBox="0 0 186 78"><rect x="44" y="12" width="10" height="54" rx="2" fill="none" stroke="var(--lcd-fg)" stroke-width="2"/><rect x="45.5" y="42" width="7" height="22.5" fill="var(--lcd-fg)"/><g class="${isLocking ? 'key-group-lock' : 'key-group-unlock'}"><path d="M68 33 L130 33 L130 45 L112 45 L108 50 L103 45 L97 45 L93 50 L88 45 L77 45 L72 42 L68 39 Z" fill="var(--lcd-bg)" stroke="var(--lcd-fg)" stroke-width="2.2" stroke-linejoin="round"/><line x1="72" y1="38" x2="128" y2="38" stroke="var(--lcd-fg)" stroke-width="1.6"/><ellipse cx="150" cy="39" rx="22" ry="20" fill="var(--lcd-bg)" stroke="var(--lcd-fg)" stroke-width="2.2"/><ellipse cx="150" cy="39" rx="16" ry="14" fill="none" stroke="var(--lcd-fg)" stroke-width="1.4" stroke-dasharray="2 2"/><circle cx="161" cy="39" r="4.5" fill="var(--lcd-bg)" stroke="var(--lcd-fg)" stroke-width="1.8"/></g></svg>`;
}

function renderLCD() {
  const scr = document.getElementById('lcdScreen');
  scr.classList.toggle('inverted', state.inverted);
  scr.style.setProperty('--lcd-contrast', (state.contrast / 100).toFixed(2));
  scr.style.setProperty('--lcd-bright', (state.brightness / 100).toFixed(2));

  // Header dynamic permissions (FW Manual p. 43-44)
  const perms = getPanelPermissions();
  const dIcon = perms.startStop ? `<span class="hdr-diamond"><svg viewBox="0 0 14 14"><polygon points="7,1 13,7 7,13 1,7"/><line x1="7" y1="4" x2="7" y2="10"/></svg></span>` : '';
  document.getElementById('hdrLeft').innerHTML = `${perms.text}${dIcon}`;
  document.getElementById('hdrDriveName').textContent = state.driveName;

  document.getElementById('hdrRefArrows').innerHTML = perms.refEdit ? '<span>&#9650;</span><span>&#9660;</span>' : '';
  const lockEl = document.getElementById('hdrLockIcon');
  lockEl.className = 'hdr-lock-icon' + (state.settingsLocked ? ' locked' : '');
  lockEl.innerHTML = state.settingsLocked
    ? `<svg viewBox="0 0 16 16"><rect x="3" y="7" width="10" height="7" rx="1"/><path d="M5 7V5a3 3 0 0 1 6 0v2"/></svg>`
    : `<svg viewBox="0 0 16 16"><rect x="3" y="7" width="10" height="7" rx="1"/><path d="M5 7V4.5a3 3 0 0 1 5.8-1"/></svg>`;

  const refDisplay = isTorqueMode()
    ? `${state.torqueRefPct.toFixed(0)} %`
    : (isVectorMode() ? `${hzToRpm(state.activeRefHz).toFixed(0)} rpm` : `${state.activeRefHz.toFixed(1)} Hz`);
  document.getElementById('hdrRef').textContent = refDisplay;

  // Status Icon
  const rotEl = document.getElementById('hdrRotIcon');
  rotEl.className = 'rot-icon';
  if (state.activeFaults.length > 0) {
    rotEl.classList.add('blink');
    rotEl.innerHTML = `<svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="6"/><line x1="5" y1="5" x2="11" y2="11"/><line x1="11" y1="5" x2="5" y2="11"/></svg>`;
  } else if (state.startInhibited && !state.running && !state.idRun) {
    rotEl.innerHTML = `<svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="6"/><line x1="4" y1="12" x2="12" y2="4"/></svg>`;
  } else {
    const rev = state.activeRefHz < 0 || state.actualFreq < -0.05;
    if ((state.running || state.idRun) && Math.abs(state.actualFreq) > 0.05) {
      rotEl.classList.add(rev ? 'spin-rev' : 'spin-fwd');
      if (state.ramping) rotEl.classList.add('ramping');
    } else if (state.running && Math.abs(state.activeRefHz) < 0.05) {
      rotEl.classList.add('blink');
    }
    rotEl.innerHTML = rev
      ? `<svg viewBox="0 0 16 16"><path d="M12.5 9.5 A5 5 0 1 0 3.5 6.5"/><polyline points="2.5,3.5 3.5,7 7,6"/></svg>`
      : `<svg viewBox="0 0 16 16"><path d="M3.5 9.5 A5 5 0 1 1 12.5 6.5"/><polyline points="13.5,3.5 12.5,7 9,6"/></svg>`;
  }

  document.getElementById('ftrClock').textContent = state.view.type === 'home' && state.homePage > 0 ? `${state.homePage + 1}/4` : getClockStr();
  const body = document.getElementById('lcdBody');
  const fL = document.getElementById('ftrLeft');
  const fR = document.getElementById('ftrRight');
  const toastHTML = state.toastUntil > Date.now() ? `<div class="lcd-toast">${state.toastMsg}</div>` : '';

  if (state.lockAnim) {
    body.innerHTML = `<div class="anim-stage"><div class="anim-title">${state.lockAnim.title}</div>${state.lockAnim.stage === 'gears' ? buildGearsSVG() : buildKeySVG(state.lockAnim.targetLocked)}</div>`;
    fL.textContent = ''; fR.textContent = ''; return;
  }
  if (state.switchingLoc) {
    body.innerHTML = `<div style="margin:auto;text-align:center;font-size:11px;width:85%;"><div class="lcd-spinner"></div><div style="font-weight:800;margin-bottom:4px;">Changing control location</div><div style="font-size:10px;margin-bottom:6px;">Switching to ${state.switchingLoc.target}...</div><div class="lcd-bar-outer"><div class="lcd-bar-fill" style="width:${state.switchingLoc.pct}%"></div></div></div>`;
    fL.textContent = ''; fR.textContent = ''; return;
  }
  if (state.usbConnected) {
    body.innerHTML = `<div style="margin:auto;text-align:center;font-size:11px;line-height:1.45;"><div style="font-weight:800;font-size:13px;margin-bottom:6px;">USB connected</div><div>Drive Composer PC tool<br>or MTP file transfer active</div><div style="margin-top:8px;border:1.5px solid var(--lcd-fg);padding:3px 8px;display:inline-block;">[ACS-AP-S &harr; PC]</div></div>${toastHTML}`;
    fL.textContent = 'Disconnect'; fR.textContent = ''; return;
  }
  if (state.helpOpen) {
    body.innerHTML = `<div class="lcd-view-title"><span>? Help</span></div><div class="lcd-text-scroll">${getCurrentHelpText()}</div>${toastHTML}`;
    fL.textContent = 'Exit'; fR.textContent = ''; return;
  }
  if (state.progressTask) {
    body.innerHTML = `<div class="lcd-view-title"><span>${state.progressTask.title}</span></div><div style="margin:auto 10px;text-align:center;font-size:11px;"><div style="margin-bottom:8px;">${state.progressTask.msg}</div><div class="lcd-bar-outer"><div class="lcd-bar-fill" style="width:${state.progressTask.pct}%"></div></div><div style="font-weight:700;">${state.progressTask.pct}%</div></div>`;
    fL.textContent = 'Cancel'; fR.textContent = ''; return;
  }

  const v = state.view;

  if (v.type === 'id_run_view' && state.idRun) {
    body.innerHTML = `
      <div class="lcd-view-title"><span>ID run in progress</span><span>${state.idRun.pct}%</span></div>
      <div style="font-size:10px;margin:2px 0;">${state.idRun.phase}</div>
      <div class="lcd-bar-outer"><div class="lcd-bar-fill" style="width:${state.idRun.pct}%"></div></div>
      <div class="lcd-text-scroll" style="margin-top:4px;">Speed   : ${state.actualSpeed.toFixed(1)} rpm
Freq    : ${state.actualFreq.toFixed(2)} Hz
Current : ${getParam('01.07').val.toFixed(1)} A
DC Bus  : ${getParam('01.11').val.toFixed(1)} V</div>`;
    fL.textContent = 'Cancel'; fR.textContent = ''; return;
  }

  if (v.type === 'home') {
    fL.textContent = 'Options'; fR.textContent = 'Menu';
    if (state.homePage === 0) {
      let html = `<div class="home-slots"><div class="home-page-arrows"><span>&#9664;</span><span>&#9654;</span></div>`;
      state.homeSlots.forEach(code => {
        const p = getParam(code);
        html += `<div class="home-slot"><div class="slot-meta"><span class="slot-name">${p.name}</span><span class="slot-unit">${p.unit}</span></div><div class="slot-val">${Number(p.val).toFixed(p.dec)}</div></div>`;
      });
      body.innerHTML = html + `</div>${toastHTML}`;
    } else if (state.homePage === 1) {
      const trq = getParam('01.10'), pwr = getParam('01.14');
      body.innerHTML = `<div class="home-slots"><div class="home-page-arrows"><span>&#9664;</span><span>&#9654;</span></div>
        <div class="home-slot" style="flex-direction:column;align-items:stretch;justify-content:center;">
          <div style="display:flex;justify-content:space-between;font-size:10.5px;font-weight:700;"><span>Motor torque</span><span>${trq.val.toFixed(1)} %</span></div>
          <div class="lcd-bar-outer"><div class="lcd-bar-fill" style="width:${Math.min(100, Math.abs(trq.val)/150*100)}%"></div></div></div>
        <div class="home-slot" style="flex-direction:column;align-items:stretch;justify-content:center;">
          <div style="display:flex;justify-content:space-between;font-size:10.5px;font-weight:700;"><span>Output power</span><span>${pwr.val.toFixed(2)} kW</span></div>
          <div class="lcd-bar-outer"><div class="lcd-bar-fill" style="width:${Math.min(100, Math.abs(pwr.val)/(getParam('99.10').val||355)*100)}%"></div></div></div></div>${toastHTML}`;
    } else if (state.homePage === 2) {
      body.innerHTML = `<div class="home-slots"><div class="home-page-arrows"><span>&#9664;</span><span>&#9654;</span></div>
        <div class="home-slot" style="flex-direction:column;align-items:stretch;justify-content:space-between;padding:5px 7px;">
          <div style="display:flex;justify-content:space-between;font-size:10.5px;font-weight:700;"><span>Output frequency</span><span>${state.actualFreq.toFixed(2)} Hz</span></div>
          <canvas class="lcd-canvas" id="cvFreq" width="260" height="90"></canvas>
          <div style="display:flex;justify-content:space-between;font-size:9px;"><span>0 Hz</span><span>Live trend</span><span>50 Hz</span></div></div></div>${toastHTML}`;
      drawGraphCanvas('cvFreq', state.freqHistory, 0, 50);
    } else {
      const c = getParam('01.07').val, maxI = getParam('99.06').val * 1.15;
      body.innerHTML = `<div class="home-slots"><div class="home-page-arrows"><span>&#9664;</span><span>&#9654;</span></div>
        <div class="home-slot" style="flex-direction:column;align-items:stretch;justify-content:space-between;padding:5px 7px;">
          <div style="display:flex;justify-content:space-between;font-size:10.5px;font-weight:700;"><span>Motor current</span><span>${c.toFixed(1)} A</span></div>
          <canvas class="lcd-canvas" id="cvCurr" width="260" height="90"></canvas>
          <div style="display:flex;justify-content:space-between;font-size:9px;"><span>0 A</span><span>Live trend</span><span>${maxI.toFixed(0)} A</span></div></div></div>${toastHTML}`;
      drawGraphCanvas('cvCurr', state.currHistory, 0, maxI);
    }
    return;
  }

  if (v.type === 'options') {
    const items = [
      { label: 'Reference', val: perms.refEdit ? '' : 'Locked', arrow: perms.refEdit },
      { label: 'Direction change', val: state.direction > 0 ? 'Fwd' : 'Rev' },
      { label: 'Edit Home view', arrow: true },
      { label: 'Active faults', val: String(state.activeFaults.length) },
      { label: 'Active warnings', val: String(state.activeWarnings.length) }
    ];
    body.innerHTML = `<div class="lcd-view-title"><span>Options</span></div>` + renderListHTML(items, v.idx) + toastHTML;
    fL.textContent = 'Exit'; fR.textContent = 'Select'; return;
  }

  if (v.type === 'menu') {
    body.innerHTML = `<div class="lcd-view-title"><span>Main menu</span></div>` + renderListHTML(ACS580_DB.rootMenu.map(m => ({ label: m.label, icon: m.icon, arrow: true })), v.idx) + toastHTML;
    fL.textContent = 'Exit'; fR.textContent = 'Select'; return;
  }

  if (v.type === 'list') {
    const items = typeof v.getItems === 'function' ? v.getItems() : v.items;
    body.innerHTML = `<div class="lcd-view-title"><span>${v.title}</span></div>` + renderListHTML(items, v.idx) + toastHTML;
    fL.textContent = v.leftLabel || 'Back'; fR.textContent = items.length ? (v.rightLabel || 'Select') : ''; return;
  }

  if (v.type === 'favorites_list') {
    const favParams = state.favorites.map(c => getParam(c)).filter(Boolean);
    const items = [{ label: 'Edit favorites list', icon: '✎', arrow: true }, ...favParams.map(p => ({ label: `${p.code} ${p.name}`, val: formatParamVal(p) }))];
    body.innerHTML = `<div class="lcd-view-title"><span>Favorites</span></div>` + renderListHTML(items, v.idx) + toastHTML;
    fL.textContent = 'Back'; fR.textContent = v.idx === 0 ? 'Select' : (favParams[v.idx - 1].type.startsWith('readonly') ? 'View' : 'Edit'); return;
  }
  if (v.type === 'favorites_edit') {
    const all = Object.values(PARAM_MAP);
    body.innerHTML = `<div class="lcd-view-title"><span>Edit favorites (${all.length})</span></div>` + renderListHTML(all.map(p => ({ icon: state.favorites.includes(p.code) ? '☑' : '☐', label: `${p.code} ${p.name}` })), v.idx) + toastHTML;
    fL.textContent = 'Done'; fR.textContent = state.favorites.includes(all[v.idx].code) ? 'Unselect' : 'Select'; return;
  }

  if (v.type === 'param_list') {
    const list = v.getParams();
    body.innerHTML = `<div class="lcd-view-title"><span>${v.title}</span><span>${list.length}</span></div>` + renderListHTML(list.map(p => ({ label: `${p.code} ${p.name}`, val: formatParamVal(p) })), v.idx) + toastHTML;
    fL.textContent = 'Back'; fR.textContent = list.length === 0 ? '' : (list[v.idx].type.startsWith('readonly') ? 'View' : 'Edit'); return;
  }

  if (v.type === 'param_view') {
    const p = getParam(v.code);
    if (p.type === 'readonly_bin' && p.bits && p.bits.length) {
      body.innerHTML = `<div class="lcd-view-title"><span>${p.code} ${p.name}</span><span>${formatParamVal(p)}</span></div>` + renderListHTML(p.bits.map(b => ({ label: `b${String(b.b).padStart(2,'0')} ${b.t}`, val: String((Number(p.val) >>> b.b) & 1) })), v.idx || 0) + toastHTML;
      fL.textContent = 'Back'; fR.textContent = ''; return;
    }
    const pct = (p.max > p.min) ? Math.max(0, Math.min(100, ((p.val - p.min) / (p.max - p.min)) * 100)) : 0;
    body.innerHTML = `<div class="lcd-view-title"><span>${p.code} ${p.name}</span></div><div class="editor-box"><div class="editor-num-display">${formatParamVal(p)}</div><div><div class="lcd-bar-outer"><div class="lcd-bar-fill" style="width:${pct}%"></div></div><div class="editor-range"><span>${p.min}</span><span>${p.max}</span></div></div></div>${toastHTML}`;
    fL.textContent = 'Back'; fR.textContent = p.type === 'readonly' ? 'Add to view' : ''; return;
  }

  if (v.type === 'edit_bitfield') {
    const p = getParam(v.code);
    body.innerHTML = `<div class="lcd-view-title"><span>${p.code} ${p.name}</span></div>` + renderListHTML(p.bits.map(b => ({ label: `${String(b.b).padStart(2,'0')} [${(v.tempVal >>> b.b) & 1}] ${b.t}`, val: ((v.tempVal >>> b.b) & 1) ? '=1' : '=0' })), v.idx) + toastHTML;
    fL.textContent = 'Cancel'; fR.textContent = 'Save'; return;
  }

  if (v.type === 'lock_prompt') {
    body.innerHTML = `<div class="lcd-view-title"><span>Parameter lock active</span></div><div style="margin:auto 8px;text-align:center;font-size:10.8px;line-height:1.4;"><div style="font-size:20px;margin-bottom:4px;">&#128274;</div><div style="font-weight:700;margin-bottom:4px;">Editing is locked</div><div>Enter 00000358 in 96.02<br>Pass code to unlock.</div></div>${toastHTML}`;
    fL.textContent = 'Back'; fR.textContent = 'Unlock'; return;
  }

  if (v.type === 'edit_passcode') {
    let digitHTML = '';
    for (let i = 0; i < 8; i++) digitHTML += `<span class="${i === v.cursor ? 'digit-char cursor' : 'digit-char'}">${v.digits[i]}</span>`;
    body.innerHTML = `<div class="lcd-view-title"><span>96.02 Pass code</span><span>${state.settingsLocked ? 'LOCKED' : 'OPEN'}</span></div><div class="editor-box"><div class="editor-pass-display">${digitHTML}</div><div class="editor-hint">358 = ${state.settingsLocked ? 'Unlock' : 'Lock again'} &nbsp;|&nbsp; [&larr;&rarr;] digit [&uarr;&darr;] 0-9</div><div class="editor-range"><span>00000000</span><span>99999999</span></div></div>${toastHTML}`;
    fL.textContent = 'Cancel'; fR.textContent = 'Save'; return;
  }

  if (v.type === 'edit_num') {
    const p = v.isLocalRef
      ? { code: 'Ref', name: state.controlLoc === 'Remote' ? 'Panel Ref Remote' : 'Local reference', unit: isTorqueMode() ? '%' : (isVectorMode() ? 'rpm' : 'Hz'), min: v.min, max: v.max }
      : getParam(v.code);
    let digitHTML = '';
    for (let i = 0; i < v.chars.length; i++) digitHTML += `<span class="${i === v.cursor ? 'digit-char cursor' : 'digit-char'}">${v.chars[i]}</span>`;
    body.innerHTML = `<div class="lcd-view-title"><span>${p.code} ${p.name}</span></div><div class="editor-box"><div class="editor-num-display">${digitHTML}<span class="editor-unit">${p.unit}</span></div><div class="editor-hint">[&larr;&rarr;] digit &nbsp; [&uarr;&darr;] +/- &nbsp; [D] default</div><div class="editor-range"><span>${p.min}</span><span>${p.max}</span></div></div>${toastHTML}`;
    fL.textContent = 'Cancel'; fR.textContent = 'Save'; return;
  }

  if (v.type === 'edit_enum') {
    const p = getParam(v.code);
    body.innerHTML = `<div class="lcd-view-title"><span>${p.code} ${p.name}</span></div>` + renderListHTML(p.options.map(o => ({ icon: o.v === p.val ? '•' : '', label: `[${o.v}] ${o.t}` })), v.idx) + toastHTML;
    fL.textContent = 'Cancel'; fR.textContent = 'Save'; return;
  }

  if (v.type === 'io') {
    body.innerHTML = `<div class="lcd-view-title"><span>I/O Status</span></div>` + renderListHTML(getIOItems(), v.idx) + toastHTML;
    fL.textContent = 'Back'; fR.textContent = 'View'; return;
  }

  if (v.type === 'energy') {
    const items = [
      { label: 'Energy saved', val: `${getParam('45.03').val.toFixed(1)} kWh` },
      { label: 'Money saved', val: `${getParam('45.06').val.toFixed(2)} EUR` },
      { label: 'CO2 reduction', val: `${getParam('45.09').val.toFixed(2)} kg` },
      { label: 'Energy optimizer', val: getEnumLabel(getParam('45.11'), getParam('45.11').val) },
      { label: 'Tariff 1', val: `${getParam('45.12').val.toFixed(2)}` },
      { label: 'Comparison power', val: `${getParam('45.19').val.toFixed(0)} kW` },
      { label: 'Reset counters', arrow: true }
    ];
    body.innerHTML = `<div class="lcd-view-title"><span>Energy efficiency</span></div>` + renderListHTML(items, v.idx) + toastHTML;
    fL.textContent = 'Back'; fR.textContent = 'Select'; return;
  }

  if (v.type === 'fault_view') {
    const idx = v.idx || 0;
    const f = state.activeFaults[idx];
    if (!f) {
      body.innerHTML = `<div class="lcd-view-title"><span>Active faults</span></div><div style="padding:26px;text-align:center;font-size:11px;">No active faults.</div>${toastHTML}`;
      fL.textContent = 'Back'; fR.textContent = '';
    } else {
      const arTxt = state.autoResetTimer > 0 ? `\n[Autoreset in ${state.autoResetTimer.toFixed(1)}s]` : '';
      body.innerHTML = `<div class="fault-banner"><span>&#9746; Fault ${f.code} (${idx+1}/${state.activeFaults.length})</span><span style="font-size:9.5px;margin-left:auto;">Aux:${f.aux}</span></div><div style="font-size:11px;font-weight:700;margin-bottom:2px;">${f.name} — ${f.time}</div><div class="lcd-text-scroll">${f.desc}${arTxt}</div>${toastHTML}`;
      fL.textContent = 'Hide'; fR.textContent = 'Reset';
    }
    return;
  }

  if (v.type === 'drive_status') {
    const rSrc = isVectorMode() ? (state.activeExt==='EXT2' ? getParam('22.18') : getParam('22.11')) : (state.activeExt==='EXT2' ? getParam('28.15') : getParam('28.11'));
    body.innerHTML = `<div class="lcd-view-title"><span>Start/stop/ref summary</span></div><div class="lcd-text-scroll">Loc  : ${state.controlLoc}${state.controlLoc==='Remote'?' ('+state.activeExt+')':''} | Panel Ref:${perms.refEdit?'ON':'OFF'}
State: ${state.activeFaults.length?'FAULTED':(state.startInhibited&&!state.running?'INHIBITED':(state.ramping?'RAMPING':(state.running?'RUNNING':'STOPPED')))}
Mode : ${isVectorMode()?'Vector ('+getEnumLabel(getParam('19.16'),activeCtrlMode())+')':'Scalar (Hz)'} | ID:${getEnumLabel(getParam('99.14'),getParam('99.14').val)}
Ref  : ${state.controlLoc==='Local'?'Control panel':getEnumLabel(rSrc,rSrc.val)}
Act  : ${state.actualSpeed.toFixed(1)} rpm (${state.actualFreq.toFixed(2)} Hz)
I2t  : ${state.overloadI2t.toFixed(1)}% | Motor:${getParam('35.01').val.toFixed(0)}°C | Chk:${(getParam('96.68').val>>>0).toString(16).slice(0,6).toUpperCase()}</div>${toastHTML}`;
    fL.textContent = 'Back'; fR.textContent = ''; return;
  }

  if (v.type === 'limit_status') {
    const limText = state.activeLimits.length
      ? 'Active limits:\n- ' + state.activeLimits.join('\n- ')
      : `No limits active.\n\nMin Spd: ${getParam('30.11').val} rpm | Max: ${getParam('30.12').val}\nMin Frq: ${getParam('30.13').val} Hz | Max: ${getParam('30.14').val}\nDirLock: ${getEnumLabel(getParam('20.21'),getParam('20.21').val)}\n30.01: ${formatParamVal(getParam('30.01'))} | 30.02: ${formatParamVal(getParam('30.02'))}`;
    body.innerHTML = `<div class="lcd-view-title"><span>Limit status</span></div><div class="lcd-text-scroll">${limText}</div>${toastHTML}`;
    fL.textContent = 'Back'; fR.textContent = ''; return;
  }

  if (v.type === 'info_text') {
    body.innerHTML = `<div class="lcd-view-title"><span>${v.title}</span></div><div class="lcd-text-scroll">${v.text}</div>${toastHTML}`;
    fL.textContent = 'Back'; fR.textContent = v.rightLabel || ''; return;
  }

  if (v.type === 'qr_code') {
    const N = 19; let cells = '';
    const seedStr = `${state.driveName}|${ACS580_DB.driveInfo.fwVersion}|${state.activeFaults[0]?.code||'OK'}|${ACS580_DB.driveInfo.author}`;
    for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
      const fTL = (r<6&&c<6), fTR = (r<6&&c>=N-6), fBL = (r>=N-6&&c<6);
      let on = false;
      if (fTL||fTR||fBL) { const lr=fBL?r-(N-6):r, lc=fTR?c-(N-6):c; on=!(lr===5||lc===5)&&(lr===0||lr===4||lc===0||lc===4||(lr===2&&lc===2)); }
      else on = ((seedStr.charCodeAt((r*N+c)%seedStr.length)+r*7+c*13)%3)===0;
      cells += `<div class="qr-cell ${on?'on':''}"></div>`;
    }
    body.innerHTML = `<div class="lcd-view-title"><span>QR code (Drivetune)</span><span>1/1</span></div><div class="qr-grid">${cells}</div><div style="text-align:center;font-size:9px;">${state.driveName} | ${ACS580_DB.driveInfo.author}</div>`;
    fL.textContent = 'Exit'; fR.textContent = ''; return;
  }

  if (v.type === 'edit_home') {
    let html = `<div class="home-slots">`;
    state.homeSlots.forEach((code, i) => {
      const p = getParam(code);
      html += `<div class="home-slot ${i===v.idx?'edit-active':''}"><div class="slot-meta"><span class="slot-name">${p.code} ${p.name}</span><span class="slot-unit">${p.unit}</span></div><div class="slot-val">${Number(p.val).toFixed(p.dec)}</div></div>`;
    });
    body.innerHTML = html + `</div>${toastHTML}`; fL.textContent = 'Done'; fR.textContent = 'Change'; return;
  }

  if (v.type === 'assistant') {
    const step = v.steps[v.stepIdx];
    const pct = Math.round(((v.stepIdx + 1) / v.steps.length) * 100);
    body.innerHTML = `<div class="lcd-view-title"><span>${v.title}</span><span>${v.stepIdx+1}/${v.steps.length}</span></div><div class="lcd-bar-outer" style="height:6px;margin:2px 0 5px;"><div class="lcd-bar-fill" style="width:${pct}%"></div></div><div style="font-size:11px;font-weight:700;margin-bottom:3px;">${step.heading}</div><div class="lcd-text-scroll">${step.body()}</div>${toastHTML}`;
    fL.textContent = v.stepIdx === 0 ? 'Exit' : 'Back';
    fR.textContent = v.stepIdx === v.steps.length - 1 ? 'Done' : (step.paramCode ? 'Edit' : (step.actionLabel || 'Next'));
  }
}

