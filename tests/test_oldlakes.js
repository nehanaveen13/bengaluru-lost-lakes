/* Checks on the tank finder (docs/tools/oldlakes.js), run on a made-up map sheet with known answers.
   Usage:  node tests/test_oldlakes.js */
globalThis.window = globalThis;
require('../docs/tools/measure.js');     // the satellite water classes the lake check uses
require('../docs/tools/oldlakes.js');
const O = globalThis.OldLakes;
let failed = 0;
const check = (name, ok, detail) => { console.log((ok ? 'ok    ' : 'FAIL  ') + name + (detail ? '  (' + detail + ')' : '')); if (!ok) failed++; };

// ---- a 1200 x 1200 "sheet": white paper margin, yellow fields inside a black frame ----
const W = 1200, H = 1200, D = new Uint8ClampedArray(W * H * 4);
const PAPER = [236, 233, 214], FIELD = [240, 226, 188], INK = [40, 38, 34], BLUE = [150, 186, 192];
const put = (x, y, c) => { if (x < 0 || y < 0 || x >= W || y >= H) return; const k = (y * W + x) * 4; D[k] = c[0]; D[k + 1] = c[1]; D[k + 2] = c[2]; D[k + 3] = 255; };
const disc = (cx, cy, r, c) => { for (let y = cy - r; y <= cy + r; y++) for (let x = cx - r; x <= cx + r; x++) if ((x - cx) ** 2 + (y - cy) ** 2 <= r * r) put(x, y, c); };
const ring = (cx, cy, r, t, c, a0 = 0, a1 = 2 * Math.PI) => { for (let a = a0; a <= a1; a += 0.002) for (let q = 0; q < t; q++) put(Math.round(cx + (r + q) * Math.cos(a)), Math.round(cy + (r + q) * Math.sin(a)), c); };
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) put(x, y, x >= 100 && x <= 1100 && y >= 100 && y <= 1100 ? FIELD : PAPER);
for (let i = 80; i <= 1120; i++) for (let q = -1; q <= 1; q++) { put(i, 100 + q, INK); put(i, 1100 + q, INK); put(100 + q, i, INK); put(1100 + q, i, INK); }

// Line weights follow the real sheets: outlines are about 1.5 pixels wide, embankments 5 or more.
// A: a dry tank. Bare paper, thin outline, a heavy embankment with tick marks along its east side.
disc(350, 350, 90, PAPER); ring(350, 350, 90, 1, INK); ring(350, 350, 90, 5, INK, -1.0, 1.0);
for (let a = -1.0; a <= 1.0; a += 0.07) for (let q = 5; q < 11; q++) put(Math.round(350 + (90 + q) * Math.cos(a)), Math.round(350 + (90 + q) * Math.sin(a)), INK);
// B: a tank holding water. Printed blue, outlined.
disc(750, 350, 60, BLUE); ring(750, 350, 60, 1, INK);
// C: bare ground with no outline at all. Not a tank.
disc(350, 800, 80, PAPER);
// D: bare ground with an outline but no embankment. Not a tank either.
disc(750, 800, 70, PAPER); ring(750, 800, 70, 1, INK);
// E: a stream, printed as a blue line.
for (let x = 150; x < 1050; x++) for (let q = 0; q < 3; q++) put(x, 600 + q + Math.round(20 * Math.sin(x / 60)), BLUE);

const img = {data: D, w: W, h: H};
const C = O.refineCorners(img, [[103, 98], [1098, 103], [97, 1102], [1102, 1097]]);
check('frame corners snap to the printed line', C.every((p, i) => Math.abs(p[0] - [100, 1100, 100, 1100][i]) < 1 && Math.abs(p[1] - [100, 100, 1100, 1100][i]) < 1), C.map(p => p.map(v => v.toFixed(1)).join(',')).join(' '));

