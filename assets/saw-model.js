// Simplified web model of the V4 tooth inspection fixture.
// Part positions and sizes come from the fixture's STEP assembly (millimetres, Z up);
// shapes are simplified by hand so the model stays small enough for the web.

export const TEETH = 72;
export const PITCH = (Math.PI * 2) / TEETH;
const BLADE_Z = 120; // Blade sits on the magnetic disc, 2 mm thick.
const MOTOR = { x: -89, y: -28 };
const CAMERA_Z = 121;

export function buildSawModel(T) {
  const standard = (color, metalness, roughness, extra = {}) =>
    new T.MeshStandardMaterial({ color, metalness, roughness, ...extra });
  const materials = {
    plate: standard('#59625f', 0.75, 0.45),
    aluminium: standard('#8d9693', 0.85, 0.35),
    steel: standard('#d5dad8', 1, 0.22),
    dark: standard('#1a1d1c', 0.5, 0.45),
    black: standard('#121413', 0.2, 0.55),
    printed: standard('#2a2f2d', 0.05, 0.8),
    blade: standard('#8f1f27', 0.45, 0.38),
    carbide: standard('#9aa09d', 0.9, 0.32),
    magnet: standard('#2c3130', 0.6, 0.35),
    belt: standard('#1c1f1e', 0.05, 0.85),
    rubber: standard('#151716', 0.05, 0.7),
    board: standard('#12131a', 0.15, 0.55),
    driver: standard('#1d3f8a', 0.15, 0.5),
    copper: standard('#b87333', 0.9, 0.35),
    glass: standard('#2b5d8a', 0.2, 0.05, { emissive: '#163a5c', emissiveIntensity: 0.4 }),
    diffuser: standard('#f2f4f2', 0, 0.4, { emissive: '#ffffff', emissiveIntensity: 0.15 }),
    marker: new T.MeshBasicMaterial({ color: '#ffffff' }),
  };

  // Everything below is built in CAD millimetres with Z up; this group turns it into scene metres, Y up.
  const root = new T.Group();
  root.scale.setScalar(0.001);
  root.rotation.x = -Math.PI / 2;
  root.position.x = -0.047;

  const add = (geometry, material, parent = root, shadow = true) => {
    const mesh = new T.Mesh(geometry, material);
    mesh.castShadow = shadow;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  };
  const box = (x0, x1, y0, y1, z0, z1, material, parent) => {
    const mesh = add(new T.BoxGeometry(x1 - x0, y1 - y0, z1 - z0), material, parent);
    mesh.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
    return mesh;
  };
  // Cylinder along CAD Z.
  const cylZ = (r, z0, z1, x, y, material, parent, top = r, segments = 48) => {
    const geometry = new T.CylinderGeometry(top, r, z1 - z0, segments);
    geometry.rotateX(Math.PI / 2);
    const mesh = add(geometry, material, parent);
    mesh.position.set(x, y, (z0 + z1) / 2);
    return mesh;
  };
  // Cylinder along CAD X, on the camera axis.
  const cylX = (r, x0, x1, material, parent, y = 0, z = CAMERA_Z) => {
    const geometry = new T.CylinderGeometry(r, r, x1 - x0, 48);
    geometry.rotateZ(Math.PI / 2);
    const mesh = add(geometry, material, parent);
    mesh.position.set((x0 + x1) / 2, y, z);
    return mesh;
  };
  const ringX = (outer, inner, x0, x1, material) => {
    const shape = new T.Shape();
    shape.absarc(0, 0, outer, 0, Math.PI * 2, false);
    const hole = new T.Path();
    hole.absarc(0, 0, inner, 0, Math.PI * 2, true);
    shape.holes.push(hole);
    const geometry = new T.ExtrudeGeometry(shape, { depth: x1 - x0, bevelEnabled: false, curveSegments: 48 });
    geometry.rotateY(-Math.PI / 2); // Extrude along -X, toward the blade.
    const mesh = add(geometry, material);
    mesh.position.set(x1, 0, CAMERA_Z);
    return mesh;
  };
  const tube = (points, radius, material) =>
    add(new T.TubeGeometry(new T.CatmullRomCurve3(points.map((p) => new T.Vector3(...p))), 48, radius, 8), material);

  /* ---------- baseplate ---------- */
  const base = new T.Shape();
  base.moveTo(-166, -137.5); base.lineTo(260, -137.5); base.lineTo(260, 137.5); base.lineTo(-166, 137.5); base.lineTo(-166, -137.5);
  for (const [x, y] of [[-161, 132.5], [255, 132.5], [-161, -132.5], [255, -132.5]]) {
    const hole = new T.Path();
    hole.absarc(x, y, 3, 0, Math.PI * 2, true);
    base.holes.push(hole);
  }
  add(new T.ExtrudeGeometry(base, { depth: 8, bevelEnabled: true, bevelSize: 1, bevelThickness: 0.6, bevelSegments: 1 }), materials.plate)
    .position.z = -0.6;

  /* ---------- spindle stack (turns with the blade) ---------- */
  cylZ(32, 8, 13, 0, 0, materials.aluminium);
  cylZ(20, 13, 40, 0, 0, materials.aluminium);
  for (const [x, y] of [[26, 0], [-26, 0], [0, 26], [0, -26]]) cylZ(3.6, 13, 16.5, x, y, materials.dark, root, 3.6, 16);

  const spindle = new T.Group();
  root.add(spindle);
  cylZ(4, 40, 112, 0, 0, materials.steel, spindle, 4, 24);
  cylZ(8, 40, 45, 0, 0, materials.dark, spindle);
  const pulley = (parent) => {
    cylZ(15, 78, 80, 0, 0, materials.aluminium, parent);
    cylZ(14.3, 80, 88, 0, 0, materials.aluminium, parent, 14.3, 40);
    cylZ(15, 88, 90, 0, 0, materials.aluminium, parent);
    cylZ(9, 90, 95, 0, 0, materials.aluminium, parent);
    box(7.5, 9.6, -1.5, 1.5, 90.5, 94.5, materials.black, parent); // Set screw, shows the turn.
  };
  pulley(spindle);
  cylZ(9, 103, 112, 0, 0, materials.aluminium, spindle);
  cylZ(31.25, 112, 117, 0, 0, materials.aluminium, spindle, 31.25, 64);
  cylZ(31.25, 117, BLADE_Z, 0, 0, materials.magnet, spindle, 31.25, 64);
  cylZ(12.45, BLADE_Z, 130, 0, 0, materials.steel, spindle, 9.5);
  cylZ(9.5, 130, 134, 0, 0, materials.steel, spindle, 6.5);

  /* ---------- 72-tooth blade, profile traced from the STEP ---------- */
  // [angle within one pitch in degrees, radius in mm]; the tooth tip sits at 0 degrees.
  const profile = [[0, 125], [0.55, 124.8], [2.7, 119.7], [3.38, 119.7], [3.95, 118.9], [4.36, 122.5]];
  const blade = new T.Shape();
  for (let tooth = 0; tooth < TEETH; tooth += 1) {
    for (const [degrees, radius] of profile) {
      const angle = tooth * PITCH + (degrees * Math.PI) / 180;
      const x = radius * Math.cos(angle);
      const y = radius * Math.sin(angle);
      if (tooth === 0 && degrees === 0) blade.moveTo(x, y);
      else blade.lineTo(x, y);
    }
  }
  blade.closePath();
  const bore = new T.Path();
  bore.absarc(0, 0, 12.5, 0, Math.PI * 2, true);
  blade.holes.push(bore);
  const bladeMesh = add(new T.ExtrudeGeometry(blade, { depth: 2, bevelEnabled: false, curveSegments: 32 }), materials.blade, spindle);
  bladeMesh.position.z = BLADE_Z;

  // Carbide tips brazed on each tooth face, a little wider than the blade body.
  const tipGeometry = new T.BoxGeometry(3.6, 2.1, 2.6);
  const tips = [];
  for (let tooth = 0; tooth < TEETH; tooth += 1) {
    const pivot = new T.Group();
    pivot.rotation.z = tooth * PITCH;
    spindle.add(pivot);
    const tip = add(tipGeometry, materials.carbide, pivot);
    tip.position.set(123.1, -0.1, BLADE_Z + 1);
    tips.push(tip);
  }

  // Result dots, one per tooth, filled in as each tooth is checked.
  const dotGeometry = new T.CylinderGeometry(1.5, 1.5, 0.4, 16);
  dotGeometry.rotateX(Math.PI / 2);
  const dots = [];
  for (let tooth = 0; tooth < TEETH; tooth += 1) {
    const dot = new T.Mesh(dotGeometry, new T.MeshBasicMaterial({ color: '#ffffff' }));
    dot.position.set(111 * Math.cos(tooth * PITCH), 111 * Math.sin(tooth * PITCH), BLADE_Z + 2.25);
    dot.visible = false;
    spindle.add(dot);
    dots.push(dot);
  }

  /* ---------- drive: stepper, belt, driver board, ESP32 ---------- */
  for (const [x, y] of [[-115, -47], [-115, -9], [-63, -47], [-63, -9]]) {
    cylZ(4, 8, 28, x, y, materials.aluminium, root, 4, 16);
    cylZ(3.2, 33, 36, x, y, materials.dark, root, 3.2, 16);
  }
  const plate = new T.Shape();
  plate.moveTo(-122.5, -57); plate.lineTo(-55.5, -57); plate.lineTo(-55.5, 1); plate.lineTo(-122.5, 1); plate.lineTo(-122.5, -57);
  const plateHole = new T.Path();
  plateHole.absarc(MOTOR.x, MOTOR.y, 13, 0, Math.PI * 2, true);
  plate.holes.push(plateHole);
  add(new T.ExtrudeGeometry(plate, { depth: 5, bevelEnabled: false }), materials.aluminium).position.z = 28;
  box(-118.2, -59.8, -57.2, -7.5, 33, 37, materials.printed);

  const motorBody = new T.Group();
  root.add(motorBody);
  box(MOTOR.x - 21.15, MOTOR.x + 21.15, MOTOR.y - 21.15, MOTOR.y + 21.15, 37, 45, materials.dark, motorBody);
  box(MOTOR.x - 20.6, MOTOR.x + 20.6, MOTOR.y - 20.6, MOTOR.y + 20.6, 45, 67, materials.aluminium, motorBody);
  box(MOTOR.x - 21.15, MOTOR.x + 21.15, MOTOR.y - 21.15, MOTOR.y + 21.15, 67, 75, materials.dark, motorBody);
  cylZ(11, 75, 77, MOTOR.x, MOTOR.y, materials.aluminium, motorBody);

  const motorShaft = new T.Group();
  motorShaft.position.set(MOTOR.x, MOTOR.y, 0);
  root.add(motorShaft);
  cylZ(2.5, 77, 96, 0, 0, materials.steel, motorShaft, 2.5, 16);
  pulley(motorShaft);

  // Closed belt around both 30 mm pulleys.
  const beltShape = (radius) => {
    const shape = new T.Path();
    const angle = Math.atan2(MOTOR.y, MOTOR.x);
    shape.absarc(0, 0, radius, angle + Math.PI / 2, angle + Math.PI * 1.5, false);
    shape.absarc(MOTOR.x, MOTOR.y, radius, angle - Math.PI / 2, angle + Math.PI / 2, false);
    return shape;
  };
  const belt = new T.Shape(beltShape(15.4).getPoints(64));
  belt.holes.push(new T.Path(beltShape(14.3).getPoints(64).reverse()));
  add(new T.ExtrudeGeometry(belt, { depth: 8, bevelEnabled: false }), materials.belt).position.z = 80;

  box(-109, -69, -48, -8, 18, 19.6, materials.driver);
  box(-97, -81, -36, -20, 11, 18, materials.aluminium);
  box(-96, -82, -47.5, -40.5, 13, 18, standard('#2f7d4a', 0.1, 0.6));
  box(-92, -86, -31, -25, 19.6, 20.8, materials.black);
  for (const [x, y] of [[-104.5, -43.5], [-104.5, -12.5], [-73.5, -43.5], [-73.5, -12.5]]) cylZ(2.8, 19.6, 28, x, y, materials.aluminium, root, 2.8, 12);

  box(-126, -74, -113.5, -86.5, 14, 15.6, materials.board);
  box(-107, -89, -106.5, -93.5, 15.6, 18.7, materials.steel);
  box(-119, -81, -111.2, -108.8, 15.6, 18.6, materials.black);
  box(-119, -81, -91.2, -88.8, 15.6, 18.6, materials.black);
  box(-127, -119.5, -104.3, -95.7, 15.6, 19, materials.steel);
  box(-91.5, -84.5, -89, -85, 15.6, 20.6, standard('#e8e4d8', 0.05, 0.6));
  for (const [x, y] of [[-122, -110], [-122, -90], [-78, -110], [-78, -90]]) cylZ(2.9, 8, 14, x, y, materials.aluminium, root, 2.9, 12);
  tube([[-88, -86, 20], [-86, -72, 22], [-90, -58, 16], [-89, -47, 14]], 1.6, materials.rubber);

  /* ---------- camera arc: two guides centred on the inspected tooth ---------- */
  for (const side of [-31, 31]) {
    const arc = new T.TorusGeometry(102, 5, 14, 72, Math.PI);
    arc.rotateZ(-Math.PI / 2);
    arc.rotateX(Math.PI / 2);
    add(arc, materials.steel).position.set(121.4, side, CAMERA_Z);
    box(113.9, 140.9, side - 13.5, side + 13.5, 8, 30, materials.printed);
  }

  /* ---------- camera saddle, Basler camera, telecentric lens, ring light ---------- */
  box(203, 247, -45.8, 45.8, 96, 106, materials.printed);
  for (const side of [-31, 31]) box(213, 234, side - 14.5, side + 14.5, 106, 134, materials.printed);
  box(202, 232.5, -14.5, 14.5, 106.5, 135.5, standard('#cfd3d1', 0.55, 0.4)); // Basler ace 2 body
  box(232.5, 238, -6, 6, 115, 127, materials.black);
  cylX(15, 155, 168, materials.black);
  cylX(13, 168, 202, materials.black);
  for (let x = 171; x <= 181; x += 2) cylX(13.4, x, x + 0.8, materials.dark);
  cylX(10.7, 146.6, 147.4, materials.glass);
  ringX(22, 15, 146.5, 155, materials.dark);
  const diffuser = ringX(21, 15.5, 146, 146.8, materials.diffuser);
  box(146.5, 161.5, -6, 6, 140.5, 143, materials.dark);
  box(148, 172, -9, 9, 143, 160.8, materials.black);
  tube([[173, 0, 150], [190, 4, 156], [215, 14, 146], [232, 22, 118]], 1.5, materials.rubber);

  // Short view cone from the lens to the tooth, shown during each capture.
  const coneGeometry = new T.CylinderGeometry(10, 3, 21, 32, 1, true);
  coneGeometry.rotateZ(Math.PI / 2);
  const shot = new T.Mesh(coneGeometry, new T.MeshBasicMaterial({
    color: '#ffe2a8', transparent: true, opacity: 0, depthWrite: false, side: T.DoubleSide, blending: T.AdditiveBlending,
  }));
  shot.position.set(135.5, 0, CAMERA_Z);
  root.add(shot);

  const point = (x, y, z) => new T.Vector3((x - 47) / 1000, z / 1000, -y / 1000);
  const labels = [
    { text: 'Basler camera', point: point(217, 0, 137), view: 'camera' },
    { text: 'Telecentric lens', point: point(185, 0, 136), view: 'camera' },
    { text: 'Ring light', point: point(146, -22, 121), view: 'camera' },
    { text: '72-tooth blade', point: point(-40, 112, 123), view: 'fixture' },
    { text: 'Magnetic hub', point: point(-22, 22, 121), view: 'fixture' },
    { text: 'Arc guides', point: point(210, -31, 190), view: 'fixture' },
    { text: 'Stepper (MKS SERVO42C)', point: point(-89, -50, 56), view: 'drive' },
    { text: 'Belt drive', point: point(-45, -14, 90), view: 'drive' },
    { text: 'ESP32 Feather', point: point(-100, -100, 21), view: 'drive' },
  ];

  return {
    root,
    spindle,
    motorShaft,
    tips,
    dots,
    diffuser,
    shot,
    labels,
    tooth: point(125, 0, 121),
  };
}
