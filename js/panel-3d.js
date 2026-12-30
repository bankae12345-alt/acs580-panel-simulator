/* ============================================================================
 * MODUL VISUAL 3D PANEL ACS-AP-S (Three.js GLB + CSS3DRenderer + Exploded View)
 * ============================================================================ */
const PX_PER_MM = 348 / 73.54; // 1 unit Three.js = 1 CSS pixel (teks tajam 1:1)

const panel3D = {
  mode: 'front',          // 'front' | 'tilt' | 'back' | 'custom'
  renderMode: 'threejs',  // 'threejs' | 'css2d'
  exploded: false,
  explodeTarget: 0,
  explodeProgress: 0,
  rotX: 0,
  rotY: 0,
  batteryLidOpen: false,
  batteryInstalled: true,
  _initialized: false,
  three: {
    ready: false,
    scene: null,
    cssScene: null,
    camera: null,
    renderer: null,
    cssRenderer: null,
    controls: null,
    modelGroup: null,
    parts: [],
    cssObjUpper: null,
    cssObjLower: null,
    cssObjLocRem: null,
    cssObjUsb: null,
    upperWrapper: null,
    lowerWrapper: null,
    locRemWrapper: null,
    usbWrapper: null,
    ledMesh: null,
    zBezel: 53.35,
    zKeypad: 60.45,
    animTargetPos: null,
    animTargetLook: null,
    rafId: null
  }
};

const PANEL_3D_PRESETS = {
  front: { rotX: 0, rotY: 0, camPos: [0, 0, 1140] },
  tilt: { rotX: 8, rotY: -24, camPos: [-450, 140, 1020] },
  back: { rotX: 0, rotY: 180, camPos: [0, 0, -1140] }
};

// Offset exploded per komponen (satuan mm di koordinat lokal CAD: +Y = depan, -Y = belakang, +Z = bawah)
function getExplodeOffsetMM(partName) {
  const n = (partName || '').toUpperCase();
  if (n.includes('070486')) return { x: 0, y: 38, z: 0 };       // Keypad buttons
  if (n.includes('070475')) return { x: 0, y: 26, z: -4 };      // Upper bezel
  if (n.includes('070476')) return { x: 0, y: 24, z: 4 };       // Lower casing
  if (n.includes('070654')) return { x: 0, y: 34, z: 12 };      // USB flap
  if (n.includes('LCD')) return { x: 0, y: 14, z: 0 };          // LCD module
  if (n.includes('070661_2')) return { x: 0, y: 9, z: 0 };      // Subframe keypad
  if (n.includes('070661_1')) return { x: 0, y: 3, z: 0 };      // Inner frame
  if (n.includes('070434')) return { x: 0, y: -10, z: 0 };      // Main rear housing
  if (n.includes('RJ45')) return { x: 0, y: -24, z: 0 };        // RJ45 port
  if (n.includes('C-0796136')) return { x: 0, y: -22, z: 0 };   // Battery holder
  if (n.includes('BATTERY')) return { x: 0, y: -35, z: 0 };     // CR2032 cell
  if (n.includes('64688138')) return { x: 0, y: -48, z: 0 };    // Battery cover
  if (n.includes('HITSERT')) return { x: 0, y: -18, z: 0 };     // Threaded inserts
  return { x: 0, y: 0, z: 0 };
}

// -------------------- MODE 2D FIXED --------------------
function applyPanel3DTransform() {
  const card = document.getElementById('panel3DCard');
  if (!card) return;
  card.style.transform = 'none';
  card.classList.remove('is-back-facing');
}

function updateViewDropdown(mode) {
  const selView = document.getElementById('sel3DView');
  if (selView && PANEL_3D_PRESETS[mode]) {
    selView.value = mode;
  }
}

function setPanel3DMode(mode) {
  const preset = PANEL_3D_PRESETS[mode] || PANEL_3D_PRESETS.front;
  panel3D.mode = mode;
  updateViewDropdown(mode);

  if (panel3D.renderMode === 'threejs' && panel3D.three.ready) {
    panel3D.three.animTargetPos = new THREE.Vector3(...preset.camPos);
    panel3D.three.animTargetLook = new THREE.Vector3(0, 0, 0);
  } else {
    panel3D.rotX = 0;
    panel3D.rotY = 0;
    applyPanel3DTransform();
  }
}

