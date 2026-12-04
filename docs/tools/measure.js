/* Shared measuring code: the same steps as scripts/03_sample_points.py, in JavaScript.
   Used by tools/measure.html (to rebuild the dataset in a browser) and by the map's
   "check a place" reading. Every arithmetic step matches the Python version, so both
   give identical numbers from identical tiles (tests/test_measure.py checks this). */
(function (root) {
  const Z = 13;            // tile zoom used for every measurement
  const MPP = 18.62;       // metres per pixel at zoom 13 at Bengaluru's latitude
  const NEAR_M = 150, CAP_M = 2000;
  const RADII = [150, 250, 500, 1000];
  // JRC "transitions" palette, classes 1..10
  const PAL = [[0,0,221],[34,177,76],[209,45,62],[153,217,234],[181,230,29],[230,161,170],[255,127,39],[255,201,14],[127,127,127],[195,195,195]];
  const LOST = new Set([3, 6]), CURRENT = new Set([1, 2, 4, 5, 7, 8]);

  function mulberry32(a) {
    return function () {
      a |= 0; a = a + 0x6D2B79F5 | 0;
      let t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  function globalPx(lat, lon) {
    const n = 256 * 2 ** Z, r = lat * Math.PI / 180;
    return [Math.floor((lon + 180) / 360 * n), Math.floor((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * n)];
  }
  // poly: [[lon, lat], ...]
  function inPolygon(poly, x, y) {
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const xi = poly[i][0], yi = poly[i][1], xj = poly[j][0], yj = poly[j][1];
      if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  }
  function randomInPolygon(poly, n, seed) {
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const p of poly) { if (p[0] < x0) x0 = p[0]; if (p[0] > x1) x1 = p[0]; if (p[1] < y0) y0 = p[1]; if (p[1] > y1) y1 = p[1]; }
    const rnd = mulberry32(seed), out = [];
    while (out.length < n) {
      const lon = x0 + rnd() * (x1 - x0), lat = y0 + rnd() * (y1 - y0);
      if (inPolygon(poly, lon, lat)) out.push([lat, lon]);
    }
    return out;
  }
  // k control points per spot, 300 to 1500 m away, in the same neighbourhood
  function matchedControls(spots, k, seed) {
    const rnd = mulberry32(seed), out = [];
    for (const [lat0, lon0] of spots) {
      let made = 0;
      while (made < k) {
        const dx = (rnd() * 2 - 1) * 1500, dy = (rnd() * 2 - 1) * 1500, r2 = dx * dx + dy * dy;
        if (r2 < 90000 || r2 > 2250000) continue;
        out.push([lat0 + dy / 111320, lon0 + dx / 108480]); made++;
      }
    }
    return out;
  }
  function waterClass(w, i) {
    if (w[i + 3] === 0) return 0;
    let best = 0, bd = Infinity;
    for (let k = 0; k < 10; k++) {
      const p = PAL[k], d = (p[0] - w[i]) ** 2 + (p[1] - w[i + 1]) ** 2 + (p[2] - w[i + 2]) ** 2;
      if (d < bd) { bd = d; best = k + 1; }
    }
    return best;
  }
  const elevAt = (e, i) => e[i] * 256 + e[i + 1] + e[i + 2] / 256 - 32768;
  const r10 = v => Math.floor(v * 10 + 0.5) / 10;

  // W and E are tile readers with window(cx, cy, r) -> RGBA array of a (2r+1) square
  async function measureWater(lat, lon, W) {
    const [cx, cy] = globalPx(lat, lon);
    const R = Math.ceil(CAP_M / MPP), n = 2 * R + 1, w = await W.window(cx, cy, R);
    const near2 = (NEAR_M / MPP) ** 2, cap2 = (CAP_M / MPP) ** 2;
    let ever = 0, lost = 0, best = -1;
    for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
      const d2 = dx * dx + dy * dy;
      if (d2 > cap2) continue;
      const c = waterClass(w, ((dy + R) * n + dx + R) * 4);
      if (!c) continue;
      if (best < 0 || d2 < best) best = d2;
      if (d2 <= near2) { ever = 1; if (LOST.has(c)) lost = 1; }
    }
    return {
      ever_water: ever, lost_water: lost,
      dist_to_water_m: best < 0 ? CAP_M : Math.min(CAP_M, Math.floor(Math.sqrt(best) * MPP + 0.5)),
      on_current_water: CURRENT.has(waterClass(w, (R * n + R) * 4)) ? 1 : 0
    };
  }
  async function measureTerrain(lat, lon, E) {
    const [cx, cy] = globalPx(lat, lon);
    const R = Math.ceil(1000 / MPP), n = 2 * R + 1, e = await E.window(cx, cy, R);
    const lim = RADII.map(r => (r / MPP) ** 2), sum = [0, 0, 0, 0], cnt = [0, 0, 0, 0];
    for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
      const d2 = dx * dx + dy * dy;
      if (d2 > lim[3]) continue;
      const v = elevAt(e, ((dy + R) * n + dx + R) * 4);
      for (let k = 0; k < 4; k++) if (d2 <= lim[k]) { sum[k] += v; cnt[k]++; }
    }
    const c0 = elevAt(e, (R * n + R) * 4);
    return {
      elev_m: r10(c0),
      rel_250: r10(c0 - sum[1] / cnt[1]), rel_500: r10(c0 - sum[2] / cnt[2]), rel_1000: r10(c0 - sum[3] / cnt[3]),
      smooth_150_1000: r10(sum[0] / cnt[0] - sum[3] / cnt[3])
    };
  }

  // Browser tile reader: fetches PNG tiles and hands back raw pixels
  function tileReader(urlFn) {
    const cache = new Map();
    const get = (tx, ty) => {
      const k = tx + '/' + ty;
      if (!cache.has(k)) cache.set(k, (async () => {
        const r = await fetch(urlFn(tx, ty));
        if (r.status === 404 || r.status === 403) return new Uint8ClampedArray(262144);
        if (!r.ok) throw new Error('tile ' + k + ' failed: ' + r.status);
        const bmp = await createImageBitmap(await r.blob(), {colorSpaceConversion: 'none', premultiplyAlpha: 'none'});
        const c = new OffscreenCanvas(256, 256), g = c.getContext('2d', {willReadFrequently: true});
        g.drawImage(bmp, 0, 0);
        return g.getImageData(0, 0, 256, 256).data;
      })());
      return cache.get(k);
    };
    return {
      get,
      async window(cx, cy, r) {
        const n = 2 * r + 1, out = new Uint8ClampedArray(n * n * 4);
        const x0 = cx - r, y0 = cy - r, x1 = cx + r, y1 = cy + r;
        for (let ty = Math.floor(y0 / 256); ty <= Math.floor(y1 / 256); ty++)
          for (let tx = Math.floor(x0 / 256); tx <= Math.floor(x1 / 256); tx++) {
            const t = await get(tx, ty);
            const gx0 = Math.max(x0, tx * 256), gx1 = Math.min(x1, tx * 256 + 255);
            for (let gy = Math.max(y0, ty * 256); gy <= Math.min(y1, ty * 256 + 255); gy++) {
              const s = ((gy - ty * 256) * 256 + gx0 - tx * 256) * 4;
              out.set(t.subarray(s, s + (gx1 - gx0 + 1) * 4), ((gy - y0) * n + gx0 - x0) * 4);
            }
          }
        return out;
      }
    };
  }
  const WATER_URL = (x, y) => `https://storage.googleapis.com/global-surface-water/tiles2021/transitions/${Z}/${x}/${y}.png`;
  const ELEV_URL = (x, y) => `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${Z}/${x}/${y}.png`;

  root.Measure = {Z, MPP, PAL, LOST, CURRENT, mulberry32, globalPx, inPolygon, randomInPolygon, matchedControls,
    waterClass, elevAt, r10, measureWater, measureTerrain, tileReader, WATER_URL, ELEV_URL};
})(typeof window !== 'undefined' ? window : globalThis);
