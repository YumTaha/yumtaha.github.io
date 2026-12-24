// Upgrades every [data-saw-viewer] still image to an interactive 3D view of the
// tooth inspection fixture. The blade indexes one tooth at a time; each capture
// shows a sample image from the public tooth dataset in a small camera window.
// three.js loads only when a viewer nears the screen. If WebGL or the download
// fails, the still image stays in place.

const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

const VIEWS = {
  fixture: { label: 'Fixture', target: [-0.03, 0.075, 0.03], orbit: [0.9, 1.0, 0.62] },
  camera: { label: 'Camera', target: [0.086, 0.12, 0], orbit: [0.24, 1.12, 0.28], phone: 1.7, phoneTarget: [0.07, 0.15, 0] },
  drive: { label: 'Drive', target: [-0.1, 0.06, 0.02], orbit: [0.5, 1.28, -0.5], phone: 1.2 },
};

// Sample images from the public "Tooth Detection" dataset; box = [x0, y0, x1, y1] as fractions.
const SAMPLES = {
  new: [
    { src: 'tooth-new-1.webp', box: [0.3, 0.16, 0.615, 0.687] },
    { src: 'tooth-new-2.webp', box: [0.335, 0.26, 0.63, 0.727] },
  ],
  worn: [
    { src: 'tooth-worn-1.webp', box: [0.28, 0.22, 0.59, 0.687] },
    { src: 'tooth-worn-2.webp', box: [0.305, 0.187, 0.595, 0.653] },
  ],
  chipped: [
    { src: 'tooth-chipped-1.webp', box: [0.175, 0.233, 0.49, 0.687] },
    { src: 'tooth-chipped-2.webp', box: [0.245, 0.193, 0.605, 0.707] },
  ],
};
const COLORS = { new: '#5fd99a', worn: '#ffb547', chipped: '#ff6b6b' };
const WORN = new Set([4, 5, 17, 23, 40, 41, 58, 66]);
const CHIPPED = new Set([9, 31, 52]);
const classOf = (tooth) => (CHIPPED.has(tooth) ? 'chipped' : WORN.has(tooth) ? 'worn' : 'new');

// One tooth per cycle, shown at about half the real rate of ~70 teeth a minute.
const CYCLE = 1800;
const INDEX_END = 650;
const FLASH_AT = 820;

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

function button(className, text, label) {
  const node = element('button', className, text);
  node.type = 'button';
  if (label) node.setAttribute('aria-label', label);
  return node;
}

// Retries a failed download. The query matters: some browsers remember a failed
// import and would fail again without asking the network.
async function download(path) {
  for (let attempt = 0; ; attempt += 1) {
    try {
      return await import(attempt ? `${path}?retry=${attempt}` : path);
    } catch (error) {
      if (attempt === 3) throw error;
      await new Promise((resolve) => { setTimeout(resolve, 1000 * 2 ** attempt); });
    }
  }
}

