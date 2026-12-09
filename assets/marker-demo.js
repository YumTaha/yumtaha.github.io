// Illustrates how four ArUco markers let software straighten an angled photo
// of the tool board and spot empty slots. Shapes are simplified drawings.
(() => {
  const figure = document.querySelector('[data-marker-demo]');
  if (!figure) return;
  const views = {
    camera: figure.querySelector('[data-view=camera]'),
    flat: figure.querySelector('[data-view=flat]'),
  };
  const angle = figure.querySelector('[data-angle]');
  const result = figure.querySelector('[data-result]');
  const controls = figure.querySelector('.marker-tools');

  // Board units: 160 wide, 100 high. Markers 0 to 3 of OpenCV's DICT_4X4_50.
  const BOARD = [[0, 0], [160, 0], [160, 100], [0, 100]];
  const MARKER = 18;
  const markers = [
    { x: 5, y: 5, bits: '1011010100110010' },
    { x: 137, y: 5, bits: '0000111110011010' },
    { x: 137, y: 77, bits: '0011001100101101' },
    { x: 5, y: 77, bits: '1001100101000110' },
  ];
  const tools = [
    { name: 'Screwdriver', box: [31, 14, 17, 72], parts: [
      ['#d8552f', [[35, 18], [44, 18], [45, 40], [42, 45], [37, 45], [34, 40]]],
      ['#b9c2be', [[38, 45], [41, 45], [41, 78], [42, 82], [37, 82], [38, 78]]],
    ] },
    { name: 'Wrench', box: [55, 14, 22, 72], parts: [
      ['#aab4b0', [[58, 19], [62, 17], [62, 26], [66, 29], [70, 26], [70, 17], [74, 20], [75, 28], [70, 35], [70, 66], [74, 72], [74, 79], [69, 83], [63, 83], [58, 79], [58, 72], [62, 66], [62, 35], [57, 28]]],
    ] },
    { name: 'Hammer', box: [84, 14, 42, 72], parts: [
      ['#c58a4a', [[102, 30], [108, 30], [109, 82], [101, 82]]],
      ['#8d9793', [[88, 18], [112, 18], [122, 24], [122, 28], [112, 31], [88, 31]]],
    ] },
  ].map((tool) => ({ ...tool, present: true }));

  const flat = ([x, y]) => [x + 20, y + 20];
  // Pinhole view of the board, turned left or right and tipped back.
  const camera = ([x, y]) => {
    const yaw = (angle.value * Math.PI) / 180;
    const tip = 0.42;
    const px = x - 80;
    const py = y - 50;
    const x1 = px * Math.cos(yaw);
    const z1 = px * Math.sin(yaw);
    const y2 = py * Math.cos(tip);
    const z2 = z1 - py * Math.sin(tip);
    const scale = 235 / (260 + z2);
    return [100 + x1 * scale, 70 + y2 * scale];
  };

  const polygon = (project, points, attributes) =>
    `<polygon points="${points.map((p) => project(p).map((v) => v.toFixed(2)).join()).join(' ')}" ${attributes}/>`;
  const rect = (x, y, w, h) => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];

  function scene(project) {
    let out = polygon(project, BOARD, 'fill="#29312e" stroke="#46514c" stroke-width=".8" stroke-linejoin="round"');
    tools.forEach(({ parts, present }) => {
      parts.forEach(([, points]) => { out += polygon(project, points, 'fill="#ec5fb0" stroke="#ec5fb0" stroke-width="2.4" stroke-linejoin="round"'); });
      if (present) parts.forEach(([color, points]) => { out += polygon(project, points, `fill="${color}" stroke="${color}" stroke-width="1.6" stroke-linejoin="round"`); });
    });
    markers.forEach(({ x, y, bits }) => {
      const cell = MARKER / 8; // One light border cell, one dark border cell, four data cells.
      out += polygon(project, rect(x, y, MARKER, MARKER), 'fill="#e9f24a"');
      out += polygon(project, rect(x + cell, y + cell, cell * 6, cell * 6), 'fill="#101413"');
      [...bits].forEach((bit, i) => {
        if (bit === '1') out += polygon(project, rect(x + cell * (2 + (i % 4)), y + cell * (2 + Math.floor(i / 4)), cell, cell), 'fill="#e9f24a" stroke="#e9f24a" stroke-width=".15"');
      });
    });
    return out;
  }

  function draw() {
    const half = MARKER / 2;
    const centers = markers.map(({ x, y }) => [x + half, y + half]);
    views.camera.innerHTML = scene(camera)
      + polygon(camera, centers, 'fill="none" stroke="#ffb547" stroke-width=".8" stroke-dasharray="3 2"')
      + markers.map(({ x, y }) => polygon(camera, rect(x - 1, y - 1, MARKER + 2, MARKER + 2), 'fill="none" stroke="#ffb547" stroke-width="1.3"')).join('');

    views.flat.innerHTML = scene(flat) + tools.map(({ box: [x, y, w, h], present }) => {
      const color = present ? '#6ee7a0' : '#ff8d8d';
      const [cx, top] = flat([x + w / 2, y]);
      return polygon(flat, rect(x, y, w, h), `fill="none" stroke="${color}" stroke-width="1.3"`)
        + `<text x="${cx}" y="${top - 2.5}" text-anchor="middle" fill="${color}">${present ? 'Present' : 'Missing'}</text>`;
    }).join('');

    const missing = tools.filter((tool) => !tool.present);
    const message = missing.length ? `Missing: ${missing.map((tool) => tool.name.toLowerCase()).join(', ')}` : 'All tools present';
    if (result.textContent !== message) result.textContent = message;
    result.classList.toggle('is-missing', missing.length > 0);
  }

  tools.forEach((tool) => {
    const button = document.createElement('button');
    button.type = 'button';
    const label = () => { button.textContent = `${tool.present ? 'Take' : 'Return'} ${tool.name.toLowerCase()}`; };
    button.addEventListener('click', () => {
      tool.present = !tool.present;
      label();
      draw();
    });
    label();
    controls.append(button);
  });
  angle.addEventListener('input', draw);
  draw();
  figure.hidden = false;
})();
