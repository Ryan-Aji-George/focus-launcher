// Pure time helpers. Minutes are minutes since midnight (0..1439).
// The same window rule lives in FocusStore.kt; tests/time.test.js checks this copy.

const DAY = 1440;

export function mod(m) {
  return ((m % DAY) + DAY) % DAY;
}

// True when `now` is inside [start, end). end may be past midnight (end < start).
export function inWindow(now, start, end) {
  if (start === end) return false;
  if (start < end) return now >= start && now < end;
  return now >= start || now < end;
}

export function minutesUntil(now, target) {
  return mod(target - now);
}

export function fmtTime(m) {
  const t = mod(m);
  const h = Math.floor(t / 60);
  const mm = t % 60;
  const ap = h >= 12 ? 'PM' : 'AM';
  const hh = h % 12 === 0 ? 12 : h % 12;
  return hh + ':' + String(mm).padStart(2, '0') + ' ' + ap;
}

export function fmtDuration(d) {
  const h = Math.floor(d / 60);
  const m = d % 60;
  if (h === 0) return m + 'm';
  return h + 'h ' + String(m).padStart(2, '0') + 'm';
}

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export function fmtDate(d) {
  return DAYS[d.getDay()] + ', ' + d.getDate() + ' ' + MONTHS[d.getMonth()];
}

export function clockParts(d) {
  const h = d.getHours();
  return {
    h: String(h % 12 === 0 ? 12 : h % 12),
    m: String(d.getMinutes()).padStart(2, '0'),
    ap: h >= 12 ? 'PM' : 'AM',
  };
}

export function nowMinutes(d) {
  return d.getHours() * 60 + d.getMinutes();
}

// Removes vowels and spaces after the first letter, upper-cased: "Calculator" -> "CLCLTR".
export function strip(name) {
  if (!name) return '';
  const first = name.charAt(0);
  const rest = name.slice(1).replace(/[aeiou\s]/gi, '');
  return (first + rest).toUpperCase();
}

export function shuffle(list) {
  const b = list.slice();
  for (let i = b.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const t = b[i];
    b[i] = b[j];
    b[j] = t;
  }
  return b;
}