async function startViewer(stage) {
  const [T, { buildSawModel, TEETH, PITCH }] = await Promise.all([
    download('./vendor/three.bundle.min.js'),
    download('./saw-model.js'),
  ]);
  const base = new URL('./teeth/', import.meta.url);
  Object.values(SAMPLES).flat().forEach((sample) => { new Image().src = new URL(sample.src, base).href; });

  const renderer = new T.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFShadowMap;

  const scene = new T.Scene();
  const lightRoom = () => {
    scene.environment = new T.PMREMGenerator(renderer).fromScene(new T.RoomEnvironment(), 0.04).texture;
  };
  lightRoom();
  scene.environmentIntensity = 0.75;
  const key = new T.DirectionalLight('#fff1da', 2.4);
  key.position.set(0.5, 1.1, 0.7);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  Object.assign(key.shadow.camera, { left: -0.35, right: 0.35, top: 0.35, bottom: -0.35, near: 0.3, far: 2.5 });
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.001;
  scene.add(key);
  const rim = new T.DirectionalLight('#8fd8ff', 1.1);
  rim.position.set(-0.8, 0.5, -0.7);
  scene.add(rim);
  const flash = new T.DirectionalLight('#fff4dc', 0);
  flash.position.set(0.4, 0.12, 0);
  scene.add(flash);

  const grid = new T.GridHelper(2, 40, '#3a4541', '#222a27');
  grid.position.y = -0.0012;
  scene.add(grid);
  const floor = new T.Mesh(new T.PlaneGeometry(2, 2), new T.ShadowMaterial({ opacity: 0.45 }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -0.001;
  floor.receiveShadow = true;
  scene.add(floor);

  const model = buildSawModel(T);
  scene.add(model.root);

  const camera = new T.PerspectiveCamera(32, 1, 0.02, 6);
  const canvas = renderer.domElement;
  canvas.className = 'viewer-canvas';
  canvas.tabIndex = 0;
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', 'Interactive 3D model of a saw blade inspection fixture: a stepper motor turns the blade one tooth at a time and a camera photographs each tooth. Arrow keys rotate, plus and minus zoom.');

  const controls = new T.OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.enablePan = false;
  controls.enableZoom = false; // Plain scrolling must keep moving the page.
  controls.minDistance = 0.15;
  controls.maxDistance = 2.5;
  controls.maxPolarAngle = Math.PI / 2 - 0.03;
  controls.autoRotateSpeed = 0.6;
  canvas.style.touchAction = 'pan-y';

  /* ---------- controls ---------- */
  const toolbar = element('div', 'viewer-toolbar');
  toolbar.setAttribute('role', 'group');
  toolbar.setAttribute('aria-label', '3D model views');
  const viewButtons = Object.entries(VIEWS).map(([name, view]) => {
    const node = button('viewer-chip', view.label);
    node.addEventListener('click', () => show(name));
    toolbar.append(node);
    return [name, node];
  });
  const runButton = button('viewer-chip viewer-run', 'Pause inspection');
  toolbar.append(runButton);

  const tools = element('div', 'viewer-tools');
  const zoomIn = button('', '+', 'Zoom in');
  const zoomOut = button('', '−', 'Zoom out');
  const spinToggle = button('viewer-spin', 'Rotate', 'Auto-rotate');
  tools.append(zoomIn, zoomOut, spinToggle);

  const status = element('p', 'viewer-status');

  // Small camera window: the latest capture with its detection box and label.
  const capture = element('div', 'saw-capture');
  capture.setAttribute('aria-hidden', 'true');
  const captureBar = element('div', 'saw-capture-bar');
  const captureCount = element('span', '', 'Camera');
  const upload = element('span', 'saw-upload', '');
  captureBar.append(captureCount, upload);
  const frame = element('div', 'saw-capture-frame');
  const photo = element('img');
  photo.alt = '';
  const detection = element('div', 'saw-box');
  const detectionLabel = element('span', 'saw-box-label');
  detection.append(detectionLabel);
  const shutter = element('div', 'saw-shutter');
  frame.append(photo, detection, shutter);
  const captureFoot = element('div', 'saw-capture-foot');
  const tally = element('span', 'saw-tally', '');
  captureFoot.append(tally);
  capture.append(captureBar, frame, captureFoot);

  const labels = model.labels.map(({ text, point, view }) => {
    const node = element('div', 'viewer-label');
    node.append(element('span', '', text));
    node.setAttribute('aria-hidden', 'true');
    return { node, point, view };
  });

  /* ---------- state ---------- */
  let active = 'fixture';
  let flight = null;
  let dirty = true;
  let visible = false;
  let lost = false; // The browser took the WebGL context away.
  let raf = 0;
  let last = 0;
  let fit = 1;
  let running = true;
  let clock = 0; // Inspection time in ms, advanced only while running and visible.
  let shown = -1; // Last tooth whose capture is on screen.
  const counts = { new: 0, worn: 0, chipped: 0 };

  const offset = new T.Vector3();
  const spherical = new T.Spherical();
  const readOrbit = () => {
    spherical.setFromVector3(offset.copy(camera.position).sub(controls.target));
    return { radius: spherical.radius, phi: spherical.phi, theta: spherical.theta };
  };
  const placeCamera = (target, orbit) => {
    controls.target.copy(target);
    spherical.set(orbit.radius, orbit.phi, orbit.theta);
    camera.position.setFromSpherical(spherical).add(target);
    camera.lookAt(target);
  };
  const fly = (target, orbit, duration = 1100) => {
    const from = { target: controls.target.clone(), orbit: readOrbit() };
    let turn = (orbit.theta - from.orbit.theta) % (Math.PI * 2);
    if (turn > Math.PI) turn -= Math.PI * 2;
    if (turn < -Math.PI) turn += Math.PI * 2;
    const to = { target, orbit: { ...orbit, theta: from.orbit.theta + turn } };
    if (reducedMotion.matches) {
      placeCamera(to.target, to.orbit);
      flight = null;
    } else {
      flight = { from, to, start: performance.now(), duration };
    }
    wake();
  };
  const setAutoRotate = (on) => {
    controls.autoRotate = on;
    spinToggle.setAttribute('aria-pressed', String(on));
    wake();
  };

  function show(name, duration) {
    const view = VIEWS[name];
    active = name;
    stage.dataset.view = name;
    viewButtons.forEach(([key, node]) => node.setAttribute('aria-pressed', String(key === name)));
    labels.forEach(({ node, view: labelView }) => node.classList.toggle('is-on', labelView === name));
    if (duration === undefined) setAutoRotate(false);
    const [radius, phi, theta] = view.orbit;
    // Phones: back off so the camera window does not cover the subject.
    const small = stage.clientWidth < 500;
    const phone = small ? view.phone || 1 : 1;
    fly(new T.Vector3(...(small && view.phoneTarget ? view.phoneTarget : view.target)), { radius: radius * fit * phone, phi, theta }, duration);
  }

  function nudge(turn, tilt, scale) {
    const orbit = flight ? flight.to.orbit : readOrbit();
    const target = flight ? flight.to.target : controls.target.clone();
    setAutoRotate(false);
    fly(target, {
      radius: Math.min(controls.maxDistance, Math.max(controls.minDistance, orbit.radius * scale)),
      phi: Math.min(controls.maxPolarAngle, Math.max(0.15, orbit.phi + tilt)),
      theta: orbit.theta + turn,
    }, 280);
  }

  zoomIn.addEventListener('click', () => nudge(0, 0, 0.78));
  zoomOut.addEventListener('click', () => nudge(0, 0, 1.28));
  spinToggle.addEventListener('click', () => setAutoRotate(!controls.autoRotate));
  canvas.addEventListener('keydown', (event) => {
    const moves = {
      ArrowLeft: [-0.26, 0, 1], ArrowRight: [0.26, 0, 1], ArrowUp: [0, -0.16, 1], ArrowDown: [0, 0.16, 1],
      '+': [0, 0, 0.82], '=': [0, 0, 0.82], '-': [0, 0, 1.22],
    };
    const move = moves[event.key];
    if (!move || event.ctrlKey || event.metaKey || event.altKey) return;
    event.preventDefault();
    nudge(...move);
  });
  canvas.addEventListener('wheel', (event) => {
    if (!event.ctrlKey) return; // Ctrl + wheel is also what a trackpad pinch sends.
    event.preventDefault();
    nudge(0, 0, Math.exp(Math.max(-60, Math.min(60, event.deltaY)) * 0.006));
  }, { passive: false });
  controls.addEventListener('start', () => {
    flight = null;
    setAutoRotate(false);
  });
  controls.addEventListener('change', () => { dirty = true; });

  runButton.setAttribute('aria-pressed', 'true');
  runButton.addEventListener('click', () => {
    running = !running;
    runButton.textContent = running ? 'Pause inspection' : 'Run inspection';
    runButton.setAttribute('aria-pressed', String(running));
    wake();
  });

  /* ---------- inspection cycle ---------- */
  const ease = (t) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);
  const two = (n) => String(n).padStart(2, '0');

  function resetRun() {
    model.dots.forEach((dot) => { dot.visible = false; });
    counts.new = 0; counts.worn = 0; counts.chipped = 0;
  }

  function showCapture(tooth) {
    const kind = classOf(tooth);
    const sample = SAMPLES[kind][tooth % 2];
    photo.src = new URL(sample.src, base).href;
    const [x0, y0, x1, y1] = sample.box;
    Object.assign(detection.style, {
      left: `${x0 * 100}%`, top: `${y0 * 100}%`, width: `${(x1 - x0) * 100}%`, height: `${(y1 - y0) * 100}%`, borderColor: COLORS[kind],
    });
    detectionLabel.textContent = kind;
    detectionLabel.style.background = COLORS[kind];
    captureCount.textContent = `Tooth ${two(tooth + 1)} / ${TEETH}`;
    counts[kind] += 1;
    tally.textContent = `${counts.new} new · ${counts.worn} worn · ${counts.chipped} chipped`;
    const dot = model.dots[tooth];
    dot.material.color.set(COLORS[kind]);
    dot.visible = true;
    capture.classList.add('has-photo');
    shutter.classList.remove('is-firing');
    void shutter.offsetWidth; // Restart the shutter animation.
    shutter.classList.add('is-firing');
  }

  function stepInspection(delta) {
    if (running) clock += delta * 1000;
    const cycle = Math.floor(clock / CYCLE);
    const tooth = cycle % TEETH;
    const time = clock - cycle * CYCLE;
    if (tooth === 0 && cycle > 0 && shown === TEETH - 1) resetRun();

    // Index: ease from the previous tooth to this one.
    const move = reducedMotion.matches ? 1 : ease(Math.min(1, time / INDEX_END));
    const angle = -(cycle - 1 + move) * PITCH;
    model.spindle.rotation.z = angle;
    model.motorShaft.rotation.z = angle;

    // Capture: ring light flash and view cone, then the photo appears.
    const since = time - FLASH_AT;
    const glow = since >= 0 && since < 380 ? Math.sin((since / 380) * Math.PI) : 0;
    model.diffuser.material.emissiveIntensity = 0.15 + glow * 2.6;
    model.shot.material.opacity = glow * 0.45;
    flash.intensity = glow * 2.2;

    if (since >= 60 && shown !== tooth) {
      shown = tooth;
      showCapture(tooth);
    }
    if (time < INDEX_END) status.textContent = `Indexing to tooth ${two(tooth + 1)}`;
    else if (since < 60) status.textContent = 'Aligned · triggering camera';
    else status.textContent = `Tooth ${two(tooth + 1)} captured · uploading`;
    upload.textContent = since > 520 ? 'Uploaded ✓' : 'Uploading…';
    upload.classList.toggle('is-done', since > 520);
    return running;
  }

  /* ---------- drawing ---------- */
  const projected = new T.Vector3();

  function draw(now) {
    raf = 0;
    if (!visible || lost) return;
    const delta = Math.min(0.05, (now - last) / 1000 || 0.016);
    last = now;
    let busy = controls.autoRotate;

    if (flight) {
      const t = Math.min(1, Math.max(0, (now - flight.start) / flight.duration));
      const k = ease(t);
      const mix = (a, b) => a + (b - a) * k;
      const { from, to } = flight;
      placeCamera(from.target.clone().lerp(to.target, k), {
        radius: mix(from.orbit.radius, to.orbit.radius),
        phi: mix(from.orbit.phi, to.orbit.phi),
        theta: mix(from.orbit.theta, to.orbit.theta),
      });
      if (t === 1) flight = null;
      busy = true;
      dirty = true;
    } else if (controls.update(delta)) {
      busy = true;
      dirty = true;
    }

    if (stepInspection(delta)) {
      busy = true;
      dirty = true;
    }

    if (dirty) {
      renderer.render(scene, camera);
      labels.forEach(({ node, point, view }) => {
        if (view !== active) return;
        projected.copy(point).project(camera);
        const x = ((projected.x + 1) / 2) * stage.clientWidth;
        node.style.transform = `translate(${x}px, ${((1 - projected.y) / 2) * stage.clientHeight}px)`;
        const half = node.firstChild.offsetWidth / 2 + 6;
        const shift = x < 0 || x > stage.clientWidth ? 0 : Math.max(half - x, 0) - Math.max(x + half - stage.clientWidth, 0);
        node.firstChild.style.marginLeft = `${shift}px`;
      });
      dirty = false;
    }
    if (busy) wake();
  }
  function wake() {
    if (!raf && visible && !lost) raf = requestAnimationFrame(draw);
  }
  controls.addEventListener('start', wake);
  canvas.addEventListener('pointermove', wake);

  const resize = () => {
    const { clientWidth: width, clientHeight: height } = stage;
    if (!width || !height) return;
    const before = fit;
    camera.aspect = width / height;
    fit = Math.max(1, 1.28 / camera.aspect);
    if (width < 500) fit *= 0.88;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height, false);
    if (before !== fit && !flight) {
      const orbit = readOrbit();
      if (orbit.radius > 0) placeCamera(controls.target.clone(), { ...orbit, radius: (orbit.radius * fit) / before });
    }
    dirty = true;
    wake();
  };

  stage.append(canvas, ...labels.map(({ node }) => node), capture, tools, status);
  stage.after(toolbar);
  resize();
  const [radius, phi, theta] = VIEWS.fixture.orbit;
  placeCamera(new T.Vector3(...VIEWS.fixture.target), { radius: radius * fit * 1.4, phi: phi - 0.25, theta: theta + 0.8 });
  new ResizeObserver(resize).observe(stage);
  new IntersectionObserver((entries) => {
    // A busy page can deliver "left" and "came back" together; only the last one is current.
    visible = entries[entries.length - 1].isIntersecting;
    last = performance.now();
    dirty = true;
    wake();
  }).observe(stage);

  canvas.addEventListener('webglcontextlost', () => {
    lost = true;
    stage.classList.remove('is-live');
    toolbar.hidden = true;
  });
  // three.js rebuilds its own state first; the baked room lighting existed only on the GPU.
  canvas.addEventListener('webglcontextrestored', () => {
    lost = false;
    lightRoom();
    stage.classList.add('is-live');
    toolbar.hidden = false;
    last = performance.now();
    dirty = true;
    wake();
  });

  show('fixture', 2000);
  stage.classList.add('is-live');
}

const observer = new IntersectionObserver((entries) => {
  entries.filter((entry) => entry.isIntersecting).forEach(({ target }) => {
    observer.unobserve(target);
    startViewer(target).catch((error) => console.warn('3D view unavailable; keeping the still image.', error));
  });
}, { rootMargin: '300px' });

document.querySelectorAll('[data-saw-viewer]').forEach((stage) => {
  if (!navigator.connection?.saveData) {
    observer.observe(stage);
    return;
  }
  const load = button('viewer-load', 'Load 3D model');
  load.addEventListener('click', () => {
    load.remove();
    observer.observe(stage);
  });
  stage.append(load);
});
