/* Rebuild the 1914-15 lake layer in a browser.

   Reads six Survey of India one-inch sheets straight out of the Zenodo archive (only those
   six, by byte range), finds every tank drawn on them, places the outlines on today's map
   and checks each one against present-day water. Used by tools/oldlakes.html, and needs
   tools/measure.js for the satellite water tiles.

   How a tank is recognised on these sheets: its bed is left as unprinted paper (or printed
   blue where it held water at survey time), it is closed in by a black outline, and one side
   is a heavier embankment line. Fields around it carry a yellow tint. */
(function (root) {
  'use strict';
  const M = root.Measure;
  const RECORD = 'https://zenodo.org/api/records/18140156';

  // Frame corners (NW, NE, SW, SE) read off each scan by eye, in scan pixels. refineCorners()
  // then snaps each one to the centre of the printed frame line.
  const SHEETS = [
    {id: 'H9', file: '57 H]09 Bangalore District (1915) c.jpg', year: 1915, w: 77.50, e: 77.75, s: 12.75, n: 13.00, corners: [[847, 632], [5923, 672], [805, 5774], [5880, 5817]]},
    {id: 'G12', file: '57 G]12 Bangalore District (1914) c.jpg', year: 1914, w: 77.50, e: 77.75, s: 13.00, n: 13.25, corners: [[423, 556], [5499, 553], [426, 5701], [5493, 5696]]},
    {id: 'H13', file: '57 H]13 Salem District (1914) c.jpg', year: 1914, w: 77.75, e: 78.00, s: 12.75, n: 13.00, corners: [[484, 652], [5561, 632], [504, 5807], [5579, 5790]]},
    {id: 'H5', file: '57 H]05 Bangalore District (1914).jpg', year: 1914, w: 77.25, e: 77.50, s: 12.75, n: 13.00, corners: [[255, 516], [5286, 498], [265, 5632], [5287, 5627]]},
    {id: 'G8', file: '57 G]08 Bangalore District (1914).jpg', year: 1914, w: 77.25, e: 77.50, s: 13.00, n: 13.25, corners: [[296, 440], [5309, 432], [287, 5550], [5304, 5555]]},
    {id: 'G16', file: '57 G]16 Bangalore District (1914).jpg', year: 1914, w: 77.75, e: 78.00, s: 13.00, n: 13.25, corners: [[287, 513], [5302, 500], [295, 5644], [5307, 5630]]}
  ];

  // All sizes below are in cells of 2 x 2 scan pixels (about 10.7 m on the ground).
  const P = {
    blueD: 25, blueG: 6,          // water blue: B-R and G-R above these, after balancing to paper white
    greenD: 10, greenB: 12,       // tree green: G-R and G-B above these
    light: 160,                   // darkest channel of unprinted paper
    minCells: 44, maxCells: 60000,   // keep shapes from 0.5 ha to about 690 ha
    minDry: 88,                   // a shape with no water printed on it must be at least 1 ha
    reach: 4,                     // how far from a shape's edge to look for its outline
    encl: 0.8,                    // share of the edge that must have a black line beside it
    bund: 0.12,                   // share of the edge that must have an embankment beside it
    green: 0.6,                   // reject shapes whose edge is mostly tree stipple
    red: 0.3,                     // or mostly the red of streets and buildings,
    band: 0.3,                    // or the orange ribbon printed along administrative boundaries
    blue: 0.25,                   // shapes at least this blue are kept whatever their outline,
    blueBed: 0.10, bedEncl: 0.75, // and so is a mostly outlined bed with some water printed in it
    dense: 22,                    // ink pixels in an 8 x 8 pixel window that make a line "heavy" (a plain outline gives about 16)
    bundLen: 10, bundMax: 160,    // an embankment is a heavy line 10 to 160 cells long (a railway runs for thousands),
    bundThin: 7,                  // thin for its length,
    bundOne: 0.6,                 // and mostly one connected stroke (a place name is many separate letters)
    smallWet: 440,                // printed water under 5 ha must look like a pond, not a piece of stream:
    wetEncl: 0.5, wetRound: 0.25, // half its edge outlined in black, and filling a quarter of its bounding circle
    simplify: 1.2                 // outline simplification tolerance
  };

  async function openArchive() {
    const rec = await (await fetch(RECORD)).json();
    const f = rec.files.find(x => x.key.endsWith('.zip'));
    const url = f.links.self, size = f.size;
    const range = async (a, b) => {
      const r = await fetch(url, {headers: {Range: 'bytes=' + a + '-' + b}});
      if (r.status !== 206) throw new Error('the archive did not return a byte range (' + r.status + ')');
      return r;
    };
    const tail = new Uint8Array(await (await range(size - 70000, size - 1)).arrayBuffer());
    let p = tail.length - 22;
    while (p >= 0 && !(tail[p] === 0x50 && tail[p + 1] === 0x4b && tail[p + 2] === 5 && tail[p + 3] === 6)) p--;
    if (p < 0) throw new Error('zip directory not found');
    const dv = new DataView(tail.buffer), cdSize = dv.getUint32(p + 12, true), cdOff = dv.getUint32(p + 16, true);
    const cd = new Uint8Array(await (await range(cdOff, cdOff + cdSize - 1)).arrayBuffer());
    const cv = new DataView(cd.buffer), td = new TextDecoder(), entries = [];
    for (let q = 0; q < cd.length - 46 && cv.getUint32(q, true) === 0x02014b50;) {
      const nl = cv.getUint16(q + 28, true), el = cv.getUint16(q + 30, true), cl = cv.getUint16(q + 32, true);
      entries.push({name: td.decode(cd.subarray(q + 46, q + 46 + nl)), method: cv.getUint16(q + 10, true),
        csize: cv.getUint32(q + 20, true), off: cv.getUint32(q + 42, true)});
      q += 46 + nl + el + cl;
    }
    return {entries, range, licence: rec.metadata.license && rec.metadata.license.id, title: rec.metadata.title, doi: rec.doi};
  }

  // One sheet out of the archive, as a decoded picture
  async function loadBitmap(zip, sheet) {
    const e = zip.entries.find(x => !x.name.startsWith('__MACOSX') && x.name.endsWith(sheet.file));
    if (!e) throw new Error('sheet not in the archive: ' + sheet.file);
    const lh = new DataView(await (await zip.range(e.off, e.off + 29)).arrayBuffer());
    const start = e.off + 30 + lh.getUint16(26, true) + lh.getUint16(28, true);
    let body = (await zip.range(start, start + e.csize - 1)).body;
    if (e.method === 8) body = body.pipeThrough(new DecompressionStream('deflate-raw'));
    const blob = await new Response(body).blob();
    return createImageBitmap(new Blob([blob], {type: 'image/jpeg'}));
  }
  // The same, with its pixels laid out for measuring
  async function loadSheet(zip, sheet) {
    const bmp = await loadBitmap(zip, sheet);
    const c = new OffscreenCanvas(bmp.width, bmp.height), g = c.getContext('2d', {willReadFrequently: true});
    g.drawImage(bmp, 0, 0);
    return {bmp, w: bmp.width, h: bmp.height, data: g.getImageData(0, 0, bmp.width, bmp.height).data};
  }

  // Snap each hand-read corner to the darkest line within 12 pixels, measured along the
  // 90 pixels of frame that run from the corner into the map.
  function refineCorners(img, guess) {
    const D = img.data, W = img.w, R = 12;
    const lum = (x, y) => { const k = (y * W + x) * 4; return D[k] + D[k + 1] + D[k + 2]; };
    return guess.map(([gx, gy], i) => {
      const south = i >= 2, east = i % 2 === 1;
      const line = vertical => {
        const v = [];
        for (let a = -R; a <= R; a++) {
          let s = 0;
          for (let t = 20; t < 110; t++) s += vertical ? lum(gx + a, gy + (south ? -t : t)) : lum(gx + (east ? -t : t), gy + a);
          v.push(s / 90);
        }
        const mx = Math.max(...v), mn = Math.min(...v), k = v.indexOf(mn);
        let num = 0, den = 0;
        for (let j = Math.max(0, k - 2); j <= Math.min(v.length - 1, k + 2); j++) {
          const wt = Math.max(0, mx - v[j] - (mx - mn) * 0.4);
          num += wt * j; den += wt;
        }
        return num / den - R;
      };
      return [gx + line(true), gy + line(false)];
    });
  }

  // The same snap, reading only a small window round each corner (for showing a sheet, not measuring it)
  function cornersOf(bmp, guess) {
    const c = new OffscreenCanvas(260, 260), g = c.getContext('2d', {willReadFrequently: true}), mid = [[130, 130], [130, 130], [130, 130], [130, 130]];
    return guess.map((p, i) => {
      g.fillStyle = '#fff'; g.fillRect(0, 0, 260, 260);
      g.drawImage(bmp, p[0] - 130, p[1] - 130, 260, 260, 0, 0, 260, 260);
      const r = refineCorners({data: g.getImageData(0, 0, 260, 260).data, w: 260}, mid)[i];
      return [p[0] - 130 + r[0], p[1] - 130 + r[1]];
    });
  }
  // Straighten a sheet: its four frame corners go to the corners of an n x n picture, north up.
  // Two triangles, each moved by its own affine transform, so all four corners land exactly.
  // box = [west, north, east, south] as fractions of the sheet, to cut out just one part of it.
  async function rectify(bmp, C, n, box) {
    const [u0, v0, u1, v1] = box || [0, 0, 1, 1], ox = -u0 * n, oy = -v0 * n;
    const c = new OffscreenCanvas(Math.max(1, Math.round((u1 - u0) * n)), Math.max(1, Math.round((v1 - v0) * n))), g = c.getContext('2d'), [NW, NE, SW, SE] = C;
    g.imageSmoothingQuality = 'high';
    const place = (a, b, d, A, B, Dd, clip) => {
      const u0 = b[0] - a[0], u1 = b[1] - a[1], v0 = d[0] - a[0], v1 = d[1] - a[1], det = u0 * v1 - v0 * u1;
      const m11 = ((B[0] - A[0]) * v1 - (Dd[0] - A[0]) * u1) / det, m12 = ((Dd[0] - A[0]) * u0 - (B[0] - A[0]) * v0) / det;
      const m21 = ((B[1] - A[1]) * v1 - (Dd[1] - A[1]) * u1) / det, m22 = ((Dd[1] - A[1]) * u0 - (B[1] - A[1]) * v0) / det;
      g.save();
      if (clip) { g.beginPath(); g.moveTo(A[0], A[1]); g.lineTo(B[0], B[1]); g.lineTo(Dd[0], Dd[1]); g.closePath(); g.clip(); }
      g.setTransform(m11, m21, m12, m22, A[0] - m11 * a[0] - m12 * a[1], A[1] - m21 * a[0] - m22 * a[1]);
      g.drawImage(bmp, 0, 0);
      g.restore();
    };
    place(NW, NE, SW, [ox, oy], [ox + n, oy], [ox, oy + n], false);
    place(NE, SE, SW, [ox + n, oy], [ox + n, oy + n], [ox, oy + n], true);
    return URL.createObjectURL(await c.convertToBlob({type: 'image/jpeg', quality: 0.86}));
  }

  // Projective map from four scan corners to four (lon, lat) corners
  function homography(src, dst) {
    const A = [], b = [];
    for (let i = 0; i < 4; i++) {
      const [x, y] = src[i], [u, v] = dst[i];
      A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]); b.push(u);
      A.push([0, 0, 0, x, y, 1, -v * x, -v * y]); b.push(v);
    }
    for (let i = 0; i < 8; i++) {
      let p = i;
      for (let r = i + 1; r < 8; r++) if (Math.abs(A[r][i]) > Math.abs(A[p][i])) p = r;
      [A[i], A[p]] = [A[p], A[i]]; [b[i], b[p]] = [b[p], b[i]];
      for (let r = i + 1; r < 8; r++) {
        const f = A[r][i] / A[i][i];
        for (let c = i; c < 8; c++) A[r][c] -= f * A[i][c];
        b[r] -= f * b[i];
      }
    }
    const h = new Array(8);
    for (let i = 7; i >= 0; i--) {
      let s = b[i];
      for (let c = i + 1; c < 8; c++) s -= A[i][c] * h[c];
      h[i] = s / A[i][i];
    }
    return (x, y) => { const d = h[6] * x + h[7] * y + 1; return [(h[0] * x + h[1] * y + h[2]) / d, (h[3] * x + h[4] * y + h[5]) / d]; };
  }

  // Binary dilation by a (2r+1) square, as two running-count passes
  function dilate(src, w, h, r) {
    const tmp = new Uint8Array(w * h), out = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) {
      let c = 0;
      const o = y * w;
      for (let x = 0; x < Math.min(r, w); x++) c += src[o + x];
      for (let x = 0; x < w; x++) {
        if (x + r < w) c += src[o + x + r];
        if (x - r - 1 >= 0) c -= src[o + x - r - 1];
        tmp[o + x] = c > 0 ? 1 : 0;
      }
    }
    for (let x = 0; x < w; x++) {
      let c = 0;
      for (let y = 0; y < Math.min(r, h); y++) c += tmp[y * w + x];
      for (let y = 0; y < h; y++) {
        if (y + r < h) c += tmp[(y + r) * w + x];
        if (y - r - 1 >= 0) c -= tmp[(y - r - 1) * w + x];
        out[y * w + x] = c > 0 ? 1 : 0;
      }
    }
    return out;
  }
  function erode(src, w, h, r) {
    const inv = new Uint8Array(w * h);
    for (let i = 0; i < inv.length; i++) inv[i] = src[i] ? 0 : 1;
    const d = dilate(inv, w, h, r);
    for (let i = 0; i < d.length; i++) d[i] = d[i] ? 0 : 1;
    return d;
  }
  // Connected shapes of a binary grid. conn is 4 or 8. Returns labels (1-based) and a list.
  function label(mask, w, h, conn) {
    const lab = new Int32Array(w * h), st = new Int32Array(w * h), list = [];
    for (let p0 = 0; p0 < w * h; p0++) {
      if (!mask[p0] || lab[p0]) continue;
      const id = list.length + 1;
      let sp = 0, n = 0, sx = 0, sy = 0, x0 = w, x1 = 0, y0 = h, y1 = 0;
      st[sp++] = p0; lab[p0] = id;
      while (sp) {
        const p = st[--sp], x = p % w, y = (p - x) / w;
        n++; sx += x; sy += y;
        if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
        for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
          if (!i && !j) continue;
          if (conn === 4 && i && j) continue;
          const xx = x + i, yy = y + j;
          if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
          const q = yy * w + xx;
          if (mask[q] && !lab[q]) { lab[q] = id; st[sp++] = q; }
        }
      }
      list.push({id, n, cx: sx / n, cy: sy / n, x0, x1, y0, y1, first: p0});
    }
    return {lab, list};
  }

  // Sort every scan pixel into paper, water blue, black ink or tree green, then summarise
  // in cells of 2 x 2 pixels.
  function classify(img, C) {
    const D = img.data, W = img.w, H = img.h, w = W >> 1, h = H >> 1, [NW, NE, SW, SE] = C;
    const xL = y => NW[0] + (SW[0] - NW[0]) * (y - NW[1]) / (SW[1] - NW[1]);
    const xR = y => NE[0] + (SE[0] - NE[0]) * (y - NE[1]) / (SE[1] - NE[1]);
    const yT = x => NW[1] + (NE[1] - NW[1]) * (x - NW[0]) / (NE[0] - NW[0]);
    const yB = x => SW[1] + (SE[1] - SW[1]) * (x - SW[0]) / (SE[0] - SW[0]);

    // Paper colour: the commonest light colour in the blank margin just left of the frame.
    const hr = new Int32Array(256), hg = new Int32Array(256), hb = new Int32Array(256);
    for (let y = Math.round(NW[1]) + 300; y < SW[1] - 300; y += 2) {
      const x1 = Math.round(xL(y)) - 12;
      for (let x = x1 - 78; x < x1; x++) {
        const k = (y * W + x) * 4;
        if (Math.min(D[k], D[k + 1], D[k + 2]) < 150) continue;
        hr[D[k]]++; hg[D[k + 1]]++; hb[D[k + 2]]++;
      }
    }
    const mode = a => { let b = 0; for (let i = 1; i < 256; i++) if (a[i] > a[b]) b = i; return b; };
    const paper = [mode(hr), mode(hg), mode(hb)];
    const lut = paper.map(pc => { const t = new Uint8ClampedArray(256); for (let i = 0; i < 256; i++) t[i] = Math.round(i * 235 / pc); return t; });
    const [LR, LG, LB] = lut;

    // Unprinted paper against the yellow field tint: find the dip between the two in R-B.
    const h2 = new Int32Array(64);
    for (let y = Math.round(Math.max(NW[1], NE[1])) + 50; y < Math.min(SW[1], SE[1]) - 50; y += 3)
      for (let x = Math.round(Math.max(NW[0], SW[0])) + 50; x < Math.min(NE[0], SE[0]) - 50; x += 3) {
        const k = (y * W + x) * 4, r = LR[D[k]], g = LG[D[k + 1]], b = LB[D[k + 2]];
        if (Math.min(r, g, b) < P.light) continue;
        const v = r - b + 8;
        if (v >= 0 && v < 64) h2[v]++;
      }
    let cut = 18, best = Infinity;
    for (let v = 12; v <= 30; v++) { const s = h2[v - 1] + h2[v] + h2[v + 1]; if (s < best) { best = s; cut = v; } }
    const T = cut - 8;

    const cand = new Uint8Array(w * h), blue = new Uint8Array(w * h), ink = new Uint8Array(w * h), green = new Uint8Array(w * h), red = new Uint8Array(w * h), orange = new Uint8Array(w * h), inkN = new Uint8Array(w * h);
    for (let cy = 0; cy < h; cy++) {
      const y = cy * 2, a = xL(y), b2 = xR(y);
      for (let cx = 0; cx < w; cx++) {
        const x = cx * 2, p = cy * w + cx;
        const inside = x > a + 3 && x < b2 - 3 && y > yT(x) + 3 && y < yB(x) - 3;
        if (!inside) { if (x > a - 8 && x < b2 + 8 && y > yT(x) - 8 && y < yB(x) + 8) ink[p] = 1; continue; }   // the frame counts as outline
        let nb = 0, nw = 0, ni = 0, ng = 0, nr = 0, no = 0;
        for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) {
          const k = ((y + j) * W + x + i) * 4, r = LR[D[k]], g = LG[D[k + 1]], bl = LB[D[k + 2]];
          const mn = Math.min(r, g, bl), mx = Math.max(r, g, bl);
          if (bl - r > P.blueD && g - r > P.blueG) nb++;
          else if (mn > P.light && r - bl < T) nw++;
          else if (r + g + bl < 340 && mx - mn < 80 && r - bl < 50 && g - r < 12) ni++;
          else if (g - r > P.greenD && g - bl > P.greenB) ng++;
          else if (r - g > 40 && r - bl > 30) nr++;
          else if (r > 200 && r - bl > 90 && g - bl > 45) no++;
        }
        if (nb + nw >= 3) cand[p] = 1;
        if (nb >= 2) blue[p] = 1;
        if (ni >= 1) ink[p] = 1;
        inkN[p] = ni;
        if (ng >= 2) green[p] = 1;
        if (nr >= 2) red[p] = 1;
        if (no >= 2) orange[p] = 1;
      }
    }
    // Blue shapes without the thin blue stream lines, used to line the sheet up with satellite water
    const blueOpen = dilate(erode(erode(dilate(blue, w, h, 1), w, h, 1), w, h, 2), w, h, 2);
    return {w, h, cand, blue, blueOpen, ink, inkN, green, red, orange, paper, T};
  }

  // Pick out the tanks among the pale shapes
  function findTanks(m) {
    const {w, h, cand, blue, ink, inkN, green, red, orange} = m;
    const open = dilate(erode(cand, w, h, 1), w, h, 1);
    for (let i = 0; i < open.length; i++) open[i] &= cand[i];
    const first = label(open, w, h, 4), L = first.lab;

    // Embankments are drawn as a heavy line, usually with a comb of short ticks. Count ink
    // pixels in the 8 x 8 pixel window around each cell; long thin runs of heavy ink are
    // embankments (lettering makes short fat blobs instead).
    const S = new Int32Array((w + 1) * (h + 1));
    for (let y = 0; y < h; y++) {
      let row = 0;
      for (let x = 0; x < w; x++) { row += inkN[y * w + x]; S[(y + 1) * (w + 1) + x + 1] = S[y * (w + 1) + x + 1] + row; }
    }
    const heavy = new Uint8Array(w * h);
    for (let y = 2; y < h - 2; y++) for (let x = 2; x < w - 2; x++) {
      const c = S[(y + 2) * (w + 1) + x + 2] - S[(y - 2) * (w + 1) + x + 2] - S[(y + 2) * (w + 1) + x - 2] + S[(y - 2) * (w + 1) + x - 2];
      if (c >= P.dense) heavy[y * w + x] = 1;
    }
    const bands = label(heavy, w, h, 8), isBund = new Uint8Array(bands.list.length + 1);
    const strokes = label(ink, w, h, 8).lab, tally = new Map(), inkIn = new Int32Array(bands.list.length + 1), top = new Int32Array(bands.list.length + 1);
    for (let i = 0; i < heavy.length; i++) {
      const b = bands.lab[i];
      if (!b || !strokes[i]) continue;
      inkIn[b]++;
      const k = b * 4194304 + strokes[i] % 4194304, v = (tally.get(k) || 0) + 1;
      tally.set(k, v);
      if (v > top[b]) top[b] = v;
    }
    for (const c of bands.list) {
      const len = Math.hypot(c.x1 - c.x0 + 1, c.y1 - c.y0 + 1);
      if (len >= P.bundLen && len <= P.bundMax && c.n <= len * P.bundThin && top[c.id] >= P.bundOne * inkIn[c.id]) isBund[c.id] = 1;
    }
    const bund = new Uint8Array(w * h);
    for (let i = 0; i < bund.length; i++) if (isBund[bands.lab[i]]) bund[i] = 1;

    const inkNear = dilate(ink, w, h, P.reach), bundNear = dilate(bund, w, h, P.reach), greenNear = dilate(green, w, h, 2), redNear = dilate(red, w, h, 2), orangeNear = dilate(orange, w, h, 3);
    const stat = new Float64Array((first.list.length + 1) * 8);   // edge, ink, bund, green, blue, -, red, orange
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      const p = y * w + x, id = L[p];
      if (!id) continue;
      if (blue[p]) stat[id * 8 + 4]++;
      if (L[p - 1] === id && L[p + 1] === id && L[p - w] === id && L[p + w] === id) continue;
      stat[id * 8]++; stat[id * 8 + 1] += inkNear[p]; stat[id * 8 + 2] += bundNear[p]; stat[id * 8 + 3] += greenNear[p]; stat[id * 8 + 6] += redNear[p]; stat[id * 8 + 7] += orangeNear[p];
    }
    const keep = new Uint8Array(first.list.length + 1);
    for (const c of first.list) {
      const e = stat[c.id * 8] || 1;
      c.encl = stat[c.id * 8 + 1] / e; c.bund = stat[c.id * 8 + 2] / e; c.green = stat[c.id * 8 + 3] / e; c.red = stat[c.id * 8 + 6] / e; c.band = stat[c.id * 8 + 7] / e;
      c.blue = stat[c.id * 8 + 4] / c.n;
      if (c.n < P.minCells || c.n > P.maxCells) continue;
      const dry = c.n >= P.minDry && c.encl >= P.encl && c.bund >= P.bund && c.green < P.green && c.red < P.red && c.band < P.band;
      if (c.blue >= P.blue || (c.blue >= P.blueBed && c.encl >= P.bedEncl) || dry) keep[c.id] = 1;
    }
    // Join pieces that a place name or a grid line cut apart, but never across an embankment.
    // Printed water always counts, even where its dry bed ran into other pale ground and was dropped.
    const acc = new Uint8Array(w * h);
    for (let i = 0; i < acc.length; i++) if (keep[L[i]] || m.blueOpen[i]) acc[i] = 1;
    const closed = erode(dilate(acc, w, h, 2), w, h, 2);
    for (let i = 0; i < acc.length; i++) if (!acc[i] && closed[i] && !bund[i]) acc[i] = 1;
    const fin = label(acc, w, h, 8), F = fin.lab;
    const nb = new Int32Array(fin.list.length + 1), edge = new Int32Array(fin.list.length + 1), lined = new Int32Array(fin.list.length + 1);
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      const p = y * w + x, id = F[p];
      if (!id) continue;
      if (blue[p]) nb[id]++;
      if (F[p - 1] === id && F[p + 1] === id && F[p - w] === id && F[p + w] === id) continue;
      edge[id]++; lined[id] += inkNear[p];
    }
    const tanks = fin.list.filter(c => {
      if (c.n < P.minCells) return false;
      c.blue = nb[c.id] / c.n;
      const round = c.n / (Math.PI * (Math.hypot(c.x1 - c.x0 + 1, c.y1 - c.y0 + 1) / 2) ** 2);
      return !(c.n < P.smallWet && c.blue >= P.blue && (lined[c.id] < P.wetEncl * edge[c.id] || round < P.wetRound));
    });
    return {lab: fin.lab, tanks, candidates: first, bund, heavy, keep};
  }

  // Outer boundary of one labelled shape, as cell coordinates (Moore neighbour tracing)
  function trace(lab, w, h, id, start) {
    const DIR = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];
    const sx = start % w, sy = (start - sx) / w, pts = [[sx, sy]];
    const fg = (x, y) => x >= 0 && y >= 0 && x < w && y < h && lab[y * w + x] === id;
    let bx = sx, by = sy, back = 4;
    for (let guard = 0; guard < 400000; guard++) {
      let moved = false;
      for (let k = 1; k <= 8; k++) {
        const d = (back + k) % 8, qx = bx + DIR[d][0], qy = by + DIR[d][1];
        if (!fg(qx, qy)) continue;
        const pv = DIR[(d + 7) % 8], vx = pv[0] - DIR[d][0], vy = pv[1] - DIR[d][1];
        back = DIR.findIndex(e => e[0] === vx && e[1] === vy);
        bx = qx; by = qy; moved = true; break;
      }
      if (!moved || (bx === sx && by === sy)) break;
      pts.push([bx, by]);
    }
    return pts;
  }
  function simplify(pts, eps) {
    if (pts.length < 4) return pts;
    const keep = new Uint8Array(pts.length), st = [[0, pts.length - 1]];
    keep[0] = keep[pts.length - 1] = 1;
    while (st.length) {
      const [a, b] = st.pop(), ax = pts[a][0], ay = pts[a][1], dx = pts[b][0] - ax, dy = pts[b][1] - ay, len = Math.hypot(dx, dy) || 1;
      let md = 0, mi = -1;
      for (let i = a + 1; i < b; i++) {
        const d = Math.abs((pts[i][0] - ax) * dy - (pts[i][1] - ay) * dx) / len;
        if (d > md) { md = d; mi = i; }
      }
      if (md > eps) { keep[mi] = 1; st.push([a, mi], [mi, b]); }
    }
    return pts.filter((_, i) => keep[i]);
  }

  const gpx = (lat, lon) => {
    const n = 256 * 2 ** M.Z, r = lat * Math.PI / 180;
    return [(lon + 180) / 360 * n, (1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * n];
  };
  // Satellite water classes (JRC transitions) for a box, as one lookup function
  async function waterGrid(boxes) {
    const tiles = new Map(), R = M.tileReader(M.WATER_URL), jobs = [];
    for (const b of boxes) {
      const a = gpx(b.n, b.w), c = gpx(b.s, b.e);
      for (let ty = Math.floor(a[1] / 256); ty <= Math.floor(c[1] / 256); ty++)
        for (let tx = Math.floor(a[0] / 256); tx <= Math.floor(c[0] / 256); tx++) {
          const k = tx + '/' + ty;
          if (tiles.has(k)) continue;
          tiles.set(k, null);
          jobs.push(R.get(tx, ty).then(t => { const cls = new Uint8Array(65536); for (let i = 0; i < 65536; i++) cls[i] = M.waterClass(t, i * 4); tiles.set(k, cls); }));
        }
    }
    await Promise.all(jobs);
    return (gx, gy) => {
      const tx = Math.floor(gx / 256), ty = Math.floor(gy / 256), t = tiles.get(tx + '/' + ty);
      return t ? t[(Math.floor(gy) - ty * 256) * 256 + Math.floor(gx) - tx * 256] : 0;
    };
  }

  // Slide the sheet's blue water over the satellite record and report the offset (metres east,
  // north) where most of it lands on water. Old sheets sit on the Everest datum, about
  // 130 m east and 155 m south of where GPS coordinates put the same spot.
  function fitShift(m, toLonLat, cls) {
    const cells = [];
    for (let cy = 0; cy < m.h; cy += 2) for (let cx = 0; cx < m.w; cx += 2) if (m.blueOpen[cy * m.w + cx]) {
      const [lon, lat] = toLonLat(cx * 2 + 1, cy * 2 + 1), g = gpx(lat, lon);
      cells.push(g[0], g[1]);
    }
    const score = (dx, dy) => { let s = 0; const ox = dx / M.MPP, oy = -dy / M.MPP; for (let i = 0; i < cells.length; i += 2) if (cls(cells[i] + ox, cells[i + 1] + oy)) s++; return s; };
    let best = [-1, 0, 0];
    for (let dy = -500; dy <= 500; dy += 20) for (let dx = -500; dx <= 500; dx += 20) { const s = score(dx, dy); if (s > best[0]) best = [s, dx, dy]; }
    const [, cx0, cy0] = best;
    for (let dy = cy0 - 20; dy <= cy0 + 20; dy += 10) for (let dx = cx0 - 20; dx <= cx0 + 20; dx += 10) { const s = score(dx, dy); if (s > best[0]) best = [s, dx, dy]; }
    return {east: best[1], north: best[2], hit: best[0], unshifted: score(0, 0), cells: cells.length / 2};
  }

  const median = a => { const s = a.slice().sort((x, y) => x - y), n = s.length; return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2; };

  // Present-day water bodies from OpenStreetMap, as rings of [lat, lon]
  async function osmWater(box) {
    const bb = '(' + [box.s, box.w, box.n, box.e].join(',') + ')';
    const q = '[out:json][timeout:90];(way["natural"="water"]' + bb + ';relation["natural"="water"]' + bb + ';way["landuse"="reservoir"]' + bb + ';);out geom;';
    const skip = new Set(['river', 'stream', 'canal', 'drain', 'ditch', 'wastewater', 'fountain', 'pool', 'swimming_pool', 'moat', 'reflecting_pool', 'stream_pool', 'lock', 'fish_pass']);
    let raw = null, from = '';
    // The public Overpass servers are often busy, so go round the mirrors a few times.
    for (let round = 0; round < 4 && !raw; round++) {
      if (round) await new Promise(r => setTimeout(r, 8000));
      for (const ep of ['https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter', 'https://overpass.kumi.systems/api/interpreter']) {
        try {
          const body = new URLSearchParams(); body.set('data', q);
          const t = (await (await fetch(ep, {method: 'POST', body, signal: AbortSignal.timeout(100000)})).text()).trim();
          if (t[0] !== '{') continue;
          raw = JSON.parse(t); from = ep.split('/')[2]; break;
        } catch (e) { /* try the next mirror */ }
      }
    }
    if (!raw) throw new Error('no OpenStreetMap server answered; try again in a few minutes');
    const stitch = ways => {
      const segs = ways.map(g => g.map(p => [p.lat, p.lon])), rings = [];
      while (segs.length) {
        let cur = segs.pop(), grew = true;
        const shut = () => cur[0][0] === cur[cur.length - 1][0] && cur[0][1] === cur[cur.length - 1][1];
        while (grew && !shut()) {
          grew = false;
          for (let i = 0; i < segs.length; i++) {
            const s = segs[i], e = cur[cur.length - 1];
            if (s[0][0] === e[0] && s[0][1] === e[1]) { cur = cur.concat(s.slice(1)); segs.splice(i, 1); grew = true; break; }
            if (s[s.length - 1][0] === e[0] && s[s.length - 1][1] === e[1]) { cur = cur.concat(s.slice().reverse().slice(1)); segs.splice(i, 1); grew = true; break; }
          }
        }
        rings.push(cur);
      }
      return rings;
    };
    const polys = [];
    for (const e of raw.elements) {
      const t = e.tags || {};
      if (skip.has(t.water)) continue;
      let rings = [];
      if (e.type === 'way' && e.geometry) rings = [e.geometry.map(p => [p.lat, p.lon])];
      else if (e.type === 'relation') rings = stitch((e.members || []).filter(mm => mm.type === 'way' && mm.role !== 'inner' && mm.geometry).map(mm => mm.geometry));
      for (const r of rings) {
        if (r.length < 4) continue;
        let a = 0, la0 = 90, la1 = -90, lo0 = 180, lo1 = -180;
        for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
          a += r[j][1] * 108500 * r[i][0] * 110620 - r[i][1] * 108500 * r[j][0] * 110620;
          if (r[i][0] < la0) la0 = r[i][0]; if (r[i][0] > la1) la1 = r[i][0]; if (r[i][1] < lo0) lo0 = r[i][1]; if (r[i][1] > lo1) lo1 = r[i][1];
        }
        if (Math.abs(a / 2) < 1000) continue;
        polys.push({r, la0, la1, lo0, lo1, name: t.name || ''});
      }
    }
    return {polys, from, stamp: raw.osm3s && raw.osm3s.timestamp_osm_base};
  }
  const inRing = (r, lat, lon) => {
    let ins = false;
    for (let i = 0, j = r.length - 1; i < r.length; j = i++)
      if ((r[i][0] > lat) !== (r[j][0] > lat) && lon < (r[j][1] - r[i][1]) * (lat - r[i][0]) / (r[j][0] - r[i][0]) + r[i][1]) ins = !ins;
    return ins;
  };
  // distance in metres from a point to a ring's edge
  const edgeDist = (r, lat, lon) => {
    let best = Infinity;
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      const ax = (r[j][1] - lon) * 108500, ay = (r[j][0] - lat) * 110620, dx = (r[i][1] - r[j][1]) * 108500, dy = (r[i][0] - r[j][0]) * 110620;
      const t = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / (dx * dx + dy * dy || 1)));
      best = Math.min(best, Math.hypot(ax + t * dx, ay + t * dy));
    }
    return best;
  };

  // Shapes the rules let through that turned out, on looking at each one on the sheet, not to
  // be tanks: bare hill tops, compounds, strips beside railways, plantations. Listed by centre
  // point (latitude, longitude after the datum shift) and matched within 60 m.
  const NOT_TANKS = [
    [13.1306, 77.5778], [13.1305, 77.5868], [13.1261, 77.6036], [13.1248, 77.5780], [13.1049, 77.6463], [13.1027, 77.6129], [13.0945, 77.5707], [13.0923, 77.6110],
    [13.0921, 77.5973], [13.0907, 77.5953], [13.0722, 77.4981], [13.0712, 77.5001], [13.0697, 77.5231], [13.0676, 77.5022], [13.0611, 77.5369], [13.0610, 77.5075],
    [13.0577, 77.5190], [13.0552, 77.5098], [13.0539, 77.5317], [13.0526, 77.5467], [13.0525, 77.5127], [13.0497, 77.5164], [13.0447, 77.5226], [13.0431, 77.5068],
    [13.0416, 77.5276], [13.0411, 77.5299], [13.0308, 77.5701], [13.0270, 77.7130], [13.0263, 77.7041], [13.0222, 77.5761], [13.0187, 77.5268], [13.0154, 77.5255],
    [13.0131, 77.5769], [13.0130, 77.5594], [13.0107, 77.5605], [13.0100, 77.6046], [13.0093, 77.5682], [13.0088, 77.5307], [13.0087, 77.5621], [13.0082, 77.5085],
    [13.0081, 77.6071], [13.0068, 77.5736], [13.0065, 77.5626], [13.0064, 77.5930], [13.0038, 77.6019], [13.0019, 77.6104], [13.0007, 77.4897], [12.9998, 77.5282],
    [12.9981, 77.5358], [12.9979, 77.7518], [12.9967, 77.4820], [12.9966, 77.6771], [12.9948, 77.7322], [12.9938, 77.7529], [12.9932, 77.6287], [12.9924, 77.5329],
    [12.9921, 77.5221], [12.9910, 77.5961], [12.9910, 77.6254], [12.9880, 77.5711], [12.9850, 77.5005], [12.9847, 77.5206], [12.9844, 77.5689], [12.9811, 77.5013],
    [12.9809, 77.4743], [12.9805, 77.5928], [12.9798, 77.5870], [12.9790, 77.5886], [12.9712, 77.5106], [12.9686, 77.5210], [12.9652, 77.5466], [12.9632, 77.5468],
    [12.9608, 77.5961], [12.9593, 77.7035], [12.9585, 77.5213], [12.9564, 77.5195], [12.9534, 77.6801], [12.9530, 77.7173], [12.9500, 77.4980], [12.9492, 77.5297],
    [12.9469, 77.5251], [12.9469, 77.4969], [12.9468, 77.5580], [12.9460, 77.4943], [12.9439, 77.6369], [12.9431, 77.7618], [12.9429, 77.4853], [12.9410, 77.4860],
    [12.9372, 77.6370], [12.9335, 77.5133], [12.9321, 77.4953], [12.9245, 77.5567], [12.9187, 77.5456], [12.9187, 77.5311], [12.9186, 77.5397], [12.9176, 77.5562],
    [12.9172, 77.6981], [12.9159, 77.7199], [12.9153, 77.6737], [12.9127, 77.4950], [12.9084, 77.5421], [12.9067, 77.4692], [12.9043, 77.4655], [12.8996, 77.5183],
    [12.8964, 77.5069], [12.8914, 77.5283], [12.8825, 77.6652], [12.8824, 77.5184], [12.8804, 77.5213], [12.8795, 77.5637], [12.8752, 77.5164], [12.8733, 77.5193],
    [12.8729, 77.5155], [12.8670, 77.5163], [12.8559, 77.6073], [12.8404, 77.5763], [13.1471, 77.5789], [13.1415, 77.5708], [13.1178, 77.5453], [13.1169, 77.5347],
    [13.1108, 77.6633], [13.1103, 77.5364], [13.1075, 77.5364], [13.1017, 77.5364], [13.1009, 77.5392], [13.0900, 77.6665], [13.0885, 77.4840], [13.0882, 77.6564],
    [13.0755, 77.6829], [13.0692, 77.6835], [13.0673, 77.6840], [13.0445, 77.4760], [12.9954, 77.7924], [12.9944, 77.4602], [12.9443, 77.4599], [12.9099, 77.7611],
    [12.9092, 77.4552], [12.9035, 77.4435], [12.8908, 77.4528], [12.8884, 77.4546], [12.8818, 77.4663], [12.8778, 77.4727], [12.8646, 77.5150], [12.8518, 77.4959],
    [12.8382, 77.5168], [12.8381, 77.5364], [12.8338, 77.5794], [12.8338, 77.5717], [12.8335, 77.5607], [12.8331, 77.5301], [12.8324, 77.5815], [12.8289, 77.5571],
    [12.8286, 77.5586], [12.8285, 77.5837], [12.8255, 77.5835], [12.8178, 77.6000],
    // printed in blue but a stretch of stream, a well or a numeral rather than a tank
    [13.0800, 77.4959], [13.0747, 77.4982], [12.9854, 77.5195], [12.9521, 77.5504], [12.8481, 77.6030], [12.9647, 77.5634], [12.9969, 77.7600], [12.9638, 77.7690],
    [12.9318, 77.6806], [12.9504, 77.7520], [12.9916, 77.7721], [13.0232, 77.5533], [13.0769, 77.5223], [12.9746, 77.7819], [12.9112, 77.4817], [12.9649, 77.7872],
    [12.9414, 77.5144], [13.0677, 77.5315], [12.9709, 77.5184], [12.9967, 77.7785], [12.9459, 77.5303], [12.9622, 77.7814], [12.9692, 77.5176], [12.9332, 77.5107],
    [13.0351, 77.5367], [12.9386, 77.5134], [12.9222, 77.5402], [12.9856, 77.7795], [13.0311, 77.5427], [12.8795, 77.4635], [13.0649, 77.5339], [12.9619, 77.7936],
    [12.9597, 77.5128], [12.9995, 77.7791], [12.9622, 77.5169], [12.9886, 77.7795], [12.9732, 77.7730], [12.9235, 77.4801], [12.9965, 77.5244], [12.9155, 77.4776],
    [12.9204, 77.4951], [12.9903, 77.7747], [12.9070, 77.4860], [12.9575, 77.7527], [12.9271, 77.5043], [12.9598, 77.7602], [12.9763, 77.5184], [12.9988, 77.7695]
  ];

  /* Put the six sheets together.
     parts: [{sheet, corners, maps, found}] from classify() and findTanks()
     city:  ring of [lat, lon]; tanks further than marginM outside it are dropped
     Returns lakes with outlines in today's coordinates and how much of each is water now. */
  async function assemble(parts, city, marginM, say, osmReady) {
    say = say || (() => {});
    const cls = await waterGrid(parts.map(p => p.sheet));
    for (const p of parts) {
      const S = p.sheet;
      p.toLonLat = homography(p.corners, [[S.w, S.n], [S.e, S.n], [S.w, S.s], [S.e, S.s]]);
      p.fit = fitShift(p.maps, p.toLonLat, cls);
    }
    const shift = {east: median(parts.map(p => p.fit.east)), north: median(parts.map(p => p.fit.north))};
    say('datum shift ' + shift.east + ' m east, ' + shift.north + ' m north');
    const dLat = shift.north / 110620, dLon = shift.east / 108500;
    let la0 = 90, la1 = -90, lo0 = 180, lo1 = -180;
    for (const q of city) { if (q[0] < la0) la0 = q[0]; if (q[0] > la1) la1 = q[0]; if (q[1] < lo0) lo0 = q[1]; if (q[1] > lo1) lo1 = q[1]; }
    const pad = (marginM + 500) / 108000;
    const osm = osmReady || await osmWater({s: +(la0 - pad).toFixed(3), n: +(la1 + pad).toFixed(3), w: +(lo0 - pad).toFixed(3), e: +(lo1 + pad).toFixed(3)});
    say('OpenStreetMap water: ' + osm.polys.length + ' shapes from ' + osm.from);

    const lakes = [];
    for (const p of parts) {
      const {w, h} = p.maps, lab = p.found.lab, ll = (px, py) => { const [lon, lat] = p.toLonLat(px, py); return [lat + dLat, lon + dLon]; };
      const idx = new Int32Array(p.found.tanks.reduce((mx, t) => Math.max(mx, t.id), 0) + 1).fill(-1), mine = [];
      for (const t of p.found.tanks) {
        const c = ll(t.cx * 2 + 1, t.cy * 2 + 1);
        if (!(inRing(city, c[0], c[1]) || edgeDist(city, c[0], c[1]) <= marginM)) continue;
        if (NOT_TANKS.some(q => Math.hypot((q[0] - c[0]) * 110620, (q[1] - c[1]) * 108500) < 60)) continue;
        const a = ll(t.cx * 2, t.cy * 2), b = ll(t.cx * 2 + 2, t.cy * 2), d = ll(t.cx * 2, t.cy * 2 + 2);
        const cell = Math.abs((b[1] - a[1]) * 108500 * (d[0] - a[0]) * 110620 - (d[1] - a[1]) * 108500 * (b[0] - a[0]) * 110620);
        const ring = simplify(trace(lab, w, h, t.id, t.first), P.simplify).map(([x, y]) => ll(x * 2 + 1, y * 2 + 1));
        let b0 = 90, b1 = -90, c0 = 180, c1 = -180;
        for (const q of ring) { if (q[0] < b0) b0 = q[0]; if (q[0] > b1) b1 = q[0]; if (q[1] < c0) c0 = q[1]; if (q[1] > c1) c1 = q[1]; }
        const near = osm.polys.filter(o => o.la1 >= b0 && o.la0 <= b1 && o.lo1 >= c0 && o.lo0 <= c1);
        idx[t.id] = mine.length;
        mine.push({sheet: p.sheet.id, year: p.sheet.year, lat: c[0], lon: c[1], ha: t.n * cell / 1e4, drawnWater: t.blue, ring, near, scan: t,
          step: t.n > 400 ? 2 : 1, n: 0, sat: 0, satLost: 0, osm: 0, now: 0, hits: new Map()});
      }
      for (let cy = 0; cy < h; cy++) for (let cx = 0; cx < w; cx++) {
        const id = lab[cy * w + cx];
        if (!id) continue;
        const k = idx[id];
        if (!(k >= 0)) continue;
        const L = mine[k];
        if (cx % L.step || cy % L.step) continue;
        const [lat, lon] = ll(cx * 2 + 1, cy * 2 + 1), g = gpx(lat, lon), c = cls(g[0], g[1]);
        const sat = M.CURRENT.has(c);
        let o = null;
        for (const q of L.near) if (lat >= q.la0 && lat <= q.la1 && lon >= q.lo0 && lon <= q.lo1 && inRing(q.r, lat, lon)) { o = q; break; }
        L.n++;
        if (sat) L.sat++; else if (M.LOST.has(c)) L.satLost++;
        if (o) { L.osm++; if (o.name) L.hits.set(o.name, (L.hits.get(o.name) || 0) + 1); }
        if (sat || o) L.now++;
      }
      for (const L of mine) {
        let name = '', best = 0;
        for (const [k, v] of L.hits) if (v > best) { best = v; name = k; }
        lakes.push({sheet: L.sheet, year: L.year, lat: L.lat, lon: L.lon, ha: L.ha, drawnWater: L.drawnWater, ring: L.ring, scan: L.scan,
          sat: L.sat / L.n, satLost: L.satLost / L.n, osm: L.osm / L.n, now: L.now / L.n, name: best >= 0.05 * L.n ? name : ''});
      }
      say(p.sheet.id + ': ' + mine.length + ' tanks in or near the city');
    }
    // The same tank can sit on two sheets; give the halves one group number.
    const grp = lakes.map((_, i) => i), find = i => { while (grp[i] !== i) i = grp[i] = grp[grp[i]]; return i; };
    for (let i = 0; i < lakes.length; i++) for (let j = i + 1; j < lakes.length; j++) {
      const A = lakes[i], B = lakes[j];
      if (A.sheet === B.sheet || Math.abs(A.lat - B.lat) > 0.03 || Math.abs(A.lon - B.lon) > 0.03) continue;
      let near = false;
      for (const q of A.ring) if (edgeDist(B.ring, q[0], q[1]) < 45) { near = true; break; }
      if (!near) for (const q of B.ring) if (edgeDist(A.ring, q[0], q[1]) < 45) { near = true; break; }
      if (near) grp[find(i)] = find(j);
    }
    lakes.forEach((L, i) => { L.group = find(i); });
    lakes.sort((a, b) => b.lat - a.lat || a.lon - b.lon);
    const renum = new Map();
    lakes.forEach((L, i) => { L.id = 'T' + String(i + 1).padStart(3, '0'); });
    lakes.forEach(L => { if (!renum.has(L.group)) renum.set(L.group, renum.size + 1); L.group = renum.get(L.group); });
    return {lakes, shift, fits: parts.map(p => Object.assign({sheet: p.sheet.id}, p.fit)), osm: {from: osm.from, stamp: osm.stamp, shapes: osm.polys.length}, osmData: osm};
  }

  const B64 = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz-_';
  const b64 = (v, n) => { let o = ''; for (let i = n - 1; i >= 0; i--) o += B64[Math.floor(v / 64 ** i) % 64]; return o; };
  // One line per tank, compact enough to copy by hand: fields, then the outline as a start
  // point (3+3 characters, 1e-5 degrees from 12.5 N, 77.2 E) and steps (2+2 characters each).
  function pack(lakes) {
    const pct = v => Math.round(v * 100), lines = [];
    for (const L of lakes) {
      const q = L.ring.map(p => [Math.round((p[0] - 12.5) * 1e5), Math.round((p[1] - 77.2) * 1e5)]);
      let body = b64(q[0][0], 3) + b64(q[0][1], 3), px = q[0][0], py = q[0][1];
      for (let i = 1; i < q.length; i++) {
        let dx = q[i][0] - px, dy = q[i][1] - py;
        const parts = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) / 2000));
        for (let k = 1; k <= parts; k++) {
          const tx = Math.round(dx * k / parts) - Math.round(dx * (k - 1) / parts), ty = Math.round(dy * k / parts) - Math.round(dy * (k - 1) / parts);
          body += b64(tx + 2048, 2) + b64(ty + 2048, 2);
        }
        px = q[i][0]; py = q[i][1];
      }
      const line = [L.id, L.sheet, L.group, Math.round(L.ha * 10), pct(L.drawnWater), pct(L.sat), pct(L.satLost), pct(L.osm), pct(L.now), L.name.replace(/[,;|]/g, ' '), body].join(',');
      let ck = 0;
      for (let i = 0; i < line.length; i++) ck = (ck * 31 + line.charCodeAt(i)) % 4096;
      lines.push(line + ',' + b64(ck, 2));
    }
    const text = lines.join('\n');
    let hash = 7;
    for (let i = 0; i < text.length; i++) hash = (hash * 31 + text.charCodeAt(i)) % 2147483647;
    return {text, hash, lines: lines.length};
  }
  function geojson(res) {
    const r5 = v => Math.round(v * 1e5) / 1e5;
    return {type: 'FeatureCollection',
      properties: {source: 'Survey of India one-inch sheets 57 G/8, G/12, G/16, H/5, H/9, H/13 (1914-15), from Zenodo record 18140156 (CC BY 4.0)',
        today: 'OpenStreetMap water bodies (ODbL) as of ' + res.osm.stamp + ' and JRC Global Surface Water 1984-2021',
        datum_shift_m: res.shift},
      features: res.lakes.map(L => ({type: 'Feature',
        properties: {id: L.id, sheet: L.sheet, sheet_year: L.year, group: L.group, area_ha: Math.round(L.ha * 10) / 10, drawn_as_water: Math.round(L.drawnWater * 100) / 100,
          water_now: Math.round(L.now * 100) / 100, water_now_osm: Math.round(L.osm * 100) / 100, water_now_satellite: Math.round(L.sat * 100) / 100,
          lost_since_1984_satellite: Math.round(L.satLost * 100) / 100, name_today: L.name, lat: r5(L.lat), lon: r5(L.lon)},
        geometry: {type: 'Polygon', coordinates: [L.ring.concat([L.ring[0]]).map(p => [r5(p[1]), r5(p[0])])]}}))};
  }

  // Lakes the sheet names in print that the rules cannot see, traced by hand on the same scan.
  // Rings are [latitude, longitude] after the datum shift. Kept apart from the machine-read
  // file so it stays clear which outlines a person drew.
  const HAND = [
    {id: 'H01', printed: 'Shule Tank', sheet: 'H9', year: 1915,
      note: 'Only the water printed on the sheet is traced, about a third of a hectare, too small for the rules. Its dry bed is not outlined clearly enough to follow.',
      ring: [[12.96783, 77.61208], [12.96797, 77.61225], [12.96798, 77.6125], [12.96786, 77.61271], [12.96766, 77.61275], [12.96748, 77.61261], [12.96741, 77.61236], [12.96751, 77.61215]]}
  ];
  // How much of a ring is water today: the same two tests the machine-read lakes get, on a 5 m grid.
  function judge(ring, cls, osm) {
    let la0 = 90, la1 = -90, lo0 = 180, lo1 = -180, A = 0, sy = 0, sx = 0;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const p = ring[i], q = ring[j];
      A += q[1] * 108500 * p[0] * 110620 - p[1] * 108500 * q[0] * 110620;
      la0 = Math.min(la0, p[0]); la1 = Math.max(la1, p[0]); lo0 = Math.min(lo0, p[1]); lo1 = Math.max(lo1, p[1]); sy += p[0]; sx += p[1];
    }
    const near = osm.polys.filter(o => o.la1 >= la0 && o.lo1 >= lo0 && o.la0 <= la1 && o.lo0 <= lo1), hits = new Map();
    let n = 0, sat = 0, satLost = 0, inOsm = 0, now = 0;
    for (let lat = la0; lat <= la1; lat += 5 / 110620) for (let lon = lo0; lon <= lo1; lon += 5 / 108500) {
      if (!inRing(ring, lat, lon)) continue;
      const g = gpx(lat, lon), c = cls(g[0], g[1]), s = M.CURRENT.has(c);
      let o = null;
      for (const q of near) if (inRing(q.r, lat, lon)) { o = q; break; }
      n++;
      if (s) sat++; else if (M.LOST.has(c)) satLost++;
      if (o) { inOsm++; if (o.name) hits.set(o.name, (hits.get(o.name) || 0) + 1); }
      if (s || o) now++;
    }
    let name = '', best = 0;
    for (const [k, v] of hits) if (v > best) { best = v; name = k; }
    const f = v => Math.round(v / Math.max(1, n) * 100) / 100;
    return {ha: Math.abs(A) / 2 / 1e4, lat: sy / ring.length, lon: sx / ring.length, n, sat: f(sat), satLost: f(satLost), osm: f(inOsm), now: f(now), name: best >= 0.05 * n ? name : ''};
  }
  // The hand-traced lakes as their own small file.
  async function hand(log, osmReady) {
    log = log || (() => {});
    const r5 = v => Math.round(v * 1e5) / 1e5, pad = 0.005;
    let s = 90, n = -90, w = 180, e = -180;
    for (const h of HAND) for (const p of h.ring) { s = Math.min(s, p[0]); n = Math.max(n, p[0]); w = Math.min(w, p[1]); e = Math.max(e, p[1]); }
    const box = {s: +(s - pad).toFixed(3), n: +(n + pad).toFixed(3), w: +(w - pad).toFixed(3), e: +(e + pad).toFixed(3)};
    const cls = await waterGrid([box]), osm = osmReady || await osmWater(box);
    log('OpenStreetMap water near the hand-traced lakes: ' + osm.polys.length + ' shapes from ' + osm.from);
    const gj = {type: 'FeatureCollection',
      properties: {source: 'Traced by hand on Survey of India one-inch sheets (1914-15) from Zenodo record 18140156 (CC BY 4.0): lakes the sheet names in print that the rules in oldlakes.js cannot see',
        today: 'OpenStreetMap water bodies (ODbL) as of ' + osm.stamp + ' and JRC Global Surface Water 1984-2021'},
      features: HAND.map((h, i) => {
        const j = judge(h.ring, cls, osm);
        return {type: 'Feature',
          properties: {id: h.id, sheet: h.sheet, sheet_year: h.year, group: 9001 + i, area_ha: Math.round(j.ha * 10) / 10, drawn_as_water: 1, water_now: j.now, water_now_osm: j.osm,
            water_now_satellite: j.sat, lost_since_1984_satellite: j.satLost, name_today: j.name, lat: r5(j.lat), lon: r5(j.lon), traced: 'by hand', printed_name: h.printed, note: h.note},
          geometry: {type: 'Polygon', coordinates: [h.ring.concat([h.ring[0]]).map(p => [r5(p[1]), r5(p[0])])]}};
      })};
    const text = JSON.stringify(gj).replace('"features":[', '"features":[\n').replace(/\},\{"type":"Feature"/g, '},\n{"type":"Feature"').replace(/\]\}$/, '\n]}') + '\n';
    const digest = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))].map(b => b.toString(16).padStart(2, '0')).join('');
    return {text, digest, lakes: gj.features.length};
  }

  // The whole job: six sheets in, one lake file out.
  async function build(city, log) {
    log('Reading the archive index');
    const zip = await openArchive(), parts = [];
    for (const sheet of SHEETS) {
      log('Sheet ' + sheet.id + ' (' + sheet.year + '): downloading');
      const img = await loadSheet(zip, sheet);
      const corners = refineCorners(img, sheet.corners), maps = classify(img, corners), found = findTanks(maps);
      img.bmp.close(); img.data = null;
      parts.push({sheet, corners, maps: {w: maps.w, h: maps.h, blueOpen: maps.blueOpen}, found: {lab: found.lab, tanks: found.tanks}});
      log('  ' + found.tanks.length + ' tanks on the whole sheet');
      await new Promise(r => setTimeout(r, 30));
    }
    log('Checking against satellite water and OpenStreetMap');
    const res = await assemble(parts, city, 2200, s => log('  ' + s));
    const text = JSON.stringify(geojson(res)).replace('"features":[', '"features":[\n').replace(/\},\{"type":"Feature"/g, '},\n{"type":"Feature"').replace(/\]\}$/, '\n]}') + '\n';
    const digest = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))].map(b => b.toString(16).padStart(2, '0')).join('');
    return {res, text, digest, pack: pack(res.lakes)};
  }

  root.OldLakes = {RECORD, SHEETS, P, NOT_TANKS, build, assemble, pack, geojson, openArchive, loadBitmap, loadSheet, refineCorners, cornersOf, rectify, homography, dilate, erode, label, classify, findTanks,
    trace, simplify, gpx, waterGrid, fitShift, median, osmWater, inRing, edgeDist, HAND, judge, hand};
})(typeof window !== 'undefined' ? window : globalThis);
