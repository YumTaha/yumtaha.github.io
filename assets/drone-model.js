// Simplified web model of the UAV test enclosure.
// Part positions are taken from the Onshape assembly (millimetres, Z up);
// part shapes are simplified by hand so the model stays small enough for the web.

const CENTER = { x: 520, y: 510 };

export const MOTORS = [
  { x: 371, y: 340 },
  { x: 680, y: 352 },
  { x: 677, y: 673 },
  { x: 354, y: 665 },
];
const MOTOR_Z = 69;
const MICS = [[352, 312], [684, 312], [684, 701], [352, 701]];
const ACCELEROMETERS = [[384, 371], [637, 381], [634, 643], [371, 636]];

export function buildDroneModel(T) {
  // CAD millimetres (Z up) to scene metres (Y up).
  const at = (x, y, z) => new T.Vector3((x - CENTER.x) / 1000, z / 1000, (CENTER.y - y) / 1000);
  const mm = (value) => value / 1000;

  const standard = (color, metalness, roughness, extra = {}) =>
    new T.MeshStandardMaterial({ color, metalness, roughness, ...extra });

  const materials = {
    aluminium: standard('#7d8684', 0.85, 0.4),
    arm: standard('#868e8b', 0.2, 0.6),
    plate: standard('#1c2220', 0.2, 0.6),
    holder: standard('#1b201e', 0.05, 0.75),
    motor: standard('#191c1b', 0.7, 0.35),
    copper: standard('#b87333', 0.9, 0.35),
    steel: standard('#d7dcda', 1, 0.25),
    prop: standard('#252b29', 0.1, 0.35, { side: T.DoubleSide }),
    battery: standard('#151817', 0.1, 0.6),
    label: standard('#5a0d14', 0.05, 0.6),
    board: standard('#155843', 0.1, 0.55),
    sensor: standard('#2f6fd0', 0.1, 0.45, { emissive: '#ffb547', emissiveIntensity: 0 }),
    micCable: standard('#1f9bb0', 0, 0.6),
    redCable: standard('#c62f2f', 0, 0.6),
    blackCable: standard('#141716', 0, 0.6),
  };

  const root = new T.Group();
  const groups = {};
  for (const name of ['frame', 'cage', 'mesh', 'drone', 'props', 'holders', 'battery', 'sensors']) {
    groups[name] = new T.Group();
    root.add(groups[name]);
  }

  const add = (group, geometry, material, position, shadow = true) => {
    const mesh = new T.Mesh(geometry, material);
    if (position) mesh.position.copy(position);
    mesh.castShadow = shadow;
    mesh.receiveShadow = shadow;
    group.add(mesh);
    return mesh;
  };
  // Box given by its CAD extents along X, Y and Z.
  const box = (group, material, [x0, x1], [y0, y1], [z0, z1]) =>
    add(
      group,
      new T.BoxGeometry(mm(x1 - x0), mm(z1 - z0), mm(y1 - y0)),
      material,
      at((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2),
    );

  /* ---------- 20 x 20 mm slotted extrusion frame ---------- */
  const profile = new T.Shape();
  [
    [-10, -10], [-3, -10], [-3, -6], [3, -6], [3, -10], [10, -10],
    [10, -3], [6, -3], [6, 3], [10, 3], [10, 10],
    [3, 10], [3, 6], [-3, 6], [-3, 10], [-10, 10],
    [-10, 3], [-6, 3], [-6, -3], [-10, -3],
  ].forEach(([x, y], index) => profile[index ? 'lineTo' : 'moveTo'](mm(x), mm(y)));

  const extrusion = (axis, x, y, z, length, group = groups.frame) => {
    const geometry = new T.ExtrudeGeometry(profile, { depth: mm(length), bevelEnabled: false });
    geometry.translate(0, 0, -mm(length) / 2);
    const bar = add(group, geometry, materials.aluminium, at(x, y, z));
    if (axis === 'x') bar.rotation.y = Math.PI / 2;
    if (axis === 'z') bar.rotation.x = Math.PI / 2;
  };
  for (const x of [0, 1021]) for (const y of [0, 1021]) extrusion('z', x, y, 305, 610, groups.cage);
  for (const z of [10, 600]) {
    for (const side of [0, 1021]) {
      extrusion('x', 510.5, side, z, 1001, z > 300 ? groups.cage : groups.frame);
      extrusion('y', side, 510.5, z, 1001, z > 300 ? groups.cage : groups.frame);
    }
  }
  extrusion('y', 390, 510.5, 10, 1001);
  extrusion('y', 646, 510.5, 10, 1001);
  extrusion('x', 518, 210, 10, 236);

  /* ---------- four mesh screens ---------- */
  const tile = document.createElement('canvas');
  tile.width = tile.height = 64;
  const context = tile.getContext('2d');
  context.strokeStyle = '#fff';
  context.lineWidth = 9;
  context.strokeRect(0, 0, 64, 64);
  const screenMaterials = [];
  const screen = (x, y, rotation, normal) => {
    const texture = new T.CanvasTexture(tile);
    texture.wrapS = texture.wrapT = T.RepeatWrapping;
    texture.repeat.set(100, 58);
    texture.anisotropy = 8;
    const material = new T.MeshBasicMaterial({
      color: '#93a09b', alphaMap: texture, transparent: true, opacity: 0.5,
      side: T.DoubleSide, depthWrite: false,
    });
    screenMaterials.push(material);
    const panel = add(groups.mesh, new T.PlaneGeometry(mm(1001), mm(580)), material, at(x, y, 305), false);
    panel.rotation.y = rotation;
    panel.userData = { home: panel.position.clone(), normal };
  };
  screen(510.5, 0, 0, new T.Vector3(0, 0, 1));
  screen(510.5, 1021, 0, new T.Vector3(0, 0, -1));
  screen(0, 510.5, Math.PI / 2, new T.Vector3(-1, 0, 0));
  screen(1021, 510.5, Math.PI / 2, new T.Vector3(1, 0, 0));

  /* ---------- airframe ---------- */
  const plateShape = new T.Shape();
  const corner = 34;
  const half = 62;
  [
    [-half, -corner], [-corner, -half], [corner, -half], [half, -corner],
    [half, corner], [corner, half], [-corner, half], [-half, corner],
  ].forEach(([x, y], index) => plateShape[index ? 'lineTo' : 'moveTo'](mm(x), mm(y)));
  for (const z of [32, 70]) {
    const geometry = new T.ExtrudeGeometry(plateShape, { depth: mm(2.5), bevelEnabled: false });
    geometry.rotateX(-Math.PI / 2);
    add(groups.drone, geometry, materials.plate, at(519, 510, z));
  }
  box(groups.drone, materials.plate, [488, 550], [478, 542], [35, 66]);

  const armGeometry = (length) => {
    const start = 38;
    const end = length;
    const width = (r) => 19 - 7 * ((r - start) / (end - start));
    const shape = new T.Shape();
    shape.moveTo(mm(start), mm(-width(start)));
    shape.lineTo(mm(end), mm(-width(end)));
    shape.absarc(mm(end), 0, mm(17), -Math.PI / 2, Math.PI / 2, false);
    shape.lineTo(mm(start), mm(width(start)));
    shape.closePath();
    const bays = 5;
    const step = (end - 34 - start - 22) / bays;
    for (let i = 0; i < bays; i += 1) {
      const a = start + 22 + i * step;
      const b = a + step - 5;
      const inset = width(b) - 5;
      const hole = new T.Path();
      const flip = i % 2 ? -1 : 1;
      hole.moveTo(mm(a), mm(-inset * flip));
      hole.lineTo(mm(b), mm(-inset * flip));
      hole.lineTo(mm((a + b) / 2), mm(inset * flip));
      hole.closePath();
      shape.holes.push(hole);
    }
    const geometry = new T.ExtrudeGeometry(shape, {
      depth: mm(11), bevelEnabled: true, bevelSize: mm(1), bevelThickness: mm(1), bevelSegments: 1, curveSegments: 14,
    });
    geometry.rotateX(-Math.PI / 2);
    return geometry;
  };
  const legShape = new T.Shape();
  [[-15, 0], [15, 0], [7, -38], [-7, -38]].forEach(([x, y], i) => legShape[i ? 'lineTo' : 'moveTo'](mm(x), mm(y)));
  const legHole = new T.Path();
  [[-9, -5], [9, -5], [4, -31], [-4, -31]].forEach(([x, y], i) => legHole[i ? 'lineTo' : 'moveTo'](mm(x), mm(y)));
  legShape.holes.push(legHole);

  /* ---------- three-blade propeller ---------- */
  const bladeGeometry = (direction) => {
    const positions = [];
    const indices = [];
    const segments = 14;
    for (let i = 0; i <= segments; i += 1) {
      const t = i / segments;
      const radius = 7 + t * 107;
      const chord = (7 + 15 * Math.sin(Math.PI * Math.min(1, t * 0.82 + 0.1))) * (t > 0.92 ? 1 - (t - 0.92) * 8 : 1);
      const pitch = direction * (0.62 - 0.42 * t);
      for (const edge of [-0.4, 0.6]) {
        const offset = edge * chord;
        positions.push(mm(radius), mm(offset * Math.sin(pitch)), mm(offset * Math.cos(pitch)));
      }
      if (i < segments) {
        const k = i * 2;
        indices.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
      }
    }
    const geometry = new T.BufferGeometry();
    geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    return geometry;
  };

  const motors = MOTORS.map(({ x, y }, index) => {
    const dx = x - 519;
    const dy = y - 510;
    const angle = Math.atan2(dy, dx);
    const arm = add(groups.drone, armGeometry(Math.hypot(dx, dy)), materials.arm, at(519, 510, 56));
    arm.rotation.y = angle;

    const legGeometry = new T.ExtrudeGeometry(legShape, { depth: mm(5), bevelEnabled: false });
    const leg = add(groups.drone, legGeometry, materials.arm, at(x + Math.cos(angle) * 11, y + Math.sin(angle) * 11, 57));
    leg.rotation.y = angle + Math.PI / 2;

    add(groups.drone, new T.CylinderGeometry(mm(14), mm(15), mm(6), 28), materials.motor, at(x, y, MOTOR_Z + 3));
    add(groups.drone, new T.CylinderGeometry(mm(11.5), mm(11.5), mm(6), 28), materials.copper, at(x, y, MOTOR_Z + 8));

    const rotor = new T.Group();
    rotor.position.copy(at(x, y, MOTOR_Z));
    groups.props.add(rotor);
    const lift = (value) => new T.Vector3(0, mm(value), 0);
    add(rotor, new T.CylinderGeometry(mm(13), mm(14.5), mm(13), 28), materials.motor, lift(17));
    add(rotor, new T.CylinderGeometry(mm(2.5), mm(2.5), mm(22), 12), materials.steel, lift(32));
    add(rotor, new T.CylinderGeometry(mm(7.5), mm(7.5), mm(8), 20), materials.prop, lift(32));
    const direction = index % 2 ? -1 : 1;
    for (let blade = 0; blade < 3; blade += 1) {
      const mesh = add(rotor, bladeGeometry(direction), materials.prop, lift(32));
      mesh.rotation.y = (blade * Math.PI * 2) / 3 + index;
    }
    const disc = add(
      groups.props,
      new T.RingGeometry(mm(14), mm(114), 64),
      new T.MeshBasicMaterial({ color: '#ffb547', transparent: true, opacity: 0, side: T.DoubleSide, depthWrite: false }),
      at(x, y, MOTOR_Z + 33),
      false,
    );
    disc.rotation.x = -Math.PI / 2;
    return { rotor, disc, direction, speed: 0 };
  });

  /* ---------- electronics ---------- */
  for (const x of [499, 539]) {
    box(groups.drone, materials.board, [x - 15, x + 15], [482, 538], [80, 82]);
    box(groups.drone, materials.steel, [x - 9, x + 9], [504, 528], [82, 85.5]);
    box(groups.drone, materials.blackCable, [x - 14, x - 11.5], [486, 534], [82, 88]);
    box(groups.drone, materials.blackCable, [x + 11.5, x + 14], [486, 534], [82, 88]);
  }

  /* ---------- microphone holders ---------- */
  for (const y of [312, 701]) {
    const depth = [y - 8, y + 8];
    for (const side of [-1, 1]) {
      const inner = 518 + side;
      const span = (a, b) => [Math.min(inner + side * a, inner + side * b), Math.max(inner + side * a, inner + side * b)];
      box(groups.holders, materials.holder, span(0, 18), depth, [24, 190]);
      box(groups.holders, materials.holder, span(18, 170), depth, [174, 190]);
      box(groups.holders, materials.holder, span(18, 140), depth, [24, 38]);
    }
  }

  /* ---------- sensors ---------- */
  const halos = [];
  const halo = (x, y, z, radius) => {
    const ring = add(
      groups.sensors,
      new T.TorusGeometry(mm(radius), mm(1.3), 10, 40),
      new T.MeshBasicMaterial({ color: '#ffb547', transparent: true, opacity: 0 }),
      at(x, y, z),
      false,
    );
    ring.rotation.x = Math.PI / 2;
    halos.push(ring);
  };
  MICS.forEach(([x, y]) => {
    box(groups.sensors, materials.sensor, [x - 7, x + 7], [y - 11, y + 11], [170, 172.5]);
    add(groups.sensors, new T.CylinderGeometry(mm(5), mm(5), mm(6), 20), materials.steel, at(x, y, 166.5));
    halo(x, y, 168, 19);
  });
  ACCELEROMETERS.forEach(([x, y]) => {
    box(groups.sensors, materials.sensor, [x - 10, x + 10], [y - 10, y + 10], [51, 54]);
    halo(x, y, 52, 21);
  });

  /* ---------- battery ---------- */
  box(groups.battery, materials.battery, [494, 542], [140, 290], [24, 58]);
  box(groups.battery, materials.label, [496, 540], [156, 274], [58, 58.8]);

  /* ---------- wiring ---------- */
  const cable = (group, material, points, radius) => {
    const curve = new T.CatmullRomCurve3(points.map((p) => at(...p)), false, 'catmullrom', 0.25);
    add(group, new T.TubeGeometry(curve, points.length * 12, mm(radius), 8), material);
  };
  MICS.forEach(([x, y], index) => {
    const toward = y < 510 ? 1 : -1;
    const side = x < 518 ? -1 : 1;
    cable(groups.drone, materials.micCable, [
      [x - side * 8, y + toward * 10, 171],
      [518 + side * 60, y + toward * 10, 171],
      [518 + side * 9, y + toward * 13, 164],
      [518 + side * 8, y + toward * 45, 122],
      [499 + (index % 2) * 8, 510 - toward * 30, 89],
    ], 1.5);
  });
  cable(groups.battery, materials.redCable, [[510, 290, 46], [508, 330, 60], [512, 390, 40], [508, 450, 46]], 2.1);
  cable(groups.battery, materials.blackCable, [[526, 290, 46], [528, 335, 54], [522, 392, 36], [526, 450, 46]], 2.1);

  /* ---------- state helpers used by the viewer ---------- */
  const setExplode = (amount) => {
    groups.mesh.children.forEach((panel) => {
      panel.position.copy(panel.userData.home).addScaledVector(panel.userData.normal, amount * 0.22);
    });
    groups.drone.position.y = amount * 0.16;
    groups.props.position.y = amount * 0.3;
    groups.holders.position.y = amount * 0.4;
    groups.sensors.position.y = amount * 0.4;
    groups.battery.position.y = amount * 0.05;
    groups.battery.position.z = amount * 0.16;
  };
  const setMesh = (opacity) => {
    screenMaterials.forEach((material) => { material.opacity = opacity * 0.5; });
    groups.mesh.visible = opacity > 0.01;
    groups.cage.visible = opacity > 0.3; // Uprights would block the close-up views.
  };
  const setHighlight = (amount) => {
    halos.forEach((ring) => { ring.material.opacity = amount; });
    materials.sensor.emissiveIntensity = amount * 0.6;
  };

  return {
    root,
    motors,
    setExplode,
    setMesh,
    setHighlight,
    labels: [
      { text: 'Microphone ×4', point: at(352, 701, 176) },
      { text: 'Accelerometer ×4', point: at(637, 381, 52) },
      { text: 'ESP32 ×2', point: at(519, 510, 86) },
    ],
  };
}
