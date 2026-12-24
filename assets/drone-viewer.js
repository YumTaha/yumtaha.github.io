import { scores } from './motor-score.js';
// Upgrades every [data-drone-viewer] still image to an interactive 3D view.
// three.js loads only when a viewer nears the screen. If WebGL or the download
// fails, the still image stays in place.

const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

const VIEWS = {
  enclosure: { label: 'Enclosure', target: [0, 0.25, 0], orbit: [2.75, 1.14, 0.62], mesh: 1, explode: 0, highlight: 0 },
  drone: { label: 'Drone', target: [0, 0.085, 0.03], orbit: [1.02, 1.06, 0.72], mesh: 0, explode: 0, highlight: 0 },
  sensors: { label: 'Sensors', target: [0, 0.1, 0], orbit: [1, 0.98, -0.42], mesh: 0, explode: 0, highlight: 1 },
  exploded: { label: 'Exploded', target: [0, 0.3, 0.02], orbit: [2.95, 1.2, 0.62], mesh: 0.5, explode: 1, highlight: 0 },
};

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
  const [T, { buildDroneModel }] = await Promise.all([
    download('./vendor/three.bundle.min.js'),
    download('./drone-model.js'),
  ]);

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
  key.position.set(1.1, 2.2, 1.3);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  Object.assign(key.shadow.camera, { left: -0.9, right: 0.9, top: 0.9, bottom: -0.9, near: 0.5, far: 5 });
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.002;
  scene.add(key);
  const rim = new T.DirectionalLight('#8fd8ff', 1.1);
  rim.position.set(-1.6, 1, -1.4);
  scene.add(rim);

  const grid = new T.GridHelper(4, 40, '#3a4541', '#222a27');
  grid.position.y = -0.003;
  scene.add(grid);
  const floor = new T.Mesh(new T.PlaneGeometry(4, 4), new T.ShadowMaterial({ opacity: 0.45 }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -0.002;
  floor.receiveShadow = true;
  scene.add(floor);

  const model = buildDroneModel(T);
  scene.add(model.root);

  const camera = new T.PerspectiveCamera(32, 1, 0.05, 12);
  const canvas = renderer.domElement;
  canvas.className = 'viewer-canvas';
  canvas.tabIndex = 0;
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', 'Interactive 3D model of a drone inside a mesh-lined test enclosure. Arrow keys rotate, plus and minus zoom.');

  const controls = new T.OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.enablePan = false;
  controls.enableZoom = false; // Plain scrolling must keep moving the page.
  controls.minDistance = 0.4;
  controls.maxDistance = 6;
  controls.maxPolarAngle = Math.PI / 2 - 0.03;
  controls.autoRotateSpeed = 0.7;
  canvas.style.touchAction = 'pan-y';

  /* ---------- controls ---------- */
  const toolbar = element('div', 'viewer-toolbar');
  toolbar.setAttribute('role', 'group');
  toolbar.setAttribute('aria-label', '3D model views');
  const viewButtons = Object.entries(VIEWS).map(([name, view]) => {
    const node = button('viewer-chip', view.label);
    node.addEventListener('click', () => {
      stopSequence();
      show(name);
    });
    toolbar.append(node);
    return [name, node];
  });
  const runButton = button('viewer-chip viewer-run', 'Motor sequence');
  toolbar.append(runButton);

  const tools = element('div', 'viewer-tools');
  const zoomIn = button('', '+', 'Zoom in');
  const zoomOut = button('', '−', 'Zoom out');
  const spinToggle = button('viewer-spin', 'Rotate', 'Auto-rotate');
  tools.append(zoomIn, zoomOut, spinToggle);

  const status = element('p', 'viewer-status');
  status.setAttribute('role', 'status');

  const scope = element('div', 'motor-scope');
  scope.hidden = true;
  const reading = element('span', '');
  reading.setAttribute('role', 'status');
  const head = element('div', 'score-head');
  head.append(element('span', '', 'Simulation · flag > 1.00'), reading);
  scope.append(head);
  const cells = scores.map((score, i) => {
    const cell = element('div', 'score-cell');
    const value = element('span', '');
    const track = element('div', 'score-track');
    const fill = element('div', 'score-fill');
    track.append(fill);
    cell.append(element('span', '', 'M' + (i + 1)), value, track);
    scope.append(cell);
    return { cell, value, fill };
  });
  stage.append(scope);
  function report(step) {
    cells.forEach(({cell, value, fill}, i) => {
      const done = i < step;
      cell.classList.toggle('flagged', done && scores[i] > 1);
      cell.classList.toggle('testing', i === step);
      value.textContent = done ? scores[i].toFixed(2) : i === step ? '···' : '—';
      fill.style.width = done ? Math.min(100, scores[i] * 50) + '%' : '0';
    });
    reading.textContent = 'Testing M' + (step + 1);
  }

  const labels = model.labels.map(({ text, point }) => {
    const node = element('div', 'viewer-label');
    node.append(element('span', '', text));
    node.setAttribute('aria-hidden', 'true');
    return { node, point };
  });

  /* ---------- state ---------- */
  const state = { mesh: 1, explode: 0, highlight: 0 };
  let goal = { ...VIEWS.enclosure };
  let active = 'enclosure';
  let flight = null;
  let dirty = true;
  let visible = false;
  let lost = false; // The browser took the WebGL context away.
  let frame = 0;
  let last = 0;
  let fit = 1;
  let sequence = null;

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
    // Take the short way around.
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
    goal = view;
    viewButtons.forEach(([key, node]) => node.setAttribute('aria-pressed', String(key === name)));
    stage.classList.toggle('show-labels', name === 'sensors');
    if (duration === undefined) setAutoRotate(false);
    const [radius, phi, theta] = view.orbit;
    fly(new T.Vector3(...view.target), { radius: radius * fit, phi, theta }, duration);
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
    // Ctrl + wheel is also what a trackpad pinch sends.
    if (!event.ctrlKey) return;
    event.preventDefault();
    nudge(0, 0, Math.exp(Math.max(-60, Math.min(60, event.deltaY)) * 0.006));
  }, { passive: false });
  controls.addEventListener('start', () => {
    flight = null;
    setAutoRotate(false);
  });
  controls.addEventListener('change', () => { dirty = true; });

  /* ---------- one-motor-at-a-time sequence ---------- */
  const stopSequence = (message = '') => {
    sequence = null;
    runButton.textContent = 'Motor sequence';
    runButton.setAttribute('aria-pressed', 'false');
    scope.hidden = !message;
    reading.textContent = message;
    status.textContent = '';
    wake();
  };
  runButton.setAttribute('aria-pressed', 'false');
  runButton.addEventListener('click', () => {
    if (sequence) {
      stopSequence();
      return;
    }
    show('drone');
    scope.hidden = false;
    report(0);
    sequence = { start: performance.now() + 700, step: -1 };
    runButton.textContent = 'Stop';
    runButton.setAttribute('aria-pressed', 'true');
    wake();
  });

  /* ---------- drawing ---------- */
  const ease = (t) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);
  const projected = new T.Vector3();

  function draw(now) {
    frame = 0;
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

    for (const name of ['mesh', 'explode', 'highlight']) {
      const gap = goal[name] - state[name];
      if (gap === 0) continue;
      state[name] = reducedMotion.matches || Math.abs(gap) < 0.004 ? goal[name] : state[name] + gap * Math.min(1, delta * 5);
      busy = true;
      dirty = true;
    }
    model.setMesh(state.mesh);
    model.setExplode(state.explode);
    model.setHighlight(state.highlight);

    if (sequence) {
      const step = Math.floor((now - sequence.start) / 2200);
      if (step !== sequence.step && step >= 0) {
        sequence.step = step;
        report(step);
        if (step >= scores.length) {
          const flags = scores.flatMap((x, i) => x > 1 ? ['M' + (i + 1)] : []);
          stopSequence(flags.length ? flags.join(', ') + ' flagged' : 'All normal');
        }
      }
      busy = true;
    }
    model.motors.forEach((motor, index) => {
      const wanted = sequence && sequence.step === index ? 1 : 0;
      motor.speed += (wanted - motor.speed) * Math.min(1, delta * 4);
      if (motor.speed < 0.004 && !wanted) motor.speed = 0;
      if (!motor.speed && !motor.disc.material.opacity) return;
      if (!reducedMotion.matches) motor.rotor.rotation.y += motor.direction * motor.speed * delta * 34;
      motor.disc.material.color.set(scores[index] > 1 && !wanted ? 0xff7043 : 0xffb446);
      motor.disc.material.opacity = motor.speed * 0.58;
      busy = true;
      dirty = true;
    });

    if (dirty) {
      renderer.render(scene, camera);
      if (active === 'sensors') {
        labels.forEach(({ node, point }) => {
          projected.copy(point).project(camera);
          const x = ((projected.x + 1) / 2) * stage.clientWidth;
          node.style.transform = `translate(${x}px, ${((1 - projected.y) / 2) * stage.clientHeight}px)`;
          // Slide the text sideways so it stays readable at the edge of the stage.
          const half = node.firstChild.offsetWidth / 2 + 6;
          const shift = x < 0 || x > stage.clientWidth ? 0 : Math.max(half - x, 0) - Math.max(x + half - stage.clientWidth, 0);
          node.firstChild.style.marginLeft = `${shift}px`;
        });
      }
      dirty = false;
    }
    if (busy) wake();
  }
  function wake() {
    if (!frame && visible && !lost) frame = requestAnimationFrame(draw);
  }
  controls.addEventListener('start', wake);
  canvas.addEventListener('pointermove', wake);

  const resize = () => {
    const { clientWidth: width, clientHeight: height } = stage;
    if (!width || !height) return;
    const before = fit;
    camera.aspect = width / height;
    fit = Math.max(1, 1.28 / camera.aspect); // Narrow stages need more distance.
    if (width < 500) fit *= 0.88; // Phones: fill the small stage.
    camera.updateProjectionMatrix();
    renderer.setSize(width, height, false);
    if (before !== fit && !flight) {
      const orbit = readOrbit();
      if (orbit.radius > 0) placeCamera(controls.target.clone(), { ...orbit, radius: (orbit.radius * fit) / before });
    }
    dirty = true;
    wake();
  };

  stage.append(canvas, ...labels.map(({ node }) => node), tools, status);
  stage.after(toolbar);
  resize();
  const [radius, phi, theta] = VIEWS.enclosure.orbit;
  placeCamera(new T.Vector3(...VIEWS.enclosure.target), { radius: radius * fit * 1.5, phi: phi - 0.3, theta: theta + 0.9 });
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
    stage.classList.remove('is-live', 'show-labels');
    toolbar.hidden = true;
  });
  // three.js rebuilds its own state first; the baked room lighting existed only on the GPU.
  canvas.addEventListener('webglcontextrestored', () => {
    lost = false;
    lightRoom();
    stage.classList.add('is-live');
    stage.classList.toggle('show-labels', active === 'sensors');
    toolbar.hidden = false;
    last = performance.now();
    dirty = true;
    wake();
  });

  show('enclosure', 2200);
  setAutoRotate(!reducedMotion.matches);
  stage.classList.add('is-live');
}

const observer = new IntersectionObserver((entries) => {
  entries.filter((entry) => entry.isIntersecting).forEach(({ target }) => {
    observer.unobserve(target);
    startViewer(target).catch((error) => console.warn('3D view unavailable; keeping the still image.', error));
  });
}, { rootMargin: '300px' });

document.querySelectorAll('[data-drone-viewer]').forEach((stage) => {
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