function setExplodeAmount(fraction) {
  if (panel3D.renderMode !== 'threejs' || !panel3D.three.ready) return;
  const clamped = Math.max(0, Math.min(1, fraction));
  panel3D.explodeTarget = clamped;
  panel3D.exploded = clamped > 0.01;

  const btn = document.getElementById('btnExplode3D');
  const rng = document.getElementById('rngExplode3D');
  if (btn) btn.classList.toggle('active', panel3D.exploded);
  if (rng) rng.value = Math.round(clamped * 100);

  if (panel3D.exploded && panel3D.mode === 'front') {
    setPanel3DMode('tilt');
  }
}

function toggleExplode3D() {
  setExplodeAmount(panel3D.exploded ? 0 : 1);
}

function toggleBatteryLid() {
  panel3D.batteryLidOpen = !panel3D.batteryLidOpen;
  const bay = document.getElementById('batteryBay');
  if (!bay) return;
  bay.classList.toggle('open', panel3D.batteryLidOpen);
  if (panel3D.batteryLidOpen) {
    bay.innerHTML = `<div class="cr2032-coin"><span>CR2032</span><span>+3.0V</span></div>`;
  } else {
    bay.innerHTML = `<strong style="font-size:11px;">BATTERY</strong><span style="font-size:9px;margin-top:2px;">CR2032 (3V)<br>Klik buka</span>`;
  }
}

// -------------------- THREE.JS GLB + CSS3DRENDERER ENGINE --------------------
function createABBMaterialForPart(name) {
  const n = (name || '').toUpperCase();
  if (n.includes('070475') || n.includes('070661')) {
    return new THREE.MeshStandardMaterial({ color: 0x22252a, roughness: 0.58, metalness: 0.14, envMapIntensity: 0.85 });
  }
  if (n.includes('070486')) {
    return new THREE.MeshStandardMaterial({ color: 0xf2f4f8, roughness: 0.34, metalness: 0.05, envMapIntensity: 0.7 });
  }
  if (n.includes('LCD')) {
    return new THREE.MeshStandardMaterial({ color: 0x111418, roughness: 0.18, metalness: 0.18, envMapIntensity: 1.0 });
  }
  if (n.includes('RJ45')) {
    return new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.45, metalness: 0.3, envMapIntensity: 0.8 });
  }
  if (n.includes('BATTERY') || n.includes('HITSERT')) {
    return new THREE.MeshStandardMaterial({ color: 0xd1d5db, roughness: 0.22, metalness: 0.9, envMapIntensity: 1.2 });
  }
  if (n.includes('C-0796136')) {
    return new THREE.MeshStandardMaterial({ color: 0x262a31, roughness: 0.52, metalness: 0.1, envMapIntensity: 0.75 });
  }
  return new THREE.MeshStandardMaterial({ color: 0xdce1e7, roughness: 0.44, metalness: 0.08, envMapIntensity: 0.75 });
}

function createStudioEnvMap(renderer) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0x1b2230);

  const topPanel = new THREE.Mesh(
    new THREE.PlaneGeometry(18, 18),
    new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide })
  );
  topPanel.position.set(0, 10, 6);
  topPanel.rotation.x = Math.PI / 2.6;
  envScene.add(topPanel);

  const sidePanelL = new THREE.Mesh(
    new THREE.PlaneGeometry(14, 18),
    new THREE.MeshBasicMaterial({ color: 0x93c5fd, side: THREE.DoubleSide })
  );
  sidePanelL.position.set(-12, 2, -4);
  sidePanelL.rotation.y = Math.PI / 2.4;
  envScene.add(sidePanelL);

  const sidePanelR = new THREE.Mesh(
    new THREE.PlaneGeometry(12, 16),
    new THREE.MeshBasicMaterial({ color: 0xfef3c7, side: THREE.DoubleSide })
  );
  sidePanelR.position.set(12, 4, 4);
  sidePanelR.rotation.y = -Math.PI / 2.4;
  envScene.add(sidePanelR);

  const tex = pmrem.fromScene(envScene, 0.04).texture;
  pmrem.dispose();
  return tex;
}

