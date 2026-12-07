// Checks on the watch-level rules in docs/tools/watch.js. Run: node tests/test_watch.js
const W = require('../docs/tools/watch.js');
let failed = 0;
const check = (name, ok, got) => { console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok || got === undefined ? '' : '  (got ' + got + ')')); if (!ok) failed++; };

const flat = {rel: 0.4, spot: 900, lake: 700}, dip = {rel: -1.8, spot: 900, lake: 700}, deep = {rel: -5.1, spot: 400, lake: 15};
const dipOnList = {rel: -1.8, spot: 120, lake: 700}, flatOnBed = {rel: 0.2, spot: 900, lake: 0};
check('level ground is ordinary', W.ground(flat) === 0);
check('a 1 to 3 m dip is low', W.ground(dip) === 1);
check('a dip of 3 m or more is very low', W.ground(deep) === 2);
check('a dip beside a BBMP flood spot counts as very low', W.ground(dipOnList) === 2);
check('level ground on an old lake bed counts as low', W.ground(flatOnBed) === 1);

check('a drizzle is nothing', W.rain({mm: 6, hour: 3}) === 0);
check('15 mm makes a wet day', W.rain({mm: 15, hour: 5}) === 1);
check('50 mm makes a heavy day', W.rain({mm: 50, hour: 12}) === 2);
check('20 mm in one hour is heavy even if the day total is small', W.rain({mm: 24, hour: 21}) === 2);

check('no rain means nothing to watch, however low the ground', W.level(2, 0) === 0);
check('a wet day on ordinary ground is nothing to watch', W.level(0, 1) === 0);
check('a heavy day on ordinary ground is low', W.level(0, 2) === 1);
check('a wet day in a deep dip is medium', W.level(2, 1) === 2);
check('a heavy day in a deep dip is high', W.level(2, 2) === 3);
check('every level has a name', [0, 1, 2, 3].every(v => typeof W.LEVELS[v] === 'string'));

const dates = ['2026-07-06', '2026-07-07', '2026-07-08', '2026-07-09', '2026-07-10', '2026-07-11', '2026-07-12'];
const wk = W.week(W.pretend(dates), deep);
check('the pretend monsoon week peaks on its fourth day', wk.day === 3 && wk.level === 3, wk.day + '/' + wk.level);
check('the same week on level ground is only low', W.week(W.pretend(dates), flat).level === 1);
const dry = W.week(dates.map(date => ({date, mm: 0, hour: 0})), deep);
check('a dry week has no day to watch', dry.level === 0 && dry.day === -1);

// the forecast service's answer, cut down to two days
const answer = {daily: {time: ['2026-07-06', '2026-07-07'], precipitation_sum: [3.2, 41], precipitation_probability_max: [20, 90]},
  hourly: {time: ['2026-07-06T10:00', '2026-07-06T11:00', '2026-07-07T16:00', '2026-07-07T17:00'], precipitation: [1.1, 2.1, 22.5, 18.5]}};
const ds = W.days(answer);
check('days are read out of the forecast with their wettest hour', ds.length === 2 && ds[0].hour === 2.1 && ds[1].hour === 22.5 && ds[1].mm === 41 && ds[1].chance === 90, JSON.stringify(ds));
check('a 41 mm day with a 22 mm hour is heavy', W.rain(ds[1]) === 2);

console.log(failed ? failed + ' check(s) failed' : 'all checks passed');
process.exit(failed ? 1 : 0);