const maps = O.classify(img, C), found = O.findTanks(maps);
const at = (x, y) => found.tanks.find(t => found.lab[(y >> 1) * maps.w + (x >> 1)] === t.id);
const A = at(350, 350), B = at(750, 350);
check('paper colour read from the margin', maps.paper.join() === PAPER.join(), maps.paper.join());
check('two tanks found, no more', found.tanks.length === 2, found.tanks.length + ' found');
check('the dry tank is found, and drawn as dry', !!A && A.blue < 0.05, A ? 'blue share ' + A.blue.toFixed(2) : 'missing');
check('the dry tank has the right area', !!A && Math.abs(A.n * 4 - Math.PI * 90 * 90) / (Math.PI * 90 * 90) < 0.08, A ? (A.n * 4) + ' px against ' + Math.round(Math.PI * 8100) : '');
check('the wet tank is found, and drawn as water', !!B && B.blue > 0.9, B ? 'blue share ' + B.blue.toFixed(2) : 'missing');
check('bare ground without an outline is left out', !at(350, 800));
check('outlined ground without an embankment is left out', !at(750, 800));
check('the stream is left out', !at(600, 600 + Math.round(20 * Math.sin(10))));

// ---- geometry helpers ----
const toLL = O.homography(C, [[77.5, 13.0], [77.75, 13.0], [77.5, 12.75], [77.75, 12.75]]);
const mid = toLL(600, 600);
check('sheet centre maps to the centre of its box', Math.abs(mid[0] - 77.625) < 1e-4 && Math.abs(mid[1] - 12.875) < 1e-4, mid.map(v => v.toFixed(5)).join(', '));
const outline = O.simplify(O.trace(found.lab, maps.w, maps.h, A.id, A.first), 1.2);
check('outline is traced and simplified', outline.length >= 8 && outline.length < 60, outline.length + ' points');
const sq = [[12.9, 77.6], [12.9, 77.61], [12.91, 77.61], [12.91, 77.6]];
check('point inside a ring', O.inRing(sq, 12.905, 77.605) && !O.inRing(sq, 12.92, 77.605));
check('distance to a ring edge', Math.abs(O.edgeDist(sq, 12.905, 77.62) - 0.01 * 108500) < 1, O.edgeDist(sq, 12.905, 77.62).toFixed(1) + ' m');
check('median', O.median([3, 1, 2]) === 2 && O.median([4, 1, 3, 2]) === 2.5);

// ---- the compact text form survives a round trip ----
const pk = O.pack([{id: 'T001', sheet: 'H9', group: 1, ha: 12.34, drawnWater: 0.5, sat: 0.1, satLost: 0.2, osm: 0.3, now: 0.35, name: 'Test, Lake', ring: sq}]);
const B64 = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz-_', val = s => [...s].reduce((v, ch) => v * 64 + B64.indexOf(ch), 0);
const body = pk.text.split(',')[10];
let la = val(body.slice(0, 3)), lo = val(body.slice(3, 6)); const back = [[la, lo]];
for (let i = 6; i < body.length; i += 4) { la += val(body.slice(i, i + 2)) - 2048; lo += val(body.slice(i + 2, i + 4)) - 2048; back.push([la, lo]); }
check('packed outline decodes to the same points', back.every((p, i) => Math.abs(p[0] / 1e5 + 12.5 - sq[i][0]) < 1e-5 && Math.abs(p[1] / 1e5 + 77.2 - sq[i][1]) < 1e-5));

// ---- hand-traced lakes get the same water-today check ----
const plot = [[12.9, 77.6], [12.9, 77.601], [12.901, 77.601], [12.901, 77.6]];
const half = {polys: [{r: [[12.8995, 77.5995], [12.8995, 77.6005], [12.9015, 77.6005], [12.9015, 77.5995]], la0: 12.8995, la1: 12.9015, lo0: 77.5995, lo1: 77.6005, name: 'Half Lake'}]};
const jd = O.judge(plot, () => 0, half);
check('a plot half inside a mapped lake reads as half water', Math.abs(jd.osm - 0.5) < 0.03 && Math.abs(jd.now - 0.5) < 0.03 && jd.name === 'Half Lake', 'osm ' + jd.osm + ', now ' + jd.now);
check('its area comes out in hectares', Math.abs(jd.ha - 1.2) < 0.01, jd.ha.toFixed(3));
check('with no water anywhere it reads as gone', O.judge(plot, () => 0, {polys: []}).now === 0);
check('every hand-traced lake has a name, a sheet and a closed outline of its own', O.HAND.every(h => h.printed && O.SHEETS.some(s => s.id === h.sheet) && h.ring.length >= 4));

console.log(failed ? failed + ' check(s) failed' : 'all checks passed');
process.exit(failed ? 1 : 0);