function setThreeStatus(text, hide) {
  const el = document.getElementById('panelThreeStatus');
  if (!el) return;
  if (text) el.textContent = text;
  el.classList.toggle('is-hidden', Boolean(hide));
}

function mountPanelOverlayToCSS3D() {
  const acsPanel = document.getElementById('acsPanel');
  if (!acsPanel) return;
  const upper = acsPanel.querySelector('.panel-upper');
  const softkeyRow = acsPanel.querySelector('.softkey-row');
  const lower = acsPanel.querySelector('.panel-lower');
  const btnLocRem = document.getElementById('btnLocRem');
  const bottomRow = lower ? lower.querySelector('.panel-bottom-row') : null;
  const t = panel3D.three;
  if (!upper || !softkeyRow || !lower || !t.cssScene) return;

  acsPanel.classList.add('is-threejs-overlay');

  if (!t.upperWrapper) {
    t.upperWrapper = document.createElement('div');
    t.upperWrapper.className = 'panel-3d-layer-upper';
  }
  if (!t.lowerWrapper) {
    t.lowerWrapper = document.createElement('div');
    t.lowerWrapper.className = 'panel-3d-layer-lower';
  }
  if (!t.locRemWrapper) {
    t.locRemWrapper = document.createElement('div');
    t.locRemWrapper.className = 'panel-3d-layer-locrem';
  }
  if (!t.usbWrapper) {
    t.usbWrapper = document.createElement('div');
    t.usbWrapper.className = 'panel-3d-layer-usb';
  }

  t.upperWrapper.appendChild(upper);
  t.lowerWrapper.appendChild(softkeyRow);
  t.lowerWrapper.appendChild(lower);
  if (btnLocRem) t.locRemWrapper.appendChild(btnLocRem);
  if (bottomRow) t.usbWrapper.appendChild(bottomRow);

  if (!t.cssObjUpper) {
    t.cssObjUpper = new THREE.CSS3DObject(t.upperWrapper);
    t.cssScene.add(t.cssObjUpper);
  }
  if (!t.cssObjLower) {
    t.cssObjLower = new THREE.CSS3DObject(t.lowerWrapper);
    t.cssScene.add(t.cssObjLower);
  }
  if (!t.cssObjLocRem) {
    t.cssObjLocRem = new THREE.CSS3DObject(t.locRemWrapper);
    t.cssScene.add(t.cssObjLocRem);
  }
  if (!t.cssObjUsb) {
    t.cssObjUsb = new THREE.CSS3DObject(t.usbWrapper);
    t.cssScene.add(t.cssObjUsb);
  }

  t.cssObjUpper.scale.set(0.92, 0.92, 1);
  t.cssObjLower.scale.set(1, 1, 1);
  t.cssObjLocRem.scale.set(1, 1, 1);
  t.cssObjUsb.scale.set(1, 1, 1);
  updateOverlayPositions();
}

function updateOverlayPositions() {
  const t = panel3D.three;
  const exp = panel3D.explodeProgress;
  if (t.cssObjUpper) {
    const expZ = 26 * PX_PER_MM * exp;
    const expY = 4 * PX_PER_MM * exp;
    t.cssObjUpper.position.set(0, 136 + expY, t.zBezel + 1.4 + expZ);
  }
  if (t.cssObjLower) {
    const expZ = 38 * PX_PER_MM * exp;
    t.cssObjLower.position.set(0, -138, t.zKeypad + 1.2 + expZ);
  }
  if (t.cssObjLocRem) {
    const expZ = 38 * PX_PER_MM * exp;
    t.cssObjLocRem.position.set(0, -214, t.zKeypad + 1.5 + expZ);
  }
  if (t.cssObjUsb) {
    const expZ = 34 * PX_PER_MM * exp;
    const expY = -12 * PX_PER_MM * exp;
    t.cssObjUsb.position.set(0, -275 + expY, t.zBezel + 1.2 + expZ);
  }
}

