// Bengaluru's lost lakes: everything the map page does. Data comes from data/data.js,
// the measuring code from tools/measure.js and the 1915 map reader from tools/oldlakes.js.
{
  const D = window.DATA, M = window.Measure, R = D.results;
  const $ = id => document.getElementById(id);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const probe = document.createElement('i'); probe.style.display = 'none'; document.body.appendChild(probe);
  const css = n => { probe.style.color = `var(${n})`; return getComputedStyle(probe).color; };
  const rgb = n => (css(n).match(/[\d.]+/g) || [0, 0, 0]).slice(0, 3).map(Number);
  const isDark = () => document.documentElement.dataset.theme === 'dark' ||
    (!document.documentElement.dataset.theme && matchMedia('(prefers-color-scheme: dark)').matches);
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const narrow = () => innerWidth <= 760;
  const p0 = x => Math.floor(x + 0.5);
  const minus = s => String(s).replace('-', '−');
  const height = (v, what) => v === 0 ? `level with ${what}` : `${Math.abs(v).toFixed(1)} m ${v < 0 ? 'below' : 'above'} ${what}`;
  const metres = m => m < 1000 ? p0(m) + ' m' : (m / 1000).toFixed(1) + ' km';
  const km = (a, b, c, d) => { const r = Math.PI / 180, h = Math.sin((c - a) * r / 2) ** 2 + Math.cos(a * r) * Math.cos(c * r) * Math.sin((d - b) * r / 2) ** 2; return 12742 * Math.asin(Math.sqrt(h)); };

  // ---------- numbers in the text come straight from the analysis ----------
  const get = (o, path) => path.split('.').reduce((a, k) => a?.[k], o);
  for (const el of document.querySelectorAll('[data-n]')) {
    const v = get(R, el.dataset.n) ?? get(D, el.dataset.n); if (v == null) continue;
    const f = el.dataset.f;
    el.textContent = f === 'pct' ? p0(v) + '%' : f === 'm' ? p0(v) + ' m' : f === 'x1' ? v.toFixed(1) : f === 'x2' ? v.toFixed(2) : p0(v);
  }
  {
    const T = R.tanks, fates = [['gone', 'Gone'], ['shrunk', 'Shrunk'], ['still', 'Still there']];
    $('fate').innerHTML = fates.map(([k]) => `<i class="${k}" style="flex:${T[k].n}"></i>`).join('');
    $('fates').innerHTML = fates.map(([k, label]) => `<div><b>${T[k].n}</b>${label}, ${p0(T[k].ha)} ha</div>`).join('');
    $('fate').setAttribute('aria-label', fates.map(([k, label]) => `${label}: ${T[k].n}`).join(', '));
    $('shift').textContent = `${Math.abs(D.shift.east)} m ${D.shift.east < 0 ? 'west' : 'east'} and ${Math.abs(D.shift.north)} m ${D.shift.north < 0 ? 'south' : 'north'}`;
  }

  // ---------- map ----------
  const cityB = L.latLngBounds(D.city);
  const map = L.map('map', {zoomControl: false, preferCanvas: true, zoomSnap: 0.25, minZoom: 10, maxZoom: 17,
    maxBounds: cityB.pad(3), maxBoundsViscosity: 0.8});
  L.control.zoom({position: 'topright'}).addTo(map);
  for (const [name, z] of [['old', 240], ['trees', 245], ['wash', 250], ['water', 260], ['labels', 340], ['mask', 350]]) {
    map.createPane(name).style.zIndex = z; map.getPane(name).style.pointerEvents = 'none';
  }
  const esri = p => `https://server.arcgisonline.com/ArcGIS/rest/services/${p}/MapServer/tile/{z}/{y}/{x}`;
  const credit = 'Basemap: Esri, HERE, Garmin, &copy; OpenStreetMap contributors';
  const base = {
    light: L.tileLayer(esri('Canvas/World_Light_Gray_Base'), {maxNativeZoom: 16, maxZoom: 19, attribution: credit}),
    dark: L.tileLayer(esri('Canvas/World_Dark_Gray_Base'), {maxNativeZoom: 16, maxZoom: 19, attribution: credit}),
    sat: L.tileLayer(esri('World_Imagery'), {maxZoom: 19, attribution: 'Imagery: Esri, Maxar, Earthstar Geographics'})
  };
  const names = {
    light: L.tileLayer(esri('Canvas/World_Light_Gray_Reference'), {pane: 'labels', maxNativeZoom: 16, maxZoom: 19}),
    dark: L.tileLayer(esri('Canvas/World_Dark_Gray_Reference'), {pane: 'labels', maxNativeZoom: 16, maxZoom: 19}),
    sat: L.tileLayer(esri('Reference/World_Boundaries_and_Places'), {pane: 'labels', maxZoom: 19})
  };
  let sat = false, baseOn, namesOn;
  const setBase = () => {
    const k = sat ? 'sat' : isDark() ? 'dark' : 'light';
    if (baseOn) { map.removeLayer(baseOn); map.removeLayer(namesOn); }
    baseOn = base[k].addTo(map); namesOn = names[k].addTo(map);
  };
  setBase();

  const imgCache = new Map();
  const loadImg = url => {
    if (!imgCache.has(url)) imgCache.set(url, new Promise((res, rej) => {
      const i = new Image(); i.crossOrigin = 'anonymous'; i.onload = () => res(i); i.onerror = rej; i.src = url;
    }));
    return imgCache.get(url);
  };

  // Water history: the JRC "transitions" tiles, redrawn in this map's three colours
  let waterCol = {};
  const setWaterCol = () => { const s = rgb('--satwater'), l = rgb('--satgone'), c = rgb('--came'); waterCol = {1: s, 2: s, 4: s, 5: s, 7: s, 8: s, 3: l, 6: l, 9: c, 10: c}; };
  setWaterCol();
  const water = new (L.GridLayer.extend({
    createTile(c, done) {
      const t = document.createElement('canvas'); t.width = t.height = 256;
      const z = Math.min(c.z, 13), k = 2 ** (c.z - z), s = 256 / k;
      loadImg(`https://storage.googleapis.com/global-surface-water/tiles2021/transitions/${z}/${Math.floor(c.x / k)}/${Math.floor(c.y / k)}.png`).then(img => {
        const g = t.getContext('2d', {willReadFrequently: true}); g.imageSmoothingEnabled = false;
        g.drawImage(img, (c.x % k) * s, (c.y % k) * s, s, s, 0, 0, 256, 256);
        const d = g.getImageData(0, 0, 256, 256), a = d.data;
        for (let i = 0; i < a.length; i += 4) {
          if (!a[i + 3]) continue;
          const col = waterCol[M.waterClass(a, i)]; a[i] = col[0]; a[i + 1] = col[1]; a[i + 2] = col[2]; a[i + 3] = 255;
        }
        g.putImageData(d, 0, 0); done(null, t);
      }).catch(() => done(null, t));
      return t;
    }
  }))({pane: 'water', maxZoom: 19, attribution: 'Water: EC JRC/Google'});

  // Low ground: for every pixel, the average height within about 60 m minus the average within 1 km.
  // Worked out in the browser at the zoom you are looking at, down to zoom 13 (about 19 m per pixel),
  // which is as fine as the 30 m elevation data underneath goes. Zoomed in past that, each cell is
  // drawn as a crisp square rather than blurred, so the grid you see is the grid that was measured.
  const heights = new Map();
  const heightTile = (z, x, y) => {
    const k = z + '/' + x + '/' + y;
    if (!heights.has(k)) heights.set(k, loadImg(`https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${z}/${x}/${y}.png`).then(img => {
      const c = document.createElement('canvas'); c.width = c.height = 256;
      const g = c.getContext('2d', {willReadFrequently: true}); g.drawImage(img, 0, 0);
      const a = g.getImageData(0, 0, 256, 256).data, h = new Float32Array(65536);
      for (let i = 0; i < 65536; i++) h[i] = a[i * 4] * 256 + a[i * 4 + 1] + a[i * 4 + 2] / 256 - 32768;
      return h;
    }).catch(() => null));
    return heights.get(k);
  };
  const washes = new Map();
  const washTile = (z, x, y) => {
    const key = z + '/' + x + '/' + y;
    if (!washes.has(key)) washes.set(key, (async () => {
      const tiles = await Promise.all([-1, 0, 1].flatMap(dy => [-1, 0, 1].map(dx => heightTile(z, x + dx, y + dy))));
      if (!tiles[4]) return null;
      const N = 768, S = new Float64Array((N + 1) * (N + 1));   // summed-area table over the 3 x 3 tiles
      let fill = 0; for (let i = 0; i < 65536; i += 97) fill += tiles[4][i]; fill /= Math.ceil(65536 / 97);
      for (let gy = 0; gy < N; gy++) {
        const r0 = Math.floor(gy / 256) * 3, o = (gy % 256) * 256;
        let row = 0;
        for (let gx = 0; gx < N; gx++) {
          const src = tiles[r0 + Math.floor(gx / 256)];
          row += src ? src[o + gx % 256] : fill;
          S[(gy + 1) * (N + 1) + gx + 1] = S[gy * (N + 1) + gx + 1] + row;
        }
      }
      const mpp = M.MPP * 2 ** (13 - z), a = Math.max(1, Math.round(60 / mpp)), b = Math.min(250, Math.max(a + 2, Math.round(1000 / mpp)));
      const mean = (x, y, r) => (S[(y + r + 1) * (N + 1) + x + r + 1] - S[(y - r) * (N + 1) + x + r + 1] - S[(y + r + 1) * (N + 1) + x - r] + S[(y - r) * (N + 1) + x - r]) / ((2 * r + 1) ** 2);
      const out = new Uint8ClampedArray(65536);
      for (let py = 0; py < 256; py++) for (let px = 0; px < 256; px++) {
        const v = mean(px + 256, py + 256, a) - mean(px + 256, py + 256, b);
        out[py * 256 + px] = v < -0.8 ? Math.min(1, (-v - 0.8) / 9) ** 0.7 * 150 : 0;
      }
      return out;
    })());
    return washes.get(key);
  };
  const wash = new (L.GridLayer.extend({
    createTile(c, done) {
      const t = document.createElement('canvas'); t.width = t.height = 256;
      const sz = Math.max(10, Math.min(13, c.z)), k = 2 ** (c.z - sz), s = 256 / k;
      washTile(sz, Math.floor(c.x / k), Math.floor(c.y / k)).then(alpha => {
        if (alpha) {
          const src = document.createElement('canvas'); src.width = src.height = 256;
          const g = src.getContext('2d'), d = g.createImageData(256, 256), col = rgb('--spot'), f = isDark() ? 0.8 : 1;
          for (let i = 0; i < 65536; i++) { d.data[i * 4] = col[0]; d.data[i * 4 + 1] = col[1]; d.data[i * 4 + 2] = col[2]; d.data[i * 4 + 3] = alpha[i] * f; }
          g.putImageData(d, 0, 0);
          const out = t.getContext('2d'); out.imageSmoothingEnabled = k < 4; out.imageSmoothingQuality = 'high';
          out.drawImage(src, (c.x % k) * s, (c.y % k) * s, s, s, 0, 0, 256, 256);
        }
        done(null, t);
      }).catch(e => { console.error('low-ground tile failed', e); done(null, t); });
      return t;
    }
  }))({pane: 'wash', maxZoom: 19, attribution: 'Elevation: Mapzen Terrarium'});

  // City limits: dim everything outside, draw the edge
  const maskRenderer = L.svg({pane: 'mask'});
  let mask, edge;
  const drawCity = () => {
    if (mask) { map.removeLayer(mask); map.removeLayer(edge); }
    mask = L.polygon([[[-85, -180], [-85, 180], [85, 180], [85, -180]], D.city], {pane: 'mask', renderer: maskRenderer, interactive: false, stroke: false, fillColor: css('--paper'), fillOpacity: isDark() ? 0.72 : 0.76}).addTo(map);
    edge = L.polygon(D.city, {pane: 'mask', renderer: maskRenderer, interactive: false, fill: false, color: css('--ink'), weight: 2, opacity: 0.7}).addTo(map);
  };
  drawCity();

  // ---------- ground readings (the same code the analysis uses) ----------
  let reader;
  const ground = () => reader || (reader = M.tileReader(M.ELEV_URL));
  async function profileSvg(lat, lon) {
    const [cx, cy] = M.globalPx(lat, lon), half = 27, n = 2 * half + 1;   // 27 px is about 500 m
    const w = await ground().window(cx, cy, half);
    const raw = Array.from({length: n}, (_, i) => M.elevAt(w, (half * n + i) * 4));
    const h = raw.map((v, i) => (raw[Math.max(0, i - 1)] + v + raw[Math.min(n - 1, i + 1)]) / 3);
    const lo = Math.min(...h), hi = Math.max(...h), pad = Math.max(0, (6 - (hi - lo)) / 2);
    const W = 250, H = 58, x = i => i / (n - 1) * W, y = v => 6 + (1 - (v - lo + pad) / (hi - lo + 2 * pad)) * (H - 12);
    const line = h.map((v, i) => (i ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(v).toFixed(1)).join('');
    return `<svg viewBox="0 0 ${W} ${H + 16}" role="img" aria-label="Ground profile from west to east, ${p0(lo)} to ${p0(hi)} metres above sea level">
      <path d="${line}L${W} ${H}L0 ${H}Z" style="fill:var(--spot);opacity:.14"/><path d="${line}" style="fill:none;stroke:var(--spot);stroke-width:2;stroke-linejoin:round"/>
      <line x1="${W / 2}" y1="${y(h[half]) + 6}" x2="${W / 2}" y2="${H}" style="stroke:var(--ink);opacity:.35"/>
      <circle cx="${W / 2}" cy="${y(h[half])}" r="4.5" style="fill:var(--ink);stroke:var(--surface);stroke-width:2"/>
      <text x="0" y="${H + 13}">West</text><text x="${W / 2}" y="${H + 13}" text-anchor="middle">1 km across, ${p0(lo)} to ${p0(hi)} m</text><text x="${W}" y="${H + 13}" text-anchor="end">East</text></svg>`;
  }
  const addProfile = (box, lat, lon) => profileSvg(lat, lon).then(s => { box.innerHTML = s; }).catch(() => { box.textContent = ''; });

  // ---------- flood spots, random points, lost lakes, news ----------
  const spots = D.spots, markers = [], TK = D.tanks;
  const FATE = ['Gone', 'Shrunk', 'Still there'], SINCE = ['gone now', 'shrunk since', 'still there'];
  const tankTitle = t => !t.name ? 'Unnamed lake' : /lake|tank|kere/i.test(t.name) ? t.name : t.name + ' Lake';
  const ha = v => (v < 10 ? v.toFixed(1) : p0(v)) + ' ha';
  const tankLine = s => s.bed >= 0 ? `It sits on the old bed of ${tankTitle(TK[s.bed])}, which is on the ${TK[s.bed].yr} map.` :
    s.tk >= 2000 ? 'There is no lost lake within 2 km.' : `The nearest lost lake is ${metres(s.tk)} away.`;
  const spotR = s => s.severe ? 6.5 : 5;
  const spotLayer = L.layerGroup();
  const halo = L.circleMarker([0, 0], {radius: 12, fill: false, weight: 2.5, interactive: false});
  const tipOpts = off => ({className: 'tip', direction: 'top', offset: [0, off], opacity: 1});
  const side = v => v < 0 ? 'below' : v > 0 ? 'above' : 'level with';
  spots.forEach((s, i) => {
    const mk = L.circleMarker([s.lat, s.lon], {radius: spotR(s), weight: 1.5, fillOpacity: 1});
    mk.bindTooltip(`<b>${esc(s.name)}</b>${esc(height(s.rel, 'the land around it'))}`, tipOpts(-6));
    mk.bindPopup(() => {
      const el = document.createElement('div'); el.className = 'pop';
      el.innerHTML = `<h4>${esc(s.name)}</h4><p class="z">${esc(s.zone)} zone, rated ${s.severe ? 'severe' : 'moderate'} by BBMP</p>
        <div class="big"><span class="num">${Math.abs(s.rel).toFixed(1)} m</span><span>${side(s.rel)} the land within 500 m</span></div>
        <p>The neighbourhood as a whole sits ${esc(height(s.valley, 'the land within 1 km'))}. ${esc(tankLine(s))}</p>
        <div class="prof"></div>${s.note ? `<p class="q">BBMP note: ${esc(s.note)}</p>` : ''}`;
      addProfile(el.querySelector('.prof'), s.lat, s.lon);
      return el;
    }, {maxWidth: 290});
    mk.on('mouseover', () => mark(i, true)).on('mouseout', () => mark(i, false));
    markers.push(mk); spotLayer.addLayer(mk);
  });
  const randLayer = L.layerGroup(D.random.map(r => L.circleMarker([r[0], r[1]], {radius: 2.5, stroke: false, fillOpacity: 0.6, interactive: false})));
  const paint = () => {
    const spot = css('--spot'), rand = css('--rand');
    markers.forEach(m => m.setStyle({fillColor: spot, color: '#fff'}));
    randLayer.eachLayer(m => m.setStyle({fillColor: rand}));
    halo.setStyle({color: css('--ink')});
    const lake = css('--lake'), lost = css('--lost');
    tankShapes.forEach((pg, i) => {
      const t = TK[i], k = t.in ? 1 : 0.4;
      pg.setStyle(t.st === 2 ? {color: lake, fillColor: lake, fillOpacity: 0.5 * k, opacity: k, dashArray: null} :
        t.st === 1 ? {color: lost, fillColor: lake, fillOpacity: 0.28 * k, opacity: k, dashArray: '5 4'} :
          {color: lost, fillColor: lost, fillOpacity: 0.5 * k, opacity: k, dashArray: null});
    });
  };
  // highlight one spot on the map and in whichever chart is showing
  function mark(i, on) {
    document.querySelectorAll(`.chart .d[data-i="${i}"]`).forEach(c => c.classList.toggle('on', on));
    if (on && map.hasLayer(spotLayer)) halo.setLatLng(markers[i].getLatLng()).addTo(map); else map.removeLayer(halo);
  }

  const fmtDate = d => { const [y, m, day] = String(d).split('-'), mon = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][+m - 1]; return day ? `${+day} ${mon} ${y}` : `${mon} ${y}`; };
  // The lakes of 1915, each in the outline the surveyors drew
  const tankLayer = L.layerGroup([], {attribution: 'Lakes: Survey of India 1914-15 via <a href="https://zenodo.org/records/18140156">Old Survey of India Maps</a> (CC BY 4.0)'});
  const spotById = new Map(spots.map((s, i) => [s.id, i]));
  const tankShapes = TK.map(t => {
    const pg = L.polygon(t.r, {weight: 1.5, bubblingMouseEvents: false});
    pg.bindTooltip(`<b>${esc(tankTitle(t))}</b>${FATE[t.st]}${t.now ? ', now ' + esc(t.now) : ''}. ${ha(t.ha)} in ${t.yr}`, {className: 'tip', sticky: true, direction: 'top', offset: [0, -10], opacity: 1});
    pg.bindPopup(() => {
      const ns = spots[spotById.get(t.near[0])];
      return `<div class="pop"><h4>${esc(tankTitle(t))}</h4><p class="z">${FATE[t.st]}${t.now ? ', now ' + esc(t.now) : ''}</p>
        <div class="big"><span class="num">${ha(t.ha)}</span><span>on the ${t.yr} map</span></div>
        <p>${t.w ? t.w + '% of it is still water today.' : 'None of it is water today.'}${t.wet < 25 ? ` Even in ${t.yr} the map shows it as a dry bed behind its embankment.` : ''}</p>
        <p>${t.n150 ? `There ${t.n150 > 1 ? 'are' : 'is'} ${t.n150} BBMP flood spot${t.n150 > 1 ? 's' : ''} within 150 m.` : 'There is no BBMP flood spot within 150 m.'} The nearest is ${esc(ns.name)}, ${t.near[1] ? esc(metres(t.near[1])) + ' from the old shore' : 'right on the old lake bed'}.</p>
        <p class="q">${t.in ? '' : 'This one is outside BBMP limits. '}${t.hand ? `Traced by hand from the ${t.yr} Survey of India map, which shows it as a small pond.` : `Outline taken from the ${t.yr} Survey of India map.`} It should be right to within about 50 m.</p></div>`;
    }, {maxWidth: 290});
    tankLayer.addLayer(pg);
    return pg;
  });
  paint();
  const evLayer = L.layerGroup(), EV = D.events;
  const evMarkers = EV.map((e, i) => L.marker([e.latitude, e.longitude], {icon: L.divIcon({className: 'evicon', html: String(i + 1), iconSize: [26, 26]}), keyboard: false, zIndexOffset: 500})
    .bindTooltip(`<b>${esc(e.event)}</b>${esc(fmtDate(e.date))}`, tipOpts(-14))
    .bindPopup(`<div class="pop"><h4>${esc(e.event)}</h4><p class="z">${esc(e.area)}, ${esc(fmtDate(e.date))}</p><p>${esc(e.what_happened)}.</p>
      <p class="q">Where the pin is: ${esc(e.coord_precision)}. <a href="${esc(e.source)}" target="_blank" rel="noopener">Read the news report</a></p></div>`, {maxWidth: 290})
    .addTo(evLayer));

  // ---------- charts: one dot per flood spot; the grey shape is the spread of random points ----------
  const tip = $('tip');
  function dotChart(svg, o) {
    const W = svg.clientWidth || 340, nb = Math.round((o.hi - o.lo) / o.step), colW = W / nb;
    const per = Math.max(1, Math.floor(colW / 8.5)), pitch = 8.6, top = 34, foot = 22;
    const bin = v => Math.max(0, Math.min(nb - 1, Math.ceil((v - o.lo) / o.step) - 1));
    const cols = Array.from({length: nb}, () => []), exp = new Array(nb).fill(0);
    spots.forEach((s, i) => cols[bin(o.value(s))].push(i));
    o.random.forEach(v => { exp[bin(v)] += spots.length / o.random.length; });
    const rows = Math.max(...cols.map(c => Math.ceil(c.length / per)), ...exp.map(e => Math.ceil(e / per)));
    const y0 = top + rows * pitch, H = y0 + foot, X = v => (v - o.lo) / (o.hi - o.lo) * W;
    let shape = `M0 ${y0}`;
    exp.forEach((e, b) => { const y = (y0 - e / per * pitch).toFixed(1); shape += `L${(b * colW).toFixed(1)} ${y}L${((b + 1) * colW).toFixed(1)} ${y}`; });
    let dots = '';
    cols.forEach((c, b) => c.forEach((i, j) => {
      const cx = b * colW + (colW - per * pitch) / 2 + (j % per + 0.5) * pitch, cy = y0 - (Math.floor(j / per) + 0.5) * pitch;
      dots += `<circle class="d" data-i="${i}" cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="3.6"/>`;
    }));
    const ticks = o.ticks.map(t => `<text x="${X(t).toFixed(1)}" y="${H - 6}" text-anchor="${t === o.lo ? 'start' : t === o.hi ? 'end' : 'middle'}">${esc(o.fmt(t))}</text>`).join('');
    const [a, b] = o.marks.slice().sort((p, q) => p.v - q.v);   // two typical values: label the lower one on its left
    const line = (m, left, y) => `<line x1="${X(m.v).toFixed(1)}" x2="${X(m.v).toFixed(1)}" y1="${y}" y2="${y0}" style="stroke:${m.c};stroke-width:1.5;stroke-dasharray:3 3"/>
      <text class="lab" x="${(X(m.v) + (left ? -5 : 5)).toFixed(1)}" y="${y + 9}" text-anchor="${left ? 'end' : 'start'}">${esc(m.label)}</text>`;
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.style.height = H + 'px';
    svg.innerHTML = `<path d="${shape}L${W} ${y0}Z" style="fill:var(--rand);opacity:.3"/><line x1="0" x2="${W}" y1="${y0}" y2="${y0}" style="stroke:var(--line)"/>
      ${line(a, true, 0)}${line(b, false, 14)}<g>${dots}</g>${ticks}`;
    svg.onpointerover = e => {
      const i = e.target.dataset?.i; if (i == null) return;
      mark(+i, true);
      tip.innerHTML = `<b>${esc(spots[i].name)}</b>${esc(o.tip(spots[i]))}`; tip.hidden = false;
      const r = e.target.getBoundingClientRect();
      tip.style.left = Math.max(8, Math.min(innerWidth - 250, r.left + 12)) + 'px'; tip.style.top = (r.top - tip.offsetHeight - 8) + 'px';
    };
    svg.onpointerout = e => { const i = e.target.dataset?.i; if (i != null) { mark(+i, false); tip.hidden = true; } };
    svg.onclick = e => { const i = e.target.dataset?.i; if (i != null) { tip.hidden = true; goTo([spots[i].lat, spots[i].lon], markers[i], 14); } };
  }
  const charts = {
    1: () => dotChart($('chart-tank'), {lo: 0, hi: 2000, step: 100, value: s => Math.min(s.tk, 1999), random: D.random.map(r => Math.min(r[4], 1999)),
      ticks: [0, 500, 1000, 1500, 2000], fmt: t => t === 0 ? '0' : t === 2000 ? '2 km+' : t >= 1000 ? t / 1000 + ' km' : t + ' m',
      marks: [{v: R.losttank_dist_median.hot, c: 'var(--spot)', label: `Flood spots ${p0(R.losttank_dist_median.hot)} m`}, {v: R.losttank_dist_median.city, c: 'var(--rand)', label: `Random ${p0(R.losttank_dist_median.city)} m`}],
      tip: s => s.bed >= 0 ? 'On the bed of a lost lake' : s.tk >= 2000 ? 'No lost lake within 2 km' : metres(s.tk) + ' from the nearest lost lake'}),
    2: () => dotChart($('chart-rel'), {lo: -16, hi: 16, step: 1, value: s => s.rel, random: D.random.map(r => r[2]),
      ticks: [-16, -8, 0, 8, 16], fmt: t => t === 0 ? 'level' : t === -16 ? '16 m lower' : t === 16 ? '16 m higher' : minus((t > 0 ? '+' : '') + t),
      marks: [{v: R.rel_median.hot, c: 'var(--spot)', label: `Flood spots ${minus(R.rel_median.hot.toFixed(1))} m`}, {v: R.rel_median.city, c: 'var(--rand)', label: `Random ${minus((R.rel_median.city > 0 ? '+' : '') + R.rel_median.city.toFixed(1))} m`}],
      tip: s => height(s.rel, 'the land within 500 m')})
  };

  // ---------- map key, which doubles as layer switches on the last step ----------
  // Tree cover today: ESA WorldCover 2021 (10 m), drawn and counted by Microsoft Planetary Computer's public data service.
  // One WorldCover sheet covers 12 to 15 N, 75 to 78 E, which holds all of Bengaluru.
  const PC = 'https://planetarycomputer.microsoft.com/api/data/v1/item/', WC = 'collection=esa-worldcover&item=ESA_WorldCover_10m_2021_v200_N12E075&assets=map', TREE = '#2f9e6b';
  const trees = L.tileLayer(PC + 'tiles/WebMercatorQuad/{z}/{x}/{y}@1x.png?' + WC + '&colormap=' + encodeURIComponent(JSON.stringify({10: TREE})),
    {pane: 'trees', opacity: 0.8, maxNativeZoom: 14, maxZoom: 19, attribution: 'Tree cover: &copy; ESA WorldCover 2021 (CC BY 4.0) via Microsoft Planetary Computer'});
  async function coverAt(lat, lon) {   // what covers the ground within 500 m: shares of built-up land, trees and water
    const ring = [];
    for (let i = 0; i <= 24; i++) { const a = i / 24 * 2 * Math.PI; ring.push([+(lon + 500 * Math.cos(a) / 108500).toFixed(6), +(lat + 500 * Math.sin(a) / 110620).toFixed(6)]); }
    const r = await fetch(PC + 'statistics?' + WC + '&categorical=true&max_size=256', {method: 'POST', headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({type: 'Feature', properties: {}, geometry: {type: 'Polygon', coordinates: [ring]}})});
    if (!r.ok) throw new Error('cover ' + r.status);
    const st = (await r.json()).properties.statistics, h = st[Object.keys(st)[0]].histogram, tot = h[0].reduce((a, b) => a + b, 0) || 1;
    const share = v => { const i = h[1].findIndex(x => +x === v); return i < 0 ? 0 : h[0][i] / tot * 100; };
    return {built: share(50), trees: share(10), water: share(80)};
  }
  const LAYERS = {
    spots: {layer: spotLayer, rows: [['<span class="dt" style="background:var(--spot);box-shadow:0 0 0 1.5px #fff,0 0 0 2.5px var(--line)"></span>', 'BBMP flood spot (bigger dot: rated severe)']]},
    random: {layer: randLayer, rows: [['<span class="dt" style="background:var(--rand);width:7px;height:7px"></span>', 'Random point']]},
    wash: {layer: wash, rows: [['<span class="sw" style="background:var(--spot);opacity:.45"></span>', 'Low ground (below the land within 1 km)']]},
    tanks: {layer: tankLayer, rows: [['<span class="tk gone"></span>', '1915 lake, gone'], ['<span class="tk shrunk"></span>', '1915 lake, shrunk'], ['<span class="tk still"></span>', '1915 lake, still there']]},
    water: {layer: water, rows: [['<span class="sw" style="background:var(--satwater)"></span>', 'Satellite (since 1984): water still there'], ['<span class="sw" style="background:var(--satgone)"></span>', 'Satellite: water gone since 1984'], ['<span class="sw" style="background:var(--came)"></span>', 'Satellite: water that comes and goes']]},
    trees: {layer: trees, rows: [[`<span class="sw" style="background:${TREE}"></span>`, 'Tree cover (satellite, 2021)']]},
    events: {layer: evLayer, rows: [['<span class="evn" style="width:16px;height:16px;font-size:10px">1</span>', 'A flood that made the news']]}
  };
  const STEPS = [
    {name: 'lakes', on: ['tanks'], next: 'Next: do we flood there?'},
    {name: 'floods', on: ['tanks', 'spots', 'random'], next: 'Next: so why?'},
    {name: 'valleys', on: ['tanks', 'spots', 'wash'], next: 'Now check your street'},
    {name: 'explore', on: ['tanks', 'spots', 'wash', 'events']}
  ];
  const OLD_HASH = {'#claim': 0, '#test': 1, '#finding': 2};   // links from the first version of this page
  const stepOf = h => { if (h === '#tour') return 0; if (h.startsWith('#at=')) return 3; const i = STEPS.findIndex(s => '#' + s.name === h); return i >= 0 ? i : OLD_HASH[h] ?? -1; };
  const placeOf = h => { const m = /^#at=(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)$/.exec(h); if (!m) return null; const ll = [+m[1], +m[2]]; return cityB.pad(0.3).contains(ll) ? ll : null; };
  let cur = -1, shown = new Set(), stop = -1;   // stop: which lake the tour is on, -1 when it is not running
  const explore = () => cur === 3;
  function legend() {
    const keys = explore() ? ['tanks', 'spots', 'wash', 'water', 'trees', 'events'] : STEPS[cur].on;
    const row = r => `<div class="row">${r[0]}<span>${r[1]}</span></div>`;
    $('legend-body').innerHTML = keys.map(k => {
      const rows = `<div class="rows">${LAYERS[k].rows.map(row).join('')}</div>`;
      return explore() ? `<label class="lg"><input type="checkbox" data-k="${k}" ${shown.has(k) ? 'checked' : ''}>${rows}</label>` : `<div class="lg">${rows}</div>`;
    }).join('') + `<div class="lg"><div class="rows">${row(['<span class="ln"></span>', 'City limits (BBMP)'])}</div></div>`;
  }
  $('legend').addEventListener('change', e => { const k = e.target.dataset.k; if (!k) return; e.target.checked ? shown.add(k) : shown.delete(k); layers(); });
  function layers() {
    for (const [k, v] of Object.entries(LAYERS)) shown.has(k) ? (map.hasLayer(v.layer) || v.layer.addTo(map)) : map.removeLayer(v.layer);
    water.setOpacity(shown.has('wash') ? 0.85 : 1);
    if (shown.has('tanks')) tankShapes.forEach(pg => pg.bringToBack());   // dots always draw over the lakes
  }
  const foldKey = () => { $('legend').open = !narrow(); };
  foldKey();

  // ---------- steps ----------
  const pad = () => narrow() ? {paddingTopLeft: [16, 60], paddingBottomRight: [16, innerHeight * 0.54 + 8]} : {paddingTopLeft: [452, 24], paddingBottomRight: [24, 24]};
  const fitCity = animate => map.fitBounds(cityB, {...pad(), animate: animate && !calm});
  const tabs = [...document.querySelectorAll('[role=tab]')];
  let dropped = false;
  function setStep(i, focus) {
    if (i === cur || i < 0 || i > 3) return;
    if (stop >= 0 && i !== 0) endTour(true);
    const first = cur < 0; cur = i;
    tabs.forEach((t, j) => { t.setAttribute('aria-selected', j === i); t.tabIndex = j === i ? 0 : -1; });
    document.querySelectorAll('.page').forEach((p, j) => p.classList.toggle('on', j === i));
    $('pages').scrollTop = 0;
    $('prev').hidden = i === 0; $('tourBtn').hidden = i !== 0 || stop >= 0;
    $('next').hidden = i === 3; if (i < 3) $('next').textContent = STEPS[i].next;
    shown = new Set(STEPS[i].on); layers(); legend(); map.closePopup(); map.removeLayer(halo); tip.hidden = true;
    if (i !== 3) { map.removeLayer(pin); map.removeLayer(placeLayer); } else { placeLayer.addTo(map); showWeek(); }
    if (i < 3) fitCity(!first);
    if (charts[i]) charts[i]();
    if (i === 1 && !dropped && !calm) {   // the one flourish: the flood spots land on the map
      dropped = true; const t0 = performance.now();
      const grow = t => { const k = Math.min(1, Math.max(0, (t - t0) / 600)), e = 1 - (1 - k) ** 3; markers.forEach((m, j) => m.setRadius(spotR(spots[j]) * e)); if (k < 1) requestAnimationFrame(grow); };
      requestAnimationFrame(grow);
    }
    try { history.replaceState(null, '', '#' + STEPS[i].name); } catch (e) {}
    if (focus) tabs[i].focus();
  }
  tabs.forEach((t, j) => {
    t.addEventListener('click', () => setStep(j));
    t.addEventListener('keydown', e => { if (e.key === 'ArrowRight') setStep(cur + 1, true); if (e.key === 'ArrowLeft') setStep(cur - 1, true); });
  });
  $('next').addEventListener('click', () => setStep(cur + 1));
  $('prev').addEventListener('click', () => setStep(cur - 1));
  function openHash(h) {
    const i = stepOf(h), at = placeOf(h);
    if (h !== '#tour' && stop >= 0) endTour(i !== 0);   // a link to a plain step leaves the tour
    if (i >= 0) setStep(i);
    if (h === '#tour') startTour();
    if (at) { goTo(at, null, 14); readPlace(at[0], at[1]); try { history.replaceState(null, '', h); } catch (e) {} }
    return i;
  }
  addEventListener('hashchange', () => openHash(location.hash));
  let rz; addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(() => { charts[cur]?.(); foldKey(); }, 150); });

  // ---------- explore: go to a place, read the ground, search ----------
  function goTo(ll, mk, zoom = 15) {
    if (narrow()) $('sheet').classList.add('min');
    const z = Math.max(map.getZoom(), zoom), shift = narrow() ? [0, -70] : [218, 0];
    const centre = map.unproject(map.project(ll, z).subtract(shift), z);
    const open = () => mk?.openPopup();
    if (map.getZoom() === z && map.getCenter().distanceTo(centre) < 5) return open();
    map.once('moveend', open);
    calm ? map.setView(centre, z) : map.flyTo(centre, z, {duration: 0.8});
  }
  const pinSvg = '<svg viewBox="0 0 34 34" aria-hidden="true"><circle cx="17" cy="17" r="12" style="fill:none;stroke:var(--ink);stroke-width:2.5"/><circle cx="17" cy="17" r="3.5" style="fill:var(--ink)"/><path d="M17 1v8M17 25v8M1 17h8M25 17h8" style="stroke:var(--ink);stroke-width:2.5;stroke-linecap:round"/></svg>';
  const pin = L.marker([0, 0], {icon: L.divIcon({className: 'pinicon', html: pinSvg, iconSize: [34, 34]}), interactive: false, zIndexOffset: 900});
  const cityLonLat = D.city.map(p => [p[1], p[0]]);
  const say = t => { $('reading').innerHTML = `<div class="reading"><p class="note" style="margin:0">${t}</p></div>`; };
  // metres from a point to a lake's outline, 0 inside it
  const tankDist = (t, lat, lon) => {
    let best = Infinity, inside = false;
    for (let i = 0, j = t.r.length - 1; i < t.r.length; j = i++) {
      const a = t.r[j], b = t.r[i];
      if ((b[0] > lat) !== (a[0] > lat) && lon < (a[1] - b[1]) * (lat - b[0]) / (a[0] - b[0]) + b[1]) inside = !inside;
      const ax = (a[1] - lon) * 108500, ay = (a[0] - lat) * 110620, dx = (b[1] - a[1]) * 108500, dy = (b[0] - a[0]) * 110620;
      const u = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / (dx * dx + dy * dy || 1)));
      best = Math.min(best, Math.hypot(ax + u * dx, ay + u * dy));
    }
    return inside ? 0 : best;
  };
  const showTank = i => { if (!shown.has('tanks')) { shown.add('tanks'); layers(); legend(); } goTo(TK[i].c, tankShapes[i], 14.5); };
  async function readPlace(lat, lon) {
    const box = $('reading');
    pin.setLatLng([lat, lon]).addTo(map);
    if (narrow()) $('sheet').classList.remove('min');
    $('pages').scrollTop = 0;
    say('Checking the ground here...');
    try {
      const t = await M.measureTerrain(lat, lon, ground());
      const lower = D.random.filter(r => r[2] > t.rel_500).length / D.random.length * 100;
      const near = spots.map((s, i) => [km(lat, lon, s.lat, s.lon), i]).sort((a, b) => a[0] - b[0])[0], ns = spots[near[1]];
      const verdict = t.rel_500 <= -3 ? 'This is a proper dip.' : t.rel_500 <= -1 ? 'A bit of a dip.' : t.rel_500 < 1 ? 'Pretty much level.' : 'You are on higher ground.';
      const nt = TK.map((k, i) => [tankDist(k, lat, lon), i]).sort((a, b) => a[0] - b[0])[0], tk = TK[nt[1]];
      const tankSays = nt[0] === 0 ? `In 1915 this spot was inside <a href="#explore" id="neartank">${esc(tankTitle(tk))}</a> (${SINCE[tk.st]}).` :
        `The nearest 1915 lake is <a href="#explore" id="neartank">${esc(tankTitle(tk))}</a> (${SINCE[tk.st]}), ${esc(metres(nt[0]))} away.`;
      box.innerHTML = `<div class="reading">
        <div class="big"><span class="num">${Math.abs(t.rel_500).toFixed(1)} m</span><span>${side(t.rel_500)} the land within 500 m</span></div>
        <p><strong>${verdict}</strong> It is lower than about ${p0(lower)}% of the city, at ${p0(t.elev_m)} m above sea level.</p>
        <div class="meter"><i style="left:${Math.max(1, Math.min(99, 100 - lower)).toFixed(0)}%"></i></div><div class="ends"><span>Lowest ground in the city</span><span>Highest</span></div>
        <p class="wk" id="thisWeek" style="margin-top:10px"></p>
        <div class="prof"></div>
        <p style="margin-top:8px">${tankSays}</p>
        <p>The nearest spot on BBMP's flood list is <a href="#explore" id="near">${esc(ns.name)}</a>, ${esc(metres(near[0] * 1000))} away.</p>
        <p id="cover"></p>
        ${M.inPolygon(cityLonLat, lon, lat) ? '' : '<p>This is outside BBMP limits, so the flood list does not cover it.</p>'}
        <div class="share" id="saveRow"><button class="btn quiet" id="saveBtn" type="button">Save this place</button><button class="btn quiet" id="shareBtn" type="button">Share this spot</button><span class="note" id="shareMsg" role="status"></span></div>
        <p class="note" style="margin:0">This comes from satellite height data with 30 m pixels, so treat it as a rough guide. It isn't a flood forecast.</p></div>`;
      addProfile(box.querySelector('.prof'), lat, lon);
      const here = {lat: +lat.toFixed(5), lon: +lon.toFixed(5), rel: +t.rel_500.toFixed(2), spot: Math.round(near[0] * 1000), lake: Math.round(nt[0]), lakeName: tk.name ? tankTitle(tk) : ''};
      weekHere(here);
      coverAt(lat, lon).then(c => {
        const el = $('cover'); if (!el || !el.isConnected) return;
        el.textContent = `Within 500 m of here, about ${p0(c.built)}% of the ground is built over and ${p0(c.trees)}% is under trees (satellite, 2021).${c.built >= 75 ? ' Built-over ground soaks up very little rain.' : ''}`;
      }).catch(() => {});
      $('saveBtn').addEventListener('click', () => askName(here));
      $('shareBtn').addEventListener('click', async () => {
        // the link carries the spot only when someone asks for one, rounded to about 10 m
        const hash = `#at=${lat.toFixed(4)},${lon.toFixed(4)}`, url = location.origin + location.pathname + hash, lake = tk.name ? tankTitle(tk) : 'a lake', fate = SINCE[tk.st];
        const text = (nt[0] === 0 ? `On a 1915 map, this spot in Bengaluru is inside ${lake} (${fate}).` : `This spot in Bengaluru is ${metres(nt[0])} from ${lake} on a 1915 map (${fate}).`) +
          ` It sits ${Math.abs(t.rel_500).toFixed(1)} m ${side(t.rel_500)} the land around it. Check your own street:`;
        try { history.replaceState(null, '', hash); } catch (e) {}
        try {
          if (navigator.share && narrow()) await navigator.share({title: "Bengaluru's lost lakes", text, url});
          else { await navigator.clipboard.writeText(text + ' ' + url); $('shareMsg').textContent = 'Link copied. Paste it wherever you like.'; }
        } catch (e) {
          if (e.name !== 'AbortError') $('shareMsg').innerHTML = `Copy this link: <a href="${esc(url)}">${esc(url)}</a>`;
        }
      });
      $('near').addEventListener('click', e => { e.preventDefault(); goTo([ns.lat, ns.lon], markers[near[1]]); });
      $('neartank').addEventListener('click', e => { e.preventDefault(); showTank(nt[1]); });
    } catch (e) {
      say('Could not read the terrain here. Check your connection and click again.');
    }
  }
  map.on('click', e => { if (explore()) readPlace(e.latlng.lat, e.latlng.lng); });
  $('locate').addEventListener('click', () => {
    if (!navigator.geolocation) return say('This browser cannot share a location. Click the map instead.');
    say('Finding you...');
    navigator.geolocation.getCurrentPosition(p => {
      const ll = [p.coords.latitude, p.coords.longitude];
      if (!cityB.pad(0.3).contains(ll)) return say('You seem to be outside Bengaluru. Click the map instead.');
      goTo(ll, null, 14); readPlace(ll[0], ll[1]);
    }, () => say('No location shared. Click the map instead.'), {timeout: 10000});
  });

  const item = (lead, title, sub, go) => {
    const li = document.createElement('li'), b = document.createElement('button');
    b.type = 'button'; b.innerHTML = `${lead}<span><strong>${esc(title)}</strong><small>${esc(sub)}</small></span>`;
    b.addEventListener('click', go); li.appendChild(b); return li;
  };
  const spotItem = i => item('<span class="pip"></span>', spots[i].name, `${spots[i].zone}, ${height(spots[i].rel, 'its surroundings')}`, () => goTo([spots[i].lat, spots[i].lon], markers[i]));
  const tankItem = i => item(`<span class="tk ${['gone', 'shrunk', 'still'][TK[i].st]}"></span>`, tankTitle(TK[i]), `${FATE[TK[i].st]}${TK[i].now ? ', now ' + TK[i].now : ''}. ${ha(TK[i].ha)} in ${TK[i].yr}`, () => showTank(i));
  const evItem = i => item(`<span class="evn">${i + 1}</span>`, EV[i].event, `${fmtDate(EV[i].date)}, ${EV[i].area}`, () => { if (!shown.has('events')) { shown.add('events'); layers(); legend(); } goTo([EV[i].latitude, EV[i].longitude], evMarkers[i]); });
  spots.map((s, i) => i).sort((a, b) => spots[a].rel - spots[b].rel).slice(0, 8).forEach(i => $('deepest').appendChild(spotItem(i)));
  const lostTanks = TK.map((t, i) => i).filter(i => TK[i].st < 2 && TK[i].in);
  lostTanks.filter(i => TK[i].now).forEach(i => $('named').appendChild(tankItem(i)));
  lostTanks.slice().sort((a, b) => TK[b].ha - TK[a].ha).slice(0, 8).forEach(i => $('largest').appendChild(tankItem(i)));
  spots.map((s, i) => i).filter(i => spots[i].bed >= 0).forEach(i => $('onbed').appendChild(spotItem(i)));
  EV.forEach((e, i) => $('events').appendChild(evItem(i)));
  const norm = s => s.toLowerCase().replace(/[^a-z0-9 ]/g, ' ');
  $('q').addEventListener('input', e => {
    const q = e.target.value.trim(), n = norm(q), out = $('results'); out.innerHTML = '';
    if (!q) return;
    TK.map((t, i) => i).filter(i => TK[i].name && norm(tankTitle(TK[i]) + ' ' + TK[i].now).includes(n)).slice(0, 6).forEach(i => out.appendChild(tankItem(i)));
    EV.forEach((v, i) => { if (norm(v.event + ' ' + v.area).includes(n)) out.appendChild(evItem(i)); });
    spots.map((s, i) => i).filter(i => norm(spots[i].name + ' ' + spots[i].zone).includes(n)).slice(0, 8).forEach(i => out.appendChild(spotItem(i)));
    if (!out.children.length) out.innerHTML = `<li class="empty">Couldn't find "${esc(q)}". Try Majestic, Hebbal or Koramangala.</li>`;
  });
  $('q').addEventListener('keydown', e => { if (e.key === 'Enter') $('results').querySelector('button')?.click(); });

  // ---------- the 1915 sheets themselves, fetched from the archive only when asked for ----------
  const oldMaps = [];
  let oldState = 'idle', oldWhenReady = true, cmp = false, wantCmp = false, cmpX = 0, cmpSat = false;
  const setSat = on => { sat = on; $('satBtn').setAttribute('aria-pressed', on); setBase(); };
  const oldBtn = $('oldBtn'), cmpBtn = $('cmpBtn'), showOld = on => {
    oldMaps.forEach(l => on ? l.addTo(map) : map.removeLayer(l));
    oldBtn.setAttribute('aria-pressed', on); oldState = on ? 'on' : 'off'; cmpBtn.hidden = !on;
    if (!on && cmp) setCmp(false);
    if (on && wantCmp) { wantCmp = false; setCmp(true); if (stop >= 0) { placeSwipe(map.latLngToContainerPoint(TK[tourStops[stop]].c).x); tourHint(); } }
    $('oldFadeWrap').hidden = !on || cmp;
  };
  async function fetchOld() {
    const O = window.OldLakes, order = ['H9', 'G12', 'H5', 'H13', 'G8', 'G16'], want = order.map(id => O.SHEETS.find(s => s.id === id));
    const dLat = D.shift.north / 110620, dLon = D.shift.east / 108500, box = cityB.pad(0.04);
    oldState = 'loading'; oldBtn.disabled = true;
    try {
      oldBtn.textContent = 'Opening the archive...';
      const zip = await O.openArchive();
      for (let i = 0; i < want.length; i++) {
        // only the part of each sheet that lies over the city is kept
        const S = want[i], w = Math.max(S.w, box.getWest() - dLon), e = Math.min(S.e, box.getEast() - dLon), n = Math.min(S.n, box.getNorth() - dLat), s = Math.max(S.s, box.getSouth() - dLat);
        if (w >= e || s >= n) continue;
        if (oldState === 'loading') oldBtn.textContent = `Loading map ${i + 1} of ${want.length}...`;
        const bmp = await O.loadBitmap(zip, S);
        const url = await O.rectify(bmp, O.cornersOf(bmp, S.corners), 4096, [(w - S.w) / (S.e - S.w), (S.n - n) / (S.n - S.s), (e - S.w) / (S.e - S.w), (S.n - s) / (S.n - S.s)]);
        bmp.close();
        const layer = L.imageOverlay(url, [[s + dLat, w + dLon], [n + dLat, e + dLon]], {pane: 'old', opacity: cmp ? 1 : $('oldFade').value / 100,
          attribution: '1915 map: Survey of India, scanned by <a href="https://zenodo.org/records/18140156">Old Survey of India Maps</a> (CC BY 4.0)'});
        oldMaps.push(layer);
        if (oldState === 'on') layer.addTo(map);
        if (i === 1) { oldBtn.textContent = '1915 map'; oldBtn.disabled = false; showOld(oldWhenReady); oldWhenReady = true; }   // the two central sheets are enough to start; the edges follow
      }
    } catch (e) {
      console.error('1915 map failed', e);
      if (oldState === 'loading') {
        oldMaps.length = 0; oldState = 'idle'; wantCmp = false; oldWhenReady = true; oldBtn.textContent = "Couldn't reach the archive";
        if (stop >= 0) tourHint();
        setTimeout(() => { oldBtn.textContent = '1915 map'; oldBtn.disabled = false; }, 4000);
      }
    }
  }
  oldBtn.addEventListener('click', () => oldState === 'idle' ? fetchOld() : oldState !== 'loading' && showOld(oldState !== 'on'));
  $('oldFade').addEventListener('input', e => oldMaps.forEach(l => l.setOpacity(e.target.value / 100)));

  // ---------- compare: the 1915 sheet left of a divider, today's map right of it ----------
  const swipe = $('swipe');
  const clipOld = () => {
    const pane = map.getPane('old'), words = map.getPane('labels');
    if (!cmp) { pane.style.clipPath = words.style.clipPath = ''; return; }
    const a = map.containerPointToLayerPoint([0, 0]), b = map.containerPointToLayerPoint([cmpX, map.getSize().y]), c = map.containerPointToLayerPoint([map.getSize().x, 0]);
    pane.style.clipPath = `polygon(${a.x}px ${a.y}px, ${b.x}px ${a.y}px, ${b.x}px ${b.y}px, ${a.x}px ${b.y}px)`;
    words.style.clipPath = `polygon(${b.x}px ${a.y}px, ${c.x}px ${a.y}px, ${c.x}px ${b.y}px, ${b.x}px ${b.y}px)`;   // today's place names stay on today's side
  };
  const placeSwipe = x => {
    const W = map.getSize().x;
    cmpX = Math.round(Math.max(narrow() ? 24 : 460, Math.min(W - 24, x)));
    swipe.style.left = cmpX + 'px'; swipe.setAttribute('aria-valuenow', Math.round(100 * cmpX / W));
    clipOld();
  };
  function setCmp(on) {
    if (on === cmp) return;
    cmp = on; cmpBtn.setAttribute('aria-pressed', on); swipe.hidden = !on; $('oldFadeWrap').hidden = on || oldState !== 'on';
    oldMaps.forEach(l => l.setOpacity(on ? 1 : $('oldFade').value / 100));
    if (on) { cmpSat = !sat; if (cmpSat) setSat(true); placeSwipe((460 + map.getSize().x) / 2); }   // today's side is the satellite view
    else { if (cmpSat && sat) setSat(false); clipOld(); }
  }
  swipe.addEventListener('pointerdown', e => {
    e.preventDefault(); swipe.setPointerCapture(e.pointerId);
    const mv = ev => placeSwipe(ev.clientX), up = () => swipe.removeEventListener('pointermove', mv);
    swipe.addEventListener('pointermove', mv);
    swipe.addEventListener('pointerup', up, {once: true}); swipe.addEventListener('pointercancel', up, {once: true});
  });
  swipe.addEventListener('keydown', e => { if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); placeSwipe(cmpX + (e.key === 'ArrowLeft' ? -30 : 30)); } });
  map.on('move zoom resize', clipOld);
  addEventListener('resize', () => { if (cmp) placeSwipe(cmpX); });
  cmpBtn.addEventListener('click', () => { tourCmp = false; setCmp(!cmp); });

  // ---------- my street this week: the rain forecast against how low each saved place sits ----------
  // Places are kept in this browser only (localStorage). The rules are in tools/watch.js.
  const W = window.Watch, PLACES_KEY = 'lostlakes.places', CENTRE = [12.97, 77.59];
  const rainCache = new Map();   // forecast grid cell -> {at, days}
  let pretend = false, weekAt = 0, lastHere = null;
  const loadPlaces = () => { try { const v = JSON.parse(localStorage.getItem(PLACES_KEY) || '[]'); return Array.isArray(v) ? v.filter(p => p && isFinite(p.lat) && isFinite(p.lon) && isFinite(p.rel)).slice(0, 8) : []; } catch (e) { return []; } };
  const storePlaces = () => { try { localStorage.setItem(PLACES_KEY, JSON.stringify(places)); return true; } catch (e) { return false; } };
  let places = loadPlaces();
  const cell = p => p[0].toFixed(1) + ',' + p[1].toFixed(1);
  async function rainFor(points) {   // [[lat, lon], ...] -> seven days of rain for each
    const need = [...new Set(points.map(cell))].filter(k => !(rainCache.get(k)?.at > Date.now() - 3600e3));
    if (need.length) {
      const ll = need.map(k => k.split(','));
      const r = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${ll.map(a => a[0]).join(',')}&longitude=${ll.map(a => a[1]).join(',')}&daily=precipitation_sum,precipitation_probability_max&hourly=precipitation&timezone=Asia%2FKolkata&forecast_days=7`);
      if (!r.ok) throw new Error('forecast ' + r.status);
      const j = await r.json(), list = Array.isArray(j) ? j : [j];
      need.forEach((k, i) => rainCache.set(k, {at: Date.now(), days: W.days(list[i])}));
    }
    return points.map(p => { const d = rainCache.get(cell(p)).days; return pretend ? W.pretend(d.map(x => x.date)) : d; });
  }
  const dayName = (d, i, long) => i === 0 ? 'Today' : i === 1 && long ? 'Tomorrow' : new Date(d.date + 'T00:00').toLocaleDateString('en-IN', {weekday: long ? 'long' : 'short'});
  const mm = v => v >= 10 ? p0(v) : +v.toFixed(1);
  const mid = s => s === 'Today' || s === 'Tomorrow' ? s.toLowerCase() : s;   // a day's name in the middle of a sentence
  const lead = s => s[0].toLowerCase() + s.slice(1);
  // One sentence on a place's week.
  function weekWords(days, p) {
    const wk = W.week(days, p), wet = days.map(W.rain), top = wet.indexOf(Math.max(...wet));
    if (Math.max(...wet) === 0) return {wk, head: 'Nothing to watch this week.', rest: 'No real rain is forecast for the next seven days.'};
    const i = wk.day >= 0 ? wk.day : top, d = days[i], when = dayName(d, i, true);
    const rainSays = `${when} looks ${wet[i] === 2 ? 'heavy' : 'wet'} (${mm(d.mm)} mm${d.hour >= W.BURST ? `, with ${mm(d.hour)} mm in a single hour` : ''})`;
    const groundSays = wk.ground === 2 ? 'this spot is very low' : wk.ground === 1 ? 'this spot sits low' : "this spot isn't low";
    return wk.level === 0 ? {wk, head: 'Nothing to watch this week.', rest: `${rainSays}, but ${groundSays}.`} :
      {wk, head: `${W.LEVELS[wk.level]} watch ${i < 2 ? '' : 'on '}${mid(when)}.`, rest: `${rainSays}, and ${groundSays}.`};
  }
  async function weekHere(p) {   // the line inside the reading card
    const el = $('thisWeek'); lastHere = p; if (!el) return;
    try {
      const [days] = await rainFor([[p.lat, p.lon]]), w = weekWords(days, p);
      if (!el.isConnected) return;
      el.innerHTML = `<span class="lvdot lv${w.wk.level}"></span><span><strong>${esc(pretend ? 'Pretend week: ' : 'This week: ')}${esc(w.wk.level ? lead(w.head) : 'nothing to watch.')}</strong> ${esc(w.rest)}</span>`;
    } catch (e) { el.textContent = ''; }
  }
  function askName(p) {
    const row = $('saveRow'); if (!row) return;
    if (places.length >= 8) { $('shareMsg').textContent = 'You can keep eight places. Remove one first.'; return; }
    row.innerHTML = `<form class="saveform" id="saveForm"><input id="saveName" maxlength="24" placeholder="Home" aria-label="A name for this place" autocomplete="off"><button class="btn primary" type="submit" style="min-height:40px;font-size:14px;padding:0 14px;margin:0">Save</button></form>`;
    $('saveName').focus();
    $('saveForm').addEventListener('submit', e => {
      e.preventDefault();
      places.push({...p, name: $('saveName').value.trim() || 'Home'});
      row.innerHTML = `<span class="note" role="status">${storePlaces() ? 'Saved on this device. It is in your list below.' : "This browser wouldn't let me save it."}</span>`;
      showWeek(true);
    });
  }
  const homeIcon = L.divIcon({className: '', html: '<span class="homeicon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 11.5 12 5l8 6.5M6.5 10v9h11v-9"/></svg></span>', iconSize: [28, 28]});
  const placeLayer = L.layerGroup();
  async function showWeek(force) {
    if (!force && Date.now() - weekAt < 3600e3) return;
    weekAt = Date.now();
    $('weekTitle').textContent = pretend ? 'A pretend monsoon week (not a forecast)' : places.length ? 'Your places this week' : 'Rain in Bengaluru this week';
    $('pretendBtn').textContent = pretend ? 'Back to the real forecast' : 'Show a pretend monsoon week';
    $('weekHint').textContent = places.length ? 'Your places are saved on this device only. Nobody else can see them.' : 'Check a spot on the map, then save it, and it will be here every time you come back.';
    let all = null;
    try { all = await rainFor([CENTRE, ...places.map(p => [p.lat, p.lon])]); } catch (e) {}
    const city = all && all[0], bars = $('rainBars');
    bars.hidden = !city;
    if (city) {
      const top = Math.max(60, ...city.map(d => d.mm));
      bars.innerHTML = city.map((d, i) => `<div class="d r${W.rain(d)}${i === 0 ? ' today' : ''}"><span class="mm">${mm(d.mm)}</span><i style="height:${Math.max(2, d.mm / top * 56).toFixed(0)}px"></i><span class="wd">${esc(dayName(d, i))}</span></div>`).join('');
      bars.setAttribute('role', 'img');
      bars.setAttribute('aria-label', 'Rain forecast in millimetres: ' + city.map((d, i) => dayName(d, i, true) + ' ' + mm(d.mm)).join(', '));
      const wet = city.map(W.rain), k = city.reduce((b, d, i) => d.mm > city[b].mm ? i : b, 0);
      $('weekSays').textContent = Math.max(...wet) === 0 ?
        `No real rain is forecast for the next seven days${city[k].mm >= 1 ? ` (${mid(dayName(city[k], k, true))} may see ${mm(city[k].mm)} mm)` : ''}. Most of Bengaluru's rain falls between April and November.` :
        `The wettest day looks like ${mid(dayName(city[k], k, true))}, with about ${mm(city[k].mm)} mm${Math.max(...wet) === 2 ? '. That counts as a heavy day' : ''}.`;
    } else $('weekSays').textContent = "Couldn't get the rain forecast just now. Your places are still listed below.";
    const ul = $('places'); ul.innerHTML = ''; placeLayer.clearLayers();
    places.forEach((p, i) => {
      const w = all ? weekWords(all[i + 1], p) : null;
      const lie = `${Math.abs(p.rel).toFixed(1)} m ${side(p.rel)} the land around it${p.lake === 0 ? ', on an old lake bed' : ''}`;
      const li = item(`<span class="lvdot lv${w ? w.wk.level : 0}"></span>`, p.name, (w ? w.head + ' ' : '') + 'Sits ' + lie + '.', () => { goTo([p.lat, p.lon], null, 14); readPlace(p.lat, p.lon); });
      const rm = document.createElement('button'); rm.type = 'button'; rm.className = 'rm'; rm.textContent = '\u00d7'; rm.setAttribute('aria-label', 'Remove ' + p.name);
      rm.addEventListener('click', () => { places.splice(i, 1); storePlaces(); showWeek(true); });
      li.appendChild(rm); ul.appendChild(li);
      L.marker([p.lat, p.lon], {icon: homeIcon, keyboard: false, zIndexOffset: 500}).bindTooltip(`<strong>${esc(p.name)}</strong>${w ? '<br>' + esc(w.head) : ''}`, {direction: 'top', offset: [0, -12]})
        .on('click', () => readPlace(p.lat, p.lon)).addTo(placeLayer);
    });
  }
  $('pretendBtn').addEventListener('click', () => { pretend = !pretend; showWeek(true); if (lastHere) weekHere(lastHere); });

  // ---------- tour: the named lost lakes, one at a time ----------
  const tourStops = [...new Map(TK.map((t, i) => [t.t, i]).filter(([k, i]) => k >= 0 && TK[i].st < 2 && TK[i].in).sort((a, b) => a[0] - b[0] || TK[a[1]].ha - TK[b[1]].ha)).values()];
  let tourCmp = false, tourSat = false, tourOld = false, tourDone = null;
  const tourEdge = L.polygon([], {color: '#0b1b22', weight: 7.5, opacity: 0.6, fill: false, interactive: false, lineJoin: 'round'});
  function tourHint() {
    $('tourHint').textContent = narrow() || !window.OldLakes ? "The outline shows where the shore was in 1915, drawn over today's satellite photo." :
      cmp ? 'Drag the white line across the lake. Left of it is 1915, right of it is today. The arrow keys move between lakes.' :
      oldState === 'loading' ? 'The 1915 map is still loading. For now, the outline shows where the shore was.' : 'The outline shows where the shore was in 1915.';
  }
  function showStop(k) {
    stop = Math.max(0, Math.min(tourStops.length - 1, k));
    const i = tourStops[stop], t = TK[i], ns = spots[spotById.get(t.near[0])];
    $('tourCount').textContent = `Lake ${stop + 1} of ${tourStops.length}`;
    $('tourName').textContent = tankTitle(t);
    $('tourNow').innerHTML = `${t.st ? 'Most of it is gone.' : "It's gone."} Today this is <strong>${esc(t.now)}</strong>.`;
    $('tourHa').textContent = ha(t.ha); $('tourYr').textContent = `on the ${t.yr} map`;
    $('tourFacts').innerHTML = `${t.hand ? `By ${t.yr} only a small pond was left, so this one was traced by hand.` : t.wet < 25 ? `Even in ${t.yr} the map shows it as a dry bed behind its embankment.` : `The ${t.yr} map shows it full of water.`}
      ${t.w ? 'About ' + t.w + '% of it is still water.' : 'None of it is water today.'}
      The nearest spot on BBMP's flood list is ${esc(ns.name)}, ${t.near[1] ? esc(metres(t.near[1])) + ' from the old shore' : 'right on the old lake bed'}.`;
    $('tourPrev').disabled = stop === 0; $('tourNext').textContent = stop === tourStops.length - 1 ? 'Done' : 'Next lake';
    tourHint(); paint();
    tankShapes[i].setStyle({weight: 3.5, fillOpacity: 0.06, opacity: 1});   // let the sheet and the satellite view show through this one
    tourEdge.setLatLngs(t.r).addTo(map); tankShapes[i].bringToFront();
    map.closePopup(); if (tourDone) map.off('moveend', tourDone);
    tourDone = () => { if (cmp && stop >= 0) placeSwipe(map.latLngToContainerPoint(t.c).x); };
    map.once('moveend', tourDone);
    const b = L.latLngBounds(t.r).pad(1.1);
    calm ? map.fitBounds(b, {...pad(), maxZoom: 16.5, animate: false}) : map.flyToBounds(b, {...pad(), maxZoom: 16.5, duration: 1.1});
    $('pages').scrollTop = 0;
  }
  function startTour() {
    if (!tourStops.length || stop >= 0) return;
    if (cur !== 0) setStep(0);
    $('intro').hidden = true; $('tour').hidden = false; $('tourBtn').hidden = true;
    tourSat = !sat; if (tourSat) setSat(true);   // today's side is the satellite view
    if (!narrow() && window.OldLakes) {   // desktop: split the map between the 1915 sheet and today
      tourCmp = !cmp; tourOld = oldState !== 'on';
      if (oldState === 'on') setCmp(true); else { wantCmp = true; oldState === 'idle' ? fetchOld() : oldState === 'off' && showOld(true); }
    }
    showStop(0);
    try { history.replaceState(null, '', '#tour'); } catch (e) {}
    $('tourName').focus({preventScroll: true});
  }
  function endTour(quiet) {
    if (stop < 0) return;
    stop = -1; wantCmp = false; if (tourDone) map.off('moveend', tourDone);
    $('intro').hidden = false; $('tour').hidden = true; $('pages').scrollTop = 0; $('tourBtn').hidden = cur !== 0;
    map.removeLayer(tourEdge); tankShapes.forEach(pg => pg.bringToBack());
    if (tourCmp && cmp) setCmp(false);
    if (tourOld) { if (oldState === 'on') showOld(false); else if (oldState === 'loading') oldWhenReady = false; }
    if (tourSat && sat) setSat(false);
    tourCmp = tourSat = tourOld = false; paint();
    if (!quiet) { fitCity(true); try { history.replaceState(null, '', '#lakes'); } catch (e) {} }
  }
  $('tourBtn').addEventListener('click', startTour);
  $('tourPrev').addEventListener('click', () => showStop(stop - 1));
  $('tourNext').addEventListener('click', () => stop === tourStops.length - 1 ? endTour() : showStop(stop + 1));
  $('tourEnd').addEventListener('click', () => endTour());
  addEventListener('keydown', e => {
    if (stop < 0 || e.altKey || e.ctrlKey || e.metaKey || e.target.closest?.('input, .tabs, #swipe, .legend')) return;
    if (e.key === 'ArrowRight') $('tourNext').click(); else if (e.key === 'ArrowLeft') $('tourPrev').click(); else if (e.key === 'Escape') endTour(); else return;
    e.preventDefault();
  });

  // ---------- satellite view, phone sheet, theme ----------
  $('satBtn').addEventListener('click', () => { cmpSat = false; tourSat = false; setSat(!sat); });
  $('handle').addEventListener('click', () => $('sheet').classList.toggle('min'));
  const refresh = l => { if (map.hasLayer(l)) { map.removeLayer(l); l.addTo(map); } };   // redraw() mishandles fractional zooms
  const retheme = () => { setWaterCol(); refresh(water); refresh(wash); setBase(); paint(); drawCity(); };
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', retheme);
  new MutationObserver(retheme).observe(document.documentElement, {attributes: true, attributeFilter: ['data-theme']});

  fitCity(false);
  if (openHash(location.hash) < 0) setStep(places.length ? 3 : 0);   // someone with saved places comes back for those
}
