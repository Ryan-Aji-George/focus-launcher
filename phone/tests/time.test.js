// Runs with plain Node, no packages: loads src/time.js and checks the window rules.
const fs = require('fs');
const path = require('path');
const assert = require('assert');

const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'time.js'), 'utf8').replace(/^export /gm, '');
const T = new Function(src + '\nreturn {mod, inWindow, minutesUntil, fmtTime, fmtDuration, fmtDate, clockParts, nowMinutes, strip, shuffle};')();

const hm = (h, m) => h * 60 + m;
let n = 0;
const ok = (cond, msg) => {
  assert.ok(cond, msg);
  n++;
};

// Default window 21:30 -> 00:00 (crosses midnight)
const S = hm(21, 30), E = 0;
ok(!T.inWindow(hm(15, 42), S, E), '3:42 PM is focus');
ok(!T.inWindow(hm(21, 29), S, E), '9:29 PM is focus');
ok(T.inWindow(hm(21, 30), S, E), '9:30 PM is free');
ok(T.inWindow(hm(23, 59), S, E), '11:59 PM is free');
ok(!T.inWindow(0, S, E), 'midnight is focus again');
ok(!T.inWindow(hm(6, 0), S, E), '6 AM is focus');

// Window past midnight: 22:00 -> 01:30
ok(T.inWindow(hm(0, 45), hm(22, 0), hm(1, 30)), '12:45 AM inside 10 PM-1:30 AM');
ok(!T.inWindow(hm(1, 30), hm(22, 0), hm(1, 30)), '1:30 AM is the end, not inside');

// Same-day window and empty window
ok(T.inWindow(hm(13, 0), hm(12, 0), hm(14, 0)), '1 PM inside 12-2 PM');
ok(!T.inWindow(hm(14, 0), hm(12, 0), hm(14, 0)), '2 PM is outside 12-2 PM');
ok(!T.inWindow(hm(12, 0), hm(12, 0), hm(12, 0)), 'start == end is never free');

// Countdown and formatting
ok(T.minutesUntil(hm(15, 42), S) === 348, '5h 48m until 9:30 PM');
ok(T.fmtDuration(348) === '5h 48m', 'duration text');
ok(T.fmtDuration(7) === '7m', 'short duration text');
ok(T.minutesUntil(hm(23, 0), S) === 1350, 'wraps to tomorrow');
ok(T.fmtTime(S) === '9:30 PM', '9:30 PM text');
ok(T.fmtTime(0) === '12:00 AM', 'midnight text');
ok(T.fmtTime(hm(12, 5)) === '12:05 PM', 'noon text');
ok(T.mod(-15) === 1425, 'stepping back from midnight');
ok(T.mod(1440 + 15) === 15, 'stepping past midnight');

// Clock and date
const d = new Date(2026, 11, 20, 15, 42);
const c = T.clockParts(d);
ok(c.h === '3' && c.m === '42' && c.ap === 'PM', 'clock parts');
ok(T.clockParts(new Date(2026, 0, 1, 0, 5)).h === '12', '12 AM hour');
ok(T.fmtDate(d) === 'Sunday, 20 December', 'date text');

// App names
ok(T.strip('Calculator') === 'CLCLTR', 'strip vowels');
ok(T.strip('YouTube') === 'YTB', 'strip YouTube');
ok(T.strip('Samsung Notes') === 'SMSNGNTS', 'strip spaces');
ok(T.strip('') === '', 'empty name');
const list = Array.from({length: 30}, (_, i) => i);
const sh = T.shuffle(list);
ok(sh.length === 30 && new Set(sh).size === 30, 'shuffle keeps every app');
ok(list[0] === 0 && list[29] === 29, 'shuffle leaves the original alone');

// Exhaustive: every minute of the default window agrees with a slow reference.
for (let m = 0; m < 1440; m++) {
  const ref = m >= S; // 21:30 .. 23:59
  assert.strictEqual(T.inWindow(m, S, E), ref, 'minute ' + m);
}
n++;

console.log('time.js: ' + n + ' checks passed');