function restorePanelOverlayTo2D() {
  const acsPanel = document.getElementById('acsPanel');
  const faceFront = document.querySelector('.panel-face-front');
  const t = panel3D.three;
  if (!acsPanel || !faceFront) return;

  const upper = (t.upperWrapper && t.upperWrapper.querySelector('.panel-upper')) || acsPanel.querySelector('.panel-upper');
  const softkeyRow = (t.lowerWrapper && t.lowerWrapper.querySelector('.softkey-row')) || acsPanel.querySelector('.softkey-row');
  const lower = (t.lowerWrapper && t.lowerWrapper.querySelector('.panel-lower')) || acsPanel.querySelector('.panel-lower');
  const btnLocRem = document.getElementById('btnLocRem');
  const bottomRow = (t.usbWrapper && t.usbWrapper.querySelector('.panel-bottom-row')) || acsPanel.querySelector('.panel-bottom-row');

  if (upper && softkeyRow) upper.appendChild(softkeyRow);
  if (lower) {
    const ctrlRow = lower.querySelector('.ctrl-row');
    const btnStart = document.getElementById('btnStart');
    if (ctrlRow && btnLocRem && btnStart) ctrlRow.insertBefore(btnLocRem, btnStart);
    if (bottomRow) lower.appendChild(bottomRow);
  }
  if (upper) acsPanel.appendChild(upper);
  if (lower) acsPanel.appendChild(lower);

  acsPanel.classList.remove('is-threejs-overlay');
  if (acsPanel.parentElement !== faceFront) {
    faceFront.appendChild(acsPanel);
  }
}

function switchRenderMode(targetMode) {
  const stage = document.getElementById('panelThreeStage');
  const cssScene = document.getElementById('panelCssScene');
  const selMode = document.getElementById('sel3DMode');
  const selView = document.getElementById('sel3DView');
  const grpView = document.getElementById('grp3DView');
  const grpExp = document.getElementById('grp3DExplode');
  const btnExp = document.getElementById('btnExplode3D');
  const rngExp = document.getElementById('rngExplode3D');
  if (!stage || !cssScene) return;

  if (targetMode === 'threejs' && !panel3D.three.ready) {
    targetMode = 'css2d';
  }

  panel3D.renderMode = targetMode;
  const isThree = targetMode === 'threejs';

  stage.classList.toggle('is-hidden', !isThree);
  cssScene.classList.toggle('is-hidden', isThree);

  if (selMode) selMode.value = targetMode;
  if (selView) selView.disabled = !isThree;
  if (grpView) grpView.classList.toggle('is-disabled', !isThree);
  if (grpExp) grpExp.classList.toggle('is-disabled', !isThree);
  if (btnExp) btnExp.disabled = !isThree;
  if (rngExp) rngExp.disabled = !isThree;

  if (isThree) {
    mountPanelOverlayToCSS3D();
    setPanel3DMode(panel3D.mode === 'custom' ? 'front' : panel3D.mode);
  } else {
    restorePanelOverlayTo2D();
    setPanel3DMode('front');
  }
}

function sync3DStatusLed() {
  const ledMesh = panel3D.three.ledMesh;
  const domLed = document.getElementById('statusLed');
  if (!ledMesh || !domLed) return;

  const bg = getComputedStyle(domLed).backgroundColor;
  const isRed = domLed.classList.contains('red') || domLed.classList.contains('blink-red');
  const isDim = bg.includes('45, 76, 57') || bg.includes('90, 29, 32');

  if (isDim) {
    ledMesh.material.color.setHex(isRed ? 0x241415 : 0x1a1f1c);
    ledMesh.material.emissive.setHex(0x000000);
    ledMesh.material.emissiveIntensity = 0;
  } else if (isRed) {
    ledMesh.material.color.setHex(0xa80d14);
    ledMesh.material.emissive.setHex(0x80080d);
    ledMesh.material.emissiveIntensity = 0.45;
  } else {
    ledMesh.material.color.setHex(0x056b2e);
    ledMesh.material.emissive.setHex(0x045222);
    ledMesh.material.emissiveIntensity = 0.45;
  }

  const exp = panel3D.explodeProgress;
  ledMesh.position.set(-27.5, -16.0 - 4 * exp, 11.60 + 24 * exp);
}

