// Rules of thumb that turn a rain forecast and the lie of the land into a watch level
// for one place. This is not a flood forecast: there is no record of which streets
// flooded on which days to fit one to, so the rules are simple and written out in full.
(function (root) {
  'use strict';
  const WET = 15, HEAVY = 50, BURST = 20;   // mm in a day, mm in a day, mm in a single hour
  const LEVELS = ['Nothing to watch', 'Low', 'Medium', 'High'];

  // How exposed a place is: 0 ordinary ground, 1 low, 2 very low.
  // p.rel   height against the land within 500 m, in metres (negative is a dip)
  // p.spot  metres to the nearest spot on BBMP's flood list
  // p.lake  metres to the nearest lost lake of 1915 (0 means on its old bed)
  function ground(p) {
    const dip = p.rel <= -3 ? 2 : p.rel <= -1 ? 1 : 0;
    const known = p.spot <= 200 || p.lake === 0;
    return Math.min(2, dip + (known ? 1 : 0));
  }

  // How hard one day's rain is: 0 nothing much, 1 a wet day, 2 a heavy day.
  // day.mm is the day's total, day.hour the wettest single hour.
  function rain(day) { return day.mm >= HEAVY || day.hour >= BURST ? 2 : day.mm >= WET ? 1 : 0; }

  // 0 nothing to watch, 1 low, 2 medium, 3 high. No rain means nothing to watch, however low the ground.
  function level(g, r) { return r === 0 ? 0 : g + r - 1; }

  // The week for one place: each day's level, and the day to watch (the first of the worst days).
  function week(days, p) {
    const g = ground(p), each = days.map(d => level(g, rain(d)));
    let worst = 0;
    each.forEach((v, i) => { if (v > each[worst]) worst = i; });
    return {ground: g, each, level: each.length ? each[worst] : 0, day: each.length && each[worst] > 0 ? worst : -1};
  }

  // Open-Meteo's answer for one place, as a list of days: {date, mm, hour, chance}.
  function days(place) {
    const d = place.daily, h = place.hourly, out = [];
    for (let i = 0; i < d.time.length; i++) {
      let hour = 0;
      for (let k = 0; k < h.time.length; k++) if (h.time[k].slice(0, 10) === d.time[i]) hour = Math.max(hour, h.precipitation[k] || 0);
      out.push({date: d.time[i], mm: d.precipitation_sum[i] || 0, hour, chance: (d.precipitation_probability_max || [])[i] ?? null});
    }
    return out;
  }

  // A made-up monsoon week, for seeing how the page behaves when it is dry outside.
  function pretend(dates) {
    const mm = [2, 0, 9, 64, 23, 6, 0], hour = [1, 0, 4, 31, 9, 3, 0];
    return dates.map((date, i) => ({date, mm: mm[i % 7], hour: hour[i % 7], chance: null, pretend: true}));
  }

  const api = {WET, HEAVY, BURST, LEVELS, ground, rain, level, week, days, pretend};
  root.Watch = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