function initThreeJSStage() {
  const stage = document.getElementById('panelThreeStage');
  if (!stage) return;

  if (typeof THREE === 'undefined' || !THREE.GLTFLoader || !THREE.OrbitControls || !THREE.CSS3DRenderer) {
    setThreeStatus('Three.js CDN tidak tersedia — beralih ke Mode 2D', false);
    switchRenderMode('css2d');
    return;
  }

  const width = stage.clientWidth || 420;
  const height = stage.clientHeight || 590;
  const t = panel3D.three;

  t.scene = new THREE.Scene();
  t.cssScene = new THREE.Scene();

  t.camera = new THREE.PerspectiveCamera(34, width / height, 10, 5000);
  t.camera.position.set(0, 0, 1140);

  t.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  t.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  t.renderer.setSize(width, height);
  t.renderer.outputEncoding = THREE.sRGBEncoding;
  t.renderer.toneMapping = THREE.ACESFilmicToneMapping;
  t.renderer.toneMappingExposure = 1.05;
  try {
    t.scene.environment = createStudioEnvMap(t.renderer);
  } catch (e) {
    console.warn('EnvMap fallback:', e);
  }
  stage.appendChild(t.renderer.domElement);

  t.cssRenderer = new THREE.CSS3DRenderer();
  t.cssRenderer.setSize(width, height);
  t.cssRenderer.domElement.className = 'panel-threejs-css3d';
  stage.appendChild(t.cssRenderer.domElement);

  const syncStageSize = () => {
    const w = stage.clientWidth || 360;
    const h = stage.clientHeight || 490;
    t.camera.aspect = w / h;
    t.camera.updateProjectionMatrix();
    t.renderer.setSize(w, h);
    t.cssRenderer.setSize(w, h);
  };
  window.addEventListener('resize', syncStageSize);

  t.scene.add(new THREE.HemisphereLight(0xf1f5f9, 0x1e293b, 0.55));

  const keyLight = new THREE.DirectionalLight(0xfff8f0, 1.35);
  keyLight.position.set(550, 950, 1000);
  t.scene.add(keyLight);

  const fillLight = new THREE.DirectionalLight(0xe2e8f0, 0.38);
  fillLight.position.set(-600, -250, 650);
  t.scene.add(fillLight);

  const rimLight = new THREE.DirectionalLight(0x60a5fa, 0.85);
  rimLight.position.set(-550, 500, -900);
  t.scene.add(rimLight);

  t.controls = new THREE.OrbitControls(t.camera, t.renderer.domElement);
  t.controls.enableDamping = true;
  t.controls.dampingFactor = 0.08;
  t.controls.enablePan = false;
  t.controls.minDistance = 620;
  t.controls.maxDistance = 1900;

  t.controls.addEventListener('start', () => {
    t.animTargetPos = null;
    t.animTargetLook = null;
    panel3D.mode = 'custom';
  });

  t.renderer.domElement.addEventListener('dblclick', () => {
    setPanel3DMode('front');
  });

  const loader = new THREE.GLTFLoader();
  loader.load(
    './assets/acs-ap-s.glb',
    gltf => {
      try {
        const root = gltf.scene;
        root.rotation.x = Math.PI / 2;
        root.updateMatrixWorld(true);

        t.parts = [];
        root.traverse(child => {
          if (child.isMesh) {
            child.material = createABBMaterialForPart(child.name);
            child.userData.basePos = child.position.clone();
            child.userData.explodeOffset = getExplodeOffsetMM(child.name);
            t.parts.push(child);
          }
        });

        const box = new THREE.Box3().setFromObject(root);
        const center = box.getCenter(new THREE.Vector3());
        const size = box.getSize(new THREE.Vector3());
        root.position.sub(center);

        t.modelGroup = new THREE.Group();
        t.modelGroup.scale.setScalar(PX_PER_MM);
        t.modelGroup.add(root);
        t.scene.add(t.modelGroup);

        t.zBezel = 11.275 * PX_PER_MM;
        t.zKeypad = (size.z / 2) * PX_PER_MM;

        const ledGeo = new THREE.BoxGeometry(3.2, 1.5, 0.3);
        const ledMat = new THREE.MeshStandardMaterial({
          color: 0x056b2e,
          emissive: 0x045222,
          emissiveIntensity: 0.45,
          roughness: 0.35,
          toneMapped: false
        });
        t.ledMesh = new THREE.Mesh(ledGeo, ledMat);
        t.ledMesh.position.set(-27.5, -16.0, 11.60);
        t.modelGroup.add(t.ledMesh);

        t.ready = true;
        setThreeStatus('', true);
        syncStageSize();
        mountPanelOverlayToCSS3D();
        switchRenderMode('threejs');
      } catch (err) {
        console.warn('Error inisialisasi scene 3D:', err);
        setThreeStatus('Gagal render 3D di perangkat ini — Mode 2D aktif', false);
        switchRenderMode('css2d');
      }
    },
    xhr => {
      if (xhr && xhr.total) {
        const pct = Math.min(100, Math.round((xhr.loaded / xhr.total) * 100));
        setThreeStatus(`Memuat model 3D ACS-AP-S... ${pct}%`, false);
      }
    },
    err => {
      console.warn('Gagal memuat assets/acs-ap-s.glb (fallback ke Mode 2D):', err);
      setThreeStatus('Model 3D gagal dimuat — Mode 2D aktif', false);
      switchRenderMode('css2d');
    }
  );

  function animate() {
    t.rafId = requestAnimationFrame(animate);
    if (t.animTargetPos && t.animTargetLook) {
      t.camera.position.lerp(t.animTargetPos, 0.14);
      t.controls.target.lerp(t.animTargetLook, 0.14);
      if (t.camera.position.distanceTo(t.animTargetPos) < 1.2) {
        t.camera.position.copy(t.animTargetPos);
        t.controls.target.copy(t.animTargetLook);
        t.animTargetPos = null;
        t.animTargetLook = null;
      }
    }

    if (Math.abs(panel3D.explodeProgress - panel3D.explodeTarget) > 0.002) {
      panel3D.explodeProgress += (panel3D.explodeTarget - panel3D.explodeProgress) * 0.14;
      t.parts.forEach(mesh => {
        const bp = mesh.userData.basePos;
        const eo = mesh.userData.explodeOffset;
        mesh.position.set(
          bp.x + eo.x * panel3D.explodeProgress,
          bp.y + eo.y * panel3D.explodeProgress,
          bp.z + eo.z * panel3D.explodeProgress
        );
      });
      updateOverlayPositions();
    }

    t.controls.update();

    const showFrontOverlay = t.camera.position.z > 10;
    if (t.cssObjUpper) t.cssObjUpper.visible = showFrontOverlay;
    if (t.cssObjLower) t.cssObjLower.visible = showFrontOverlay;
    if (t.cssObjLocRem) t.cssObjLocRem.visible = showFrontOverlay;
    if (t.cssObjUsb) t.cssObjUsb.visible = showFrontOverlay;

    sync3DStatusLed();
    t.renderer.render(t.scene, t.camera);
    t.cssRenderer.render(t.cssScene, t.camera);
  }
  animate();
}

function initPanel3DControls() {
  const selMode = document.getElementById('sel3DMode');
  const selView = document.getElementById('sel3DView');
  const bExp = document.getElementById('btnExplode3D');
  const rExp = document.getElementById('rngExplode3D');
  const bay = document.getElementById('batteryBay');

  if (selMode) {
    selMode.onchange = () => switchRenderMode(selMode.value);
  }
  if (selView) {
    selView.onchange = () => setPanel3DMode(selView.value);
  }
  if (bExp) bExp.onclick = toggleExplode3D;
  if (rExp) {
    rExp.oninput = () => setExplodeAmount(Number(rExp.value) / 100);
  }
  if (bay) bay.onclick = toggleBatteryLid;

  if (!panel3D._initialized) {
    panel3D._initialized = true;
    applyPanel3DTransform();
    initThreeJSStage();
  }
}
