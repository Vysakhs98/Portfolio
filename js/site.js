/* Page logic. Part 1 turns the scroll position into a pose for the ring, part 2 runs the case study sheet, part 3 the small controls.
   The page scrolls natively at all times: nothing here takes the scroll away from the visitor. */
(() => {
  'use strict';
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const root = document.documentElement, N = $$('.proj').length, TAU = Math.PI * 2;
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), lerp = (a, b, t) => a + (b - a) * t;
  const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
  const soft = t => { t = clamp(t); return t * t * t * (t * (6 * t - 15) + 10); };
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const say = text => { $('#say').textContent = text; };

  const canvas = $('#ring');
  let ring = null;
  if (!calm) try { ring = window.Ring(canvas, window.RING_SCENE); } catch (e) { console.warn('The ring stays off:', e.message); ring = null; }
  const live = !!ring;
  root.classList.toggle('live', live);

  const intro = $('.intro'), stage = $('.stage'), pin = $('.stage .pin'), contact = $('.contact'), face = $('.face'), bar = $('.bar');
  const projects = $$('.proj'), docks = $$('.dock li a'), dock = $('.dock'), all = $('.all'), tags = $$('.all li'), notes = $$('.notes p'), halo = $('.halo');
  const steps = projects.map(p => ({ box: $('.steps', p), li: $$('.steps > li', p) }));
  const cases = new Map($$('.case').map(c => [c.id, c]));

  /* a project in progress says in its line how much of it is drawn, in percent: data-drawn */
  const drawnPart = projects.map(p => +p.dataset.drawn / 100 || 0).map(d => d < 1 ? d : 0);

  /* what the visitor has already seen and read stays marked, also on the next visit */
  const names = projects.map(p => p.id.slice(2));
  const load = k => { try { return new Set(JSON.parse(localStorage.getItem('vysakh.' + k) || '[]').map(id => names.indexOf(id)).filter(i => i >= 0)); } catch (e) { return new Set(); } };
  const keep = (k, set) => { try { localStorage.setItem('vysakh.' + k, JSON.stringify([...set].map(i => names[i]))); } catch (e) { /* a private window keeps nothing */ } };
  const seen = load('seen'), done = load('read'), hint = $('.all > p');
  const status = () => { root.style.setProperty('--lit', (seen.size / N).toFixed(3)); left(); tags.forEach((t, k) => t.classList.toggle('done', done.has(k))); hint.textContent = done.size ? done.size < N ? `${done.size} of ${N} case studies read` : 'You have read all nine' : 'Choose one to read the case study.'; };
  /* unfinished things stay in mind: what is still in the dark is named, with the way back to it */
  function left() {
    const title = k => $('h3', projects[k]).textContent, open = names.map((_, k) => k).filter(k => !seen.has(k)), b = $('#left'), link = k => `<a class="more" href="#p-${names[k]}">${title(k)}</a>`;
    if (!b) return; b.hidden = !live || !seen.size; b.innerHTML = open.length ? `You lit ${seen.size} of ${N} projects. Still in the dark: ${open.slice(0, 3).map(link).join(', ')}${open.length > 3 ? ` and ${open.length - 3} more` : ''}` : 'You lit all nine projects.';
  }
  status();

  /* ============ 1. the ring ============ */

  /* the words of the introduction light up one by one */
  const read = $('.read'), words = [];
  if (live) {
    const t = read.textContent.split(' '); read.textContent = '';
    t.forEach((w, i) => { const s = document.createElement('span'); s.textContent = w; read.append(s, i < t.length - 1 ? ' ' : ''); words.push(s); });
  }
  const facts = $$('.intro .nums li'), blurb = $('.intro .text'), ending = $('.contact .inner');

  const L = { W: 1, S: 1, H: 1, q: 1 }, tan = f => Math.tan(f / 2);
  const top = e => e.getBoundingClientRect().top + scrollY;
  const tones = $$('main > section').map(e => ({ e, y: 0, tone: e.dataset.tone, id: e.id, nav: e.dataset.nav }));
  const links = new Map($$('.bar nav a').map(a => [a.hash.slice(1), a]));

  function layout() {
    L.W = root.clientWidth; L.S = live ? pin.clientHeight : innerHeight; L.H = live ? canvas.clientHeight || innerHeight : innerHeight; L.bar = bar.offsetHeight;
    L.tall = L.W / L.S < .95; L.low = !L.tall && L.S < 540; root.classList.toggle('tall', L.tall); root.classList.toggle('low', L.low); if (live && L.was !== L.tall + '' + L.low) { L.was = L.tall + '' + L.low; now.zone = ''; }
    if (live) {
      const S = L.S; L.P = S * (L.tall ? 1.42 : 1.48); L.J = S * 1.02; chart();
      intro.style.height = S * 2.7 + 'px'; stage.style.height = L.last + S * 3.5 + 'px';
      L.tops = projects.map(p => L.tall ? p.offsetTop : S); L.free = Math.min(...L.tops); now.edge = -1;
      L.list = L.tall ? $('.all h3').offsetTop : S; L.bio = L.tall ? blurb.offsetTop : S; L.m = projects[0].offsetLeft; L.col = L.m + projects[0].offsetWidth + 32; L.say = blurb.offsetLeft + blurb.offsetWidth + 32; L.end = L.W - 40 - L.m * .1;
      L.T = top(stage); L.I = top(intro); L.C = top(contact); L.X = top($('#independent')); L.cta = $('.hero .btn').getBoundingClientRect().bottom + scrollY;
      arrange(); const dpr = Math.min(devicePixelRatio || 1, 2) * L.q; ring.size(L.W, L.H, Math.max(1, dpr));
    }
    for (const t of tones) t.y = top(t.e);
    wake = 3;
  }

  /* ---------- the journey: three cities and nine projects. Every city opens with its name, a leg of its own between the projects */
  const CITY = [[0, 1, 2, 3], [4, 5, 6, 7], [8]], cityOf = k => CITY.findIndex(c => c.includes(k)), legs = $$('.leg'), R = (window.Ring || {}).R || 2.8, SEG = TAU / N, path = [];
  function chart() {                                                                 // where everything is, in pixels from the top of the stage
    path.length = 0; let d = 0;
    CITY.forEach((c, j) => { path.push({ leg: j, k: c[0], at: d, len: L.J }); d += L.J; c.forEach(k => { path.push({ leg: -1, k, at: d, len: L.P }); d += L.P; }); });
    L.last = d;
  }
  const begin = k => path.find(p => p.leg < 0 && p.k === k).at, legAt = j => path.find(p => p.leg === j).at;
  const ease = (d, a, b) => soft((d - a) / (b - a));
  function walk(d) {                                                                 // which project, how far through it, and which city is showing its name
    if (d >= L.last) return { u: N, j: -1, q: 0 };
    const p = path.find(p => d < p.at + p.len), q = (d - p.at) / p.len;
    return p.leg < 0 ? { u: p.k + q, j: -1, q: 0 } : { u: p.k, j: p.leg, q };
  }
  /* a second place for every screen: spread around the name of its city */
  function arrange() {
    CITY.forEach(c => c.forEach((k, m) => Object.assign(ring.spots[k], c.length === 1 ? [Math.PI, L.tall ? 1.35 : 1.28, L.tall ? .30 : .34, 0] : [(L.tall ? [-.365, .365, -2.76, 2.76] : [-.68, .68, -2.36, 2.36])[m], 1.04, m > 1 && !L.tall ? .24 : 0, m > 1 ? .62 : 1])));
  }

  const BASE = { el: .3, az: 0, roll: 0, dist: 10, tx: 0, ty: .5, tz: 0, fov: .46, sx: 0, sy: 0, spin: 0, yaw: 0, pitch: 0, px: 0, py: 0, pz: 0, spread: 1, face: 0, size: .8, tilt: 0, base: .2, line: 0, head: 0, orb: 0, orbA: 0, gap: 0, gapA: 0, gapG: 0, weave: 0, weaveTo: 1, weaveAmp: .62, hue: .5, floor: 1, fog: .05, fade: .5, gx: 0, gy: 0, gs: 1.4, ga: .045, gb: .035, dust: .03, wordA: 0, wordW: 1.4, fillL: 0, fillR: 0, fillS: 0 };
  const KEYS = Object.keys(BASE), LISTS = ['lit', 'open', 'wire', 'dim', 'strip', 'pop', 'mess', 'tone', 'ghost', 'sweep', 'grp', 'rise', 'part'];
  const mix = (a, b, t) => { const o = {}; for (const k of KEYS) o[k] = lerp(a[k], b[k], t); return o; };
  const reach = (units, px, fov) => units * L.H / (2 * tan(fov) * px);           // distance at which so many units cover so many pixels
  const aim = (o, x, y) => { o.sx = 2 * x / L.W - 1; o.sy = 1 - 2 * y / L.H; o.gx = o.sx; o.gy = o.sy; return o; };

  const POSES = {
    opening() {
      const w = L.tall ? L.W * 1.35 : Math.min(L.W * .74, L.S * 1.12), el = L.tall ? .30 : .235, dist = reach(5.4 * R / 2.6, w, BASE.fov), y = L.S * (L.tall ? .80 : L.low ? .93 : .815);
      const back = (.78 * Math.cos(el) + R * Math.sin(el)) / (dist + R * Math.cos(el)) * L.H / (2 * tan(BASE.fov));      // how high the far screens reach: on a short phone the ring makes room for the button
      return aim({ ...BASE, el, ty: .3, base: .30, gs: .9, dist }, L.W / 2, L.tall ? Math.min(Math.max(y, L.cta + 16 + back), L.S * .95) : y);
    },
    above() { const r = L.tall ? Math.min(L.W * .37, (L.bio - L.bar - 20) / 2.3) : Math.min((L.end - L.say) / 2.5, L.S * .34); return aim({ ...BASE, el: Math.PI / 2 - .012, ty: 0, base: .42, dist: reach(R, r, BASE.fov) }, L.tall ? L.W / 2 : (L.say + L.end) / 2, L.tall ? (L.bar + L.bio) / 2 : L.S * .53); },
    /* a city: its name in the middle of the ring, its own projects around it */
    leg() {
      const w = L.tall ? Math.min(L.W * 1.8, L.S * .84) : Math.min(L.W * 1.02, L.S * 1.58), el = L.tall ? .96 : clamp(.43 + (1.6 - L.W / L.S) * .42, .43, .68), u = 6.9 * R / 2.6;
      return aim({ ...BASE, el, ty: .30, face: .8, size: .92 * R / 2.6, tilt: el * .75, base: .10, fog: .028, fade: .42, ga: .075, gb: .065, dust: .05, dist: reach(u, w, BASE.fov), wordW: (L.tall ? Math.min(L.W * .84, w * .56) : w * .50) * u / w / 2 }, L.W * (L.low ? L.W < 760 ? .575 : .55 : .5), L.bar + (L.S - L.bar) * (L.tall ? .46 : .51));
    },
    project(i) {
      const ph = ring.items[i].phones, spread = L.tall ? .80 : 1, w = ph ? 1.1 * spread + .56 : 1.68, h = ph ? 1.06 : .96, fov = L.tall ? .56 : .46;
      const room = L.tall ? L.tops[i] - L.bar : L.S - 116 - L.bar, px = L.tall ? Math.min(L.W * .94, room * .90 * w / h) : Math.min(L.W * .53, (L.end - L.col) * (ph ? .9 : 1), room * .95 * w / h);
      return aim({ ...BASE, el: .07, tz: R, ty: .56, fov, spread, dist: reach(w, px, fov), base: .10 }, L.tall ? L.W / 2 : (L.col + L.end) / 2, L.tall ? L.bar + room * .50 : L.S * .485 + (L.bar - 56) / 2);
    },
    circle() {
      if (L.low) return aim({ ...BASE, el: .60, ty: .5, face: 1, size: .9, tilt: .48, base: .35, dist: reach(7.3, Math.min(L.W * .5, (L.S - 14 - L.bar) * 1.7), BASE.fov), fade: .35, fog: .028, ga: .06, gb: .05, dust: .05 }, L.W * .72, L.S * .56 + (L.bar - 56) / 2);
      const el = L.tall ? .86 : .66, room = L.S - L.bar - 67, w = L.tall ? Math.min(L.W * .97, (L.list - L.bar) * 1.35) : Math.min(L.W * .84, room / .606);      // room for nine screens and the names under them, without one covering the other
      return aim({ ...BASE, el, ty: .5, face: 1, size: L.tall ? 1.0 : .78, tilt: el * .8, base: .35, dist: reach(7.3, w, BASE.fov), fade: .35, fog: .028, ga: .06, gb: .05, dust: .05 }, L.W / 2, L.tall ? L.bar + (L.list - L.bar - 10) * .52 : L.bar + 18 + (room - w * .606) / 2 + w * .248);
    },
    /* the last ring lies around the portrait, wherever the page has put it */
    closing() { const r = halo.firstElementChild.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2; return aim({ ...BASE, el: Math.PI / 2 - .012, ty: 0, base: .4, line: 1, head: N + .05, dist: reach(R, r.width * .74, BASE.fov), ga: .09, gb: .08, dust: .05 }, x, y); }
  };
  const TURN = [-.50, .34, -.44, .50, -.42, .34, -.50, .48, -.36];                // which way each screen opens

  /* how bright a screen is, by its distance from the front: the one on the left makes room for the words */
  const SHADE = [[-4.5, .4], [-2.6, .4], [-2, .2], [-1.3, 0], [-.62, 0], [-.3, .5], [0, 1], [.4, .7], [1, .36], [2, .3], [4.5, .4]];
  const shade = r => { r -= N * Math.round(r / N); let i = 1; while (i < SHADE.length - 1 && SHADE[i][0] < r) i++; const [a, b] = [SHADE[i - 1], SHADE[i]]; return lerp(a[1], b[1], clamp((r - a[0]) / (b[0] - a[0]))); };

  /* where the spark is: it draws the ring while it moves, and between two cities it flies */
  const FLIGHT = [null, [.16, .72, 1.35], [.16, .72, 1.35]];
  function spark(u, j, q, c) {
    if (j === 0) return { f: 0, y: .03, t: 0 };
    if (j > 0) { const [a, b, h] = FLIGHT[j], t = smooth(a, b, q), from = CITY[j][0]; return { f: lerp(from - .55, from + .55, t), y: .03 + 4 * t * (1 - t) * h, t }; }
    const k = Math.min(N - 1, Math.floor(u)), v = u - k, list = CITY[cityOf(k)]; let f = u;
    if (list.length > 1 && list[list.length - 1] === k) f = Math.min(f, k + .45); if (k && list[0] === k) f = Math.max(f, k + .55); if (k === N - 1) f = lerp(Math.min(f, N - .14), N, smooth(.02, .24, c));
    return { f, y: .03, t: 0 };
  }
  const point = (f, y, spin) => { const a = spin + (f - .5) * SEG; return [Math.sin(a) * R, y, Math.cos(a) * R]; };

  let pointer = { x: 0, y: 0, tx: 0, ty: 0 }, hover = -1, drift = 0, home = 0, orbit = -.9, twist = 0, fling = 0, born = 0;
  const now = { at: -1, step: -1, zone: '' };

  function compute(y, t) {
    const S = L.S, P = L.P, J = L.J, A = {}; for (const k of LISTS) A[k] = new Float32Array(N); A.dim.fill(1); A.tone.fill(1); A.rise.fill(1); A.part.fill(9); drawnPart.forEach((d, k) => { if (d) A.part[k] = d; });
    if (y > L.C - S * .92) {                                                         // the last ring, woven from the visit
      const r = halo.getBoundingClientRect(), k = smooth(S * .98, S * .55, r.top + r.height * .4), o = POSES.closing();
      o.gap = link.gap; o.gapA = link.at; o.gapG = link.glow; o.weave = smooth(.05, .5, k); o.weaveTo = link.drawn; o.spin = -drift; A.strip.fill(1); A.dim.fill(.85); return { o, A, zone: 'closing', near: k, spark: [0, 0, 0, 0], trail: [], word: -1 };
    }
    const d = y - L.T, a = smooth(.04 * S, .96 * S, y), b = soft((d + .80 * S) / (.90 * S)), last = L.last, c = ease(d, last - .06 * P, last + .98 * S), { u, j, q } = walk(d);
    /* the ring turns one screen per project. In a city it stops halfway, so the path itself is in front */
    let turn = -.5 + c, g = 0; const into = [], out = [];
    CITY.forEach((list, n) => {
      const at = legAt(n), go = begin(list[0]); into[n] = n ? ease(d, at - .10 * P, at + .34 * J) : 1; out[n] = ease(d, at + .63 * J, go + .08 * P);
      turn += .5 * ease(d, at + .66 * J, go + .11 * P) + (n ? .5 * ease(d, at - .09 * P, at + .34 * J) : 0); g = Math.max(g, into[n] * (1 - out[n]));
      list.slice(1).forEach(k => { turn += ease(d, begin(k) - .08 * P, begin(k) + .11 * P); });
    });
    if (!c) turn = Math.min(turn, N - 1);
    const i = clamp(Math.round(turn), 0, N - 1), v = u - i;

    const at = clamp(Math.floor(turn), 0, N - 1), f = clamp(turn - at); let o = POSES.project(at); if (f > 0 && at < N - 1) o = mix(o, POSES.project(at + 1), f);
    const e = smooth(.39, .53, v) * (1 - smooth(.665, .775, v)), m = smooth(.02, .16, v) * (1 - smooth(.35, .50, v)), z = smooth(.70, .82, v) * (1 - smooth(.93, 1.0, v)), big = ring.items[i].phones, side = L.tall ? 0 : 1;
    o.yaw = TURN[i] * (e + .42 * m) + (.5 - clamp(v)) * .12 * (1 - e) * smooth(.02, .16, v) * (1 - smooth(.86, 1, v)); o.pitch = .15 * e + .05 * m; o.pz = .10 * e + .20 * z; o.dist *= 1 + (big ? L.tall ? .19 : .11 : .07) * e + (big ? .13 : .10) * m; o.px = -.04 * Math.sign(TURN[i]) * e * side; o.sx += (TURN[i] < 0 ? .035 : big ? .01 : -.03) * e * side;
    if (g > 0) o = mix(o, POSES.leg(), g);
    if (b < 1) { const first = a < 1 ? mix(POSES.opening(), POSES.above(), a) : POSES.above(); o = b > 0 ? mix(first, o, b) : first; }
    if (c > 0) o = mix(o, POSES.circle(), c);

    /* the spark and the line it leaves behind */
    const free = .16 - drift - y / S * .3; if (b <= 0 || b >= 1) home = TAU * Math.round(free / TAU);
    o.spin = lerp(free, home, b) - turn * SEG * b + twist * c;
    const s = spark(u, j, q, c), goal = TAU * Math.round(orbit / TAU), ang = lerp(orbit, goal, b), whole = c >= .24, trail = [];
    let sp = b < 1 ? [Math.sin(ang) * R, .03, Math.cos(ang) * R] : point(s.f, s.y, o.spin);
    if (s.t > 0 && s.t < 1) for (let k = 1; k <= 26; k++) { const w = spark(u, j, Math.max(q - k * .013, 0), c); trail.push([...point(w.f, w.y, o.spin), smooth(0, .12, w.t)]); }
    const power = b < 1 ? lerp(1, .5, b) : j === 0 ? lerp(.5, 1.15, smooth(.10, .34, q)) : whole ? 1 - smooth(.26, .62, c) : j > 0 ? 1.15 : .8;
    o.head = whole ? N + .05 : s.f; o.line = b; o.orb = ang; o.orbA = 1.25 * (1 - b); o.base = lerp(o.base, L.tall ? .09 : .08, b * (1 - c)); if (c > 0) o.base = lerp(o.base, .4, c);

    /* the first two seconds: the spark draws the ring, every screen appears as it passes */
    const drawn = born < 1.35 && b < 1 ? (N + .05) * soft(born) : N + 1, set = clamp((born - 1) / .35);
    if (drawn < N + 1) { const w = 1 - b; o.head = lerp(o.head, drawn, w); o.line = Math.max(o.line, w * (1 - set)); o.base *= lerp(1, set, w); o.orbA *= set; if (born < 1) sp = point(drawn, .03, o.spin); }

    /* the name of the city */
    if (j >= 0) {
      const inn = j ? smooth(.04, .24, q) : smooth(-.02, .20, q), off = 1 - smooth(.66, .82, q), w = smooth(.16, .50, q) * .62;
      o.wordA = inn * off; o.fillL = j ? -1 : .5 - w; o.fillR = j ? smooth(FLIGHT[j][1] - .07, FLIGHT[j][1] + .03, q) * 1.3 - .02 : .5 + w; o.fillS = j ? 1 : 0;
    }

    for (let k = 0; k < N; k++) {
      const w = u - k, r = k + o.spin * N / TAU, n = Math.abs(r - N * Math.round(r / N)), n0 = cityOf(k), m0 = CITY[n0].indexOf(k), leg = legAt(n0), next = CITY[n0 + 1] ? legAt(n0 + 1) : 1e9;
      const here = drawn < N + 1 ? smooth(k - .1, k + .9, drawn) : 1, glimpse = (1 - smooth(.40, 1.02, n)) * (1 - b) * (1 - a * .9) * here;             // in the opening, each screen wakes up while it passes the front
      const on = smooth(.39, .53, w), past = smooth(.96, 1.12, w);
      A.lit[k] = Math.max(on * lerp(1, .55, Math.max(past, w > .5 ? g : 0)), .92 * glimpse, smooth(.14 + n * .055, .46 + n * .055, c));
      A.open[k] = smooth(.02, .15, w) * (1 - smooth(.665, .775, w)); A.mess[k] = 1 - smooth(.35, .53, w); A.tone[k] = smooth(.38, .54, w);
      A.wire[k] = smooth(.02, .14, w) * (1 - smooth(.70, .79, w)) * lerp(.4, 1, on); A.sweep[k] = clamp((w - .74) / .22);
      A.dim[k] = lerp(1, shade(k - turn), b * (1 - c) * (1 - g));
      A.ghost[k] = (1 - on) * lerp(lerp(.50, .10, a), lerp(.30, .62, g), b) * (1 - c) * here;
      A.strip[k] = Math.max(clamp(o.head - k), .8 * glimpse, c) * lerp(1, .9, b);
      /* a city shows only the work that was done there: its screens rise out of the floor when it opens and sink when it is left */
      const come = ease(d, leg + (.02 + m0 * .07) * J, leg + (.30 + m0 * .07) * J), leave = ease(d, next - .07 * P, next + (.10 + m0 * .03) * J);
      A.rise[k] = Math.max(1 - smooth(.04, .46, b), come * (1 - leave), smooth(.10 + n * .035, .46 + n * .035, c));
      A.grp[k] = b > .5 && d < begin(CITY[n0][0]) + .2 * P ? 1 - out[n0] : 0;
    }
    drawnPart.forEach((d, k) => { if (d) { const w = u - k; A.part[k] = lerp(1.35, d, Math.max(smooth(.70, .88, w), 1 - smooth(.30, .40, w))); } });
    if (c > .6) for (let k = 0; k < N; k++) { A.pop[k] = k === hover ? 1 : now.reach && hover < 0 ? now.reach[k] : 0; A.open[k] = k === hover ? .42 : 0; if (hover >= 0 && k !== hover) A.dim[k] = .42; }
    const zone = c > .55 ? 'circle' : b < .4 ? 'top' : b < .9 ? 'way' : g > .32 ? 'leg' : 'project';
    return { o, A, a, b, c, g, u, i, v, j, q, zone, edge: lerp(L.tops[at], L.tops[Math.min(at + 1, N - 1)], f), spark: [...sp, power], trail, word: j >= 0 && b > .1 ? j : -1, done: whole };
  }

  /* ---------- "Let's connect": the last ring is the visitor's own. It arrives with one last gap, and their hand closes it */
  const link = { gap: 1.1, at: 1.25, glow: 0, joined: false, since: 0, drawn: 0 }, mailto = $('.mail a');
  function connect(near, dt) {
    if (near < .02) { link.joined = false; link.since = 0; link.drawn = 0; link.at = L.tall ? 2.6 : 1.25; contact.classList.remove('joined'); if (!link.woven) weave(); link.woven = near > 0; }
    link.drawn = Math.min(1.05, link.drawn + (near > .45 ? dt * .42 : 0)); link.since = near > .9 ? link.since + dt : 0;
    let close = 0; if (cursor.on) { const r = mailto.getBoundingClientRect(), dx = Math.max(r.left - cursor.x, 0, cursor.x - r.right), dy = Math.max(r.top - cursor.y, 0, cursor.y - r.bottom); close = 1 - smooth(0, L.S * .40, Math.hypot(dx, dy)); }
    if (!link.joined && link.drawn > .95 && (close > .985 || contact.contains(document.activeElement) || link.since > (cursor.fine ? 6 : 3))) join();
    const want = link.joined ? 0 : lerp(1.5, lerp(.42, .07, close), near); link.gap += (want - link.gap) * (1 - Math.exp(-dt * (link.joined ? 9 : 4.5)));
    const f = cursor.on && !link.joined && close < .9 ? ring.floor(cursor.x, cursor.y) : null; if (f && Math.hypot(f[0], f[1]) > .5) { let a = Math.atan2(f[0], f[1]); a += TAU * Math.round((link.at - a) / TAU); link.at += clamp(a - link.at, -1, 1) * (1 - Math.exp(-dt * 2.2)); }
    link.glow += ((link.joined ? 0 : near * lerp(.55, 1.3, close)) - link.glow) * (1 - Math.exp(-dt * 5));
  }
  function join() {
    link.joined = true; contact.classList.add('joined'); ring.ripple(Math.sin(link.at) * R, Math.cos(link.at) * R, 1); ring.pluck(link.at, .05);
  }
  /* the visit is remembered as a line: where the hand was, and how fast the page moved. It never leaves the page */
  const visit = []; let noted = 0;
  function note(t) {
    if (t - noted < 45 || sheet.open) return; noted = t; const x = cursor.on ? cursor.x / L.W : .5, y = cursor.on ? cursor.y / L.S : .5, l = visit[visit.length - 1];
    if (l && Math.abs(l[0] - x) + Math.abs(l[1] - y) < .006 && Math.abs(rush) < .01) return; visit.push([x, y, .5 + rush * .5]); if (visit.length > 5000) visit.splice(0, 1000);
  }
  function weave() {
    const n = 512, m = visit.length, v = new Float32Array(n * 3).fill(.5), raw = [0, 1, 2].map(() => new Float32Array(n)); if (m > 8) for (let k = 0; k < n; k++) { const p = k / n * (m - 1), i = Math.floor(p), f = p - i; for (let c = 0; c < 3; c++) raw[c][k] = lerp(visit[i][c], visit[Math.min(m - 1, i + 1)][c], f) - .5; }
    for (let c = 0; c < 3; c++) { let mean = 0, most = .08; const o = new Float32Array(n); for (let k = 0; k < n; k++) mean += raw[c][k] / n; for (let k = 0; k < n; k++) { let q = 0, w = 0; for (let h = -9; h <= 9; h++) { const g = Math.exp(-h * h / 24); q += (raw[c][(k + h + n) % n] - mean) * g; w += g; } o[k] = q / w; most = Math.max(most, Math.abs(o[k])); } for (let k = 0; k < n; k++) v[k * 3 + c] = .5 + o[k] / most * (.40 - c * .07); }
    ring.weave(v);
  }

  /* ---------- one frame */
  let ys = scrollY, last = 0, wake = 3, hop = null, slow = 0, count = 0, rush = 0, dive = 0, before = null;
  const cursor = { x: 0, y: 0, on: false, fine: matchMedia('(hover: hover) and (pointer: fine)').matches, seen: 0, last: 0, drag: null };
  const pose = () => ({ o: Object.fromEntries(KEYS.map(k => [k, ring.pose[k]])), A: Object.fromEntries(LISTS.map(k => [k, ring.pose[k].slice()])), s: ring.pose.spark.slice() });
  function frame(t) {
    requestAnimationFrame(frame);
    const quietly = t - cursor.last > 20000 && scrollY === ys && !hop; if (quietly && (now.skip = !now.skip)) return;
    const dt = Math.min(.05, (t - last) / 1000 || .016), raw = t - last; last = t; if (scrollY !== ys) cursor.last = t;
    const y = scrollY, S = L.S, shown = y < L.X || y > L.C - S, was = ys;
    if (born < 1.35) { const was = born; born += dt / 2.3 * (scrollY > 60 ? 3 : 1); if (was < 1 && born >= 1) orbit = ring.pose.spin + (N - .5) * SEG; }
    if (!(now.b > 0)) drift += dt * .11; orbit += dt * (now.b > .02 ? .25 : .95);
    if (!cursor.drag) fling *= Math.exp(-dt * 1.5); if (now.zone === 'circle') twist += fling * dt; else if (!(now.c > 0)) twist = fling = 0; if (now.zone === 'closing') drift += dt * .02;
    if (Math.abs(y - ys) > S * 1.25) { hop = { ...pose(), t: 0 }; ys = y; }              // a jump: the ring flies straight to the new place
    ys += (y - ys) * (1 - Math.exp(-dt * 11)); if (Math.abs(y - ys) < .25) ys = y;
    rush += (clamp((ys - was) / dt / S / 2.6, -1, 1) * (hop ? 0 : 1) - rush) * (1 - Math.exp(-dt * 7)); note(t);
    pointer.x += (pointer.tx - pointer.x) * (1 - Math.exp(-dt * 4.2)); pointer.y += (pointer.ty - pointer.y) * (1 - Math.exp(-dt * 4.2));
    sections(ys);
    if (!shown || (sheet.open && dive > .995)) { if (now.shown !== false) { canvas.style.visibility = 'hidden'; now.shown = false; } return; }
    if (now.shown !== true) { canvas.style.visibility = ''; now.shown = true; wake = 3; }

    lead(t, dt);
    const s = compute(ys, t); if (s.zone === 'closing' || now.near) connect(s.near || 0, dt); now.near = s.near || 0; now.c = s.c || 0;
    const floats = s.zone === 'project' && (s.v < .56 || s.i === N - 1), dived = Math.abs((sheet.open ? 1 : 0) - dive) > .002;
    const moving = ys !== y || hop || s.zone !== 'project' || dived || (t - cursor.last < (floats ? 20000 : 4500) && (floats || ring.busy)) || Math.abs(rush) > .002 || Math.abs(pointer.tx - pointer.x) + Math.abs(pointer.ty - pointer.y) > .002;
    now.b = s.b; text(s);
    const p = ring.pose;
    const fresh = ring.items.some(it => it.dev.some(d => d.gl && d.show < 1));
    if (!moving && wake <= 0 && !fresh && !A_changes(s.A)) return;
    if (hop) { hop.t += dt / .95; const e = soft(hop.t); hop.o.spin += TAU * Math.round((s.o.spin - hop.o.spin) / TAU); hop.o.orb += TAU * Math.round((s.o.orb - hop.o.orb) / TAU); s.o = mix(hop.o, s.o, e); for (const k of LISTS) if (k !== 'grp') for (let i = 0; i < N; i++) s.A[k][i] = lerp(hop.A[k][i], s.A[k][i], e); s.spark = s.spark.map((v, k) => lerp(hop.s[k], v, e)); if (hop.t >= 1) hop = null; }
    wake--;
    for (const k of KEYS) p[k] = s.o[k];
    for (const k of LISTS) for (let i = 0; i < N; i++) { const gentle = k === 'pop' || ((k === 'dim' || k === 'open') && s.zone === 'circle'); p[k][i] = gentle && !hop ? lerp(p[k][i], s.A[k][i], 1 - Math.exp(-dt * 10)) : s.A[k][i]; }
    p.spark = s.spark; p.trail = s.trail; p.word = s.word; p.rush = rush;
    p.fog *= Math.min(1, 10 / p.dist);
    p.act = s.i === undefined ? -1 : s.c > .5 || s.b < 1 ? -1 : s.i;
    const look = s.zone === 'project' ? 1 : s.zone === 'top' ? 1.5 : 1.9; p.az += pointer.x * .055 * look; p.el += pointer.y * .032 * (s.zone === 'closing' ? -1 : look); p.el = Math.min(p.el, Math.PI / 2 - .004); p.roll = -rush * .018 * (s.zone === 'closing' ? 0 : 1);
    if (p.act >= 0) { p.yaw += pointer.x * .07; p.pitch += pointer.y * .045; }
    /* opening a case study: the camera goes through the glass while the sheet comes up */
    dive += ((sheet.open && !sheet.classList.contains('bye') ? 1 : 0) - dive) * (1 - Math.exp(-dt * 8)); if (dive > .001) { p.dist *= 1 - .42 * dive * (s.zone === 'project' ? 1 : .5); p.roll += .015 * dive; }
    p.glow[0] = p.gx; p.glow[1] = p.gy; p.glow[2] = p.gs; p.amt[0] = p.ga; p.amt[1] = p.gb;
    ring.items.forEach((it, i) => { it.pull = p.open[i] * (1 - p.pop[i]) * (1 - .45 * p.mess[i]); });
    /* the moment the ring is whole */
    if (s.done && before === false && !hop) { const q = s.spark; ring.ripple(q[0], q[2], 1); ring.pluck(Math.atan2(q[0], q[2]), .045); } before = s.done === undefined ? null : s.done;
    ring.draw(dt); overlay(s);
    if (!root.classList.contains('lit')) root.classList.add('lit');

    /* keeps the motion fluid: lowers the resolution a little when the graphics chip cannot keep up */
    if (raw < 100 && !quietly && document.hasFocus()) { slow += raw > 24 ? 1 : 0; if (++count >= 50) { if (slow > 30 && L.q > .55) { L.q -= .15; layout(); } slow = count = 0; } }
  }
  const A_changes = A => { const p = ring.pose; for (const k of LISTS) for (let i = 0; i < N; i++) if (Math.abs(p[k][i] - A[k][i]) > .004) return true; return false; };

  /* ---------- the visitor's light. Until a hand appears, it wanders over the opening by itself */
  let side = 0, glare = 0; const headline = $('h1 > span');
  function lead(t, dt) {
    const alone = !cursor.on && now.zone === 'top' && t - cursor.seen > 1500 && scrollY < L.S * .5;
    if (alone) { const k = t / 1000, x = L.W * (.5 + (L.tall ? .36 : .33) * Math.sin(k * .62 + .6)), y = L.S * (L.tall ? .78 : .74) + L.S * .11 * Math.sin(k * .97); ring.hand(x, y, true); }
    else ring.hand(cursor.x, cursor.y, cursor.on && !sheet.open);
    if (now.zone === 'top' && cursor.fine && scrollY < L.S) { const r = headline.getBoundingClientRect(), w = cursor.on ? 1 : 0; glare += (w - glare) * (1 - Math.exp(-dt * 6)); if (glare > .01 || now.glare) { headline.style.setProperty('--lx', (cursor.x - r.left).toFixed(0) + 'px'); headline.style.setProperty('--ly', (cursor.y - r.top).toFixed(0) + 'px'); headline.style.setProperty('--lr', (1 + 280 * glare).toFixed(0) + 'px'); now.glare = glare > .01; } }
    /* crossing the line plucks it */
    if (cursor.on && !cursor.drag && (now.zone === 'closing' || now.zone === 'circle' || (now.zone === 'top' && now.above))) {
      const f = ring.floor(cursor.x, cursor.y); if (f) { const r = Math.hypot(f[0], f[1]) - R, n = Math.sign(r), v = Math.abs(r - (now.off || 0)) / Math.max(dt, .008); if (side && n !== side && Math.abs(r) < .5 && v > .5) ring.pluck(Math.atan2(f[0], f[1]), .008 + v * .0035); side = n; now.off = r; }
    } else side = 0;
    /* in the full circle, the screens near the hand come closer, like the icons in a dock */
    if (now.zone === 'circle' && cursor.on && cursor.fine) { now.reach = now.reach || new Float32Array(N); for (let k = 0; k < N; k++) { const q = ring.outline(k); let x = 0, y = 0; for (const c of q) { x += c[0] / q.length; y += c[1] / q.length; } const w = clamp(1 - Math.hypot(x - cursor.x, y - cursor.y) / (L.W * .24)); now.reach[k] = w * w * .55; } } else now.reach = null;
  }

  /* ---------- the words that go with the pose */
  function text(s) {
    const on = s.zone === 'project' && s.c < .28 ? s.i : -1, step = s.v < .345 ? 0 : s.v < .685 ? 1 : 2, leg = s.word;
    if (now.zone !== s.zone) { now.zone = s.zone; all.classList.toggle('on', s.zone === 'circle'); dock.classList.toggle('on', s.zone === 'project' || (L.tall && s.zone === 'circle')); root.classList.toggle('grab', s.zone === 'circle'); hover = -1; stage.classList.remove('act'); }
    now.above = s.a > .9;
    const shown = leg < 0 ? 0 : Math.round(clamp((s.o.wordA - .3) / .5) * 50) / 50; if (now.leg !== leg || now.shownLeg !== shown) { now.leg = leg; now.shownLeg = shown; legs.forEach((l, k) => { l.style.opacity = k === leg ? shown : 0; }); }
    if (now.at !== on || now.step !== step) {
      projects.forEach((p, k) => { p.classList.toggle('on', k === on); p.classList.toggle('past', on >= 0 ? k < on : s.u > k + .5); });
      if (on >= 0) steps[on].li.forEach((l, k) => { l.classList.toggle('on', k === step); $('button', l).setAttribute('aria-expanded', k === step); });
      docks.forEach((d, k) => k === on ? d.setAttribute('aria-current', 'true') : d.removeAttribute('aria-current'));
      now.at = on; now.step = step;
      $$('.round', dock).forEach((b, k) => { b.disabled = k === 0 ? on === 0 : s.zone === 'circle'; });
    }
    if (s.u !== undefined) {
      if (L.tall && Math.round(s.edge) !== now.edge) { now.edge = Math.round(s.edge); pin.style.setProperty('--edge', now.edge - 64 + 'px'); }
      const veil = (smooth(.5, 1, s.b) * (1 - s.c) * (1 - s.g)).toFixed(3); if (veil !== now.veil) { now.veil = veil; pin.style.setProperty('--veil', veil); }
      const u = Math.round(s.u * 250) / 250 + (s.c > .3 ? 1 : 0);
      if (u !== now.u) {
        now.u = u;
        docks.forEach((d, k) => { const f = s.c > .3 ? 1 : clamp((u - k) * 1.03); if (d.k !== f) { d.style.setProperty('--k', f.toFixed(3)); d.k = f; if (f > .52 && on === k && !seen.has(k)) { seen.add(k); keep('seen', seen); status(); } } });
        if (on >= 0) steps[on].box.style.setProperty('--k', clamp((s.v - .02) / .93).toFixed(3));
      }
      /* the introduction */
      const k = (ys - L.I) / (L.S * 1.7);
      if (k > -.6 && k < 1.6) {
        const f = smooth(-.26, -.04, k); if (f !== now.fade) { blurb.style.opacity = f.toFixed(3); now.fade = f; }
        const lit = clamp((k - .02) / .66) * (words.length + 4);
        words.forEach((w, i) => { const o = lerp(.5, 1, clamp((lit - i) / 5)); if (w.o !== o) { w.style.setProperty('--o', o.toFixed(2)); w.o = o; } });
        facts.forEach((f, i) => { const o = smooth(.60 + i * .07, .74 + i * .07, k); if (f.o !== o) { f.style.setProperty('--o', o.toFixed(2)); f.o = o; } });
      }
    }
  }

  /* ---------- things on the page that are pinned to a place in the scene */
  function overlay(s) {
    const show = s.zone === 'top' || s.zone === 'way' ? smooth(.72, .99, s.a) * (1 - smooth(.03, .36, s.b)) : 0;
    if (show > 0) { const c = ring.screen(0, 0, 0), e = ring.screen(R, 0, 0), r = Math.hypot(e[0] - c[0], e[1] - c[1]) * 1.24; face.style.cssText = `opacity:${show.toFixed(3)};transform:translate(${c[0].toFixed(1)}px,${c[1].toFixed(1)}px) scale(${(r / 240 * lerp(.9, 1, show)).toFixed(4)}) perspective(700px) rotateX(${(-pointer.y * 7).toFixed(2)}deg) rotateY(${(pointer.x * 8).toFixed(2)}deg) translate(-50%,-50%);transform-origin:0 0`; now.face = true; }
    else if (now.face) { face.style.opacity = 0; now.face = false; }
    if (s.word >= 0 && legs[s.word]) { const p = ring.pose, h = p.wordW * .385, c = ring.screen(0, h * Math.cos(p.el * .62) + .03, -h * Math.sin(p.el * .62)); legs[s.word].style.transform = `translate(${c[0].toFixed(1)}px,${c[1].toFixed(1)}px) translate(-50%,-100%)`; }
    const lab = s.zone === 'project' && s.A && ring.pose.open[s.i] > .93 && ring.pose.mess[s.i] < .04 ? ring.items[s.i].labels : null;
    const taken = [];
    notes.forEach((n, k) => {
      const l = lab && lab[k]; let on = !!l && (!L.tall || taken.length < 2) && !(L.low && l[4]);
      if (on) {
        const q = ring.part(s.i, l[0], l[1], l[3] ? .62 : -.62, l[4] ? -.8 : .8); n.classList.toggle('low', !!l[4]); if (n.k !== s.i) { n.lastChild.textContent = l[2]; n.k = s.i; n.w = n.lastChild.offsetWidth; }
        const flip = q[0] + n.w > L.W - 24 ? true : L.tall && q[0] - n.w > 12 ? !!l[3] : false; n.classList.toggle('r', flip);
        n.style.transform = `translate(${q[0].toFixed(1)}px,${q[1].toFixed(1)}px)`; n.style.transitionDelay = k * 90 + 'ms';
        const x = q[0] + (flip ? 16 - n.w : -16), z = q[1] + (l[4] ? 60 : -60) * (L.tall ? .6 : 1); on = x > 4 && z > L.bar + 18 && z + 18 < L.tops[s.i] && !taken.some(t => Math.abs(t[1] - z) < 36 && x < t[0] + t[2] + 8 && t[0] < x + n.w + 8); if (on) taken.push([x, z, n.w]);
      } else n.style.transitionDelay = '0ms';
      n.classList.toggle('on', on);
    });
    if (s.zone === 'circle') {
      const c = ring.screen(0, .5, 0); all.style.setProperty('--ty', c[1].toFixed(0) + 'px');
      if (!L.tall && !L.low) tags.forEach((t, k) => { const q = ring.outline(k); let x = 0, b = 0, w = 0; for (const v of q) { x += v[0] / q.length; w += v[2] / q.length; b = Math.max(b, v[1]); } t.style.transform = `translate(${x.toFixed(1)}px,${(b - 3).toFixed(1)}px)`; t.style.zIndex = Math.round(100 - w * 5); });
    }
  }

  /* ---------- the parts of the page without the ring */
  function sections(y) {
    let c = tones[0], d = c; for (const t of tones) { if (t.y <= y + 30) c = t; if (t.y <= y + L.S * .4) d = t; }
    if (now.tone !== c.tone) { now.tone = c.tone; bar.dataset.tone = c.tone; }
    const id = d.nav || d.id; if (now.id !== id) { now.id = id; links.forEach((a, k) => k === id ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current')); }
  }

  /* ---------- moving to a place on the page */
  const main = $('main');
  function go(y, quiet) {
    y = Math.max(0, Math.round(y)); const far = Math.abs(y - scrollY) > L.S * 1.2;
    if (!far && !calm) return scrollTo({ top: y, behavior: 'smooth' });
    scrollTo({ top: y, behavior: 'instant' });
    if (!calm && !quiet) main.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 420, easing: 'ease-out' });
  }
  let ride = 0;
  function play(want, to, delay, ms) {                                              // only if the page is still where the click has put it
    const me = ++ride, stop = () => { ride++; for (const k of ['wheel', 'touchstart', 'keydown', 'pointerdown']) removeEventListener(k, stop); };
    for (const k of ['wheel', 'touchstart', 'keydown', 'pointerdown']) addEventListener(k, stop, { passive: true });
    setTimeout(() => {
      const from = scrollY, t0 = performance.now(); let y = from;
      const on = t => { if (me !== ride) return; if (Math.abs(scrollY - y) > 4) return stop(); const k = clamp((t - t0) / ms); y = Math.round(lerp(from, to, soft(k))); scrollTo({ top: y, behavior: 'instant' }); if (k < 1) requestAnimationFrame(on); else stop(); };
      if (me === ride && Math.abs(from - want) < 6) requestAnimationFrame(on); else if (me === ride) stop();
    }, delay);
  }
  const place = (i, v = .2) => L.T + (i >= N ? L.last + L.S * 1.0 : begin(i) + v * L.P);
  function target(id) {
    if (live && id.startsWith('p-')) return place(projects.findIndex(p => p.id === id));
    if (live && id === 'work') return L.T + L.J * .52;
    if (live && id === 'about') return L.I + L.S * 1.0;
    const e = document.getElementById(id); if (!e) return null;
    return id === 'top' ? 0 : top(e) - (e.closest('.jobs, .projects') || id === 'profile' ? L.bar + 32 : L.bar - 56);
  }

  /* ============ 2. the case study sheet ============ */
  const sheet = $('#sheet'), panel = $('.panel'), body = $('.body'), next = $('.next'), shelf = $('#cases');
  const head = $('.sheet-bar'), big = names, small = $$('.case.little').map(c => c.id);
  let current = null, opener = null, started = '', quiet = 0, guard = 0, edge = 0, wait = 0, fold = 0;
  const past = (how, id) => { try { if (how === 'push') history.scrollRestoration = 'manual'; history[how + 'State'](id ? { sheet: id } : null, '', id ? '#' + id : location.pathname + location.search); return true; } catch (e) { return false; } };

  function fill(id) {
    const art = cases.get(id), list = big.includes(id) ? big : small, n = list[(list.indexOf(id) + 1) % list.length], d = cases.get(n).dataset;
    if (current) shelf.append(current); body.append(art); current = art; $$('img', art).forEach(i => { i.loading = 'eager'; });
    $('.sheet-bar b').textContent = art.dataset.name; $('.sheet-bar span').textContent = art.dataset.kind;
    next.href = '#' + n; next.dataset.to = n; $('b', next).textContent = d.name; $('.kind', next).textContent = d.kind; $('.peek', next).src = $('img', cases.get(n)).getAttribute('src'); $('.over', next).textContent = list === big ? 'Next project' : 'Next work';
    sheet.setAttribute('aria-label', art.dataset.name); const k = big.indexOf(id); if (k >= 0 && !done.has(k)) { done.add(k); seen.add(k); keep('read', done); keep('seen', seen); status(); } panel.scrollTop = 0; edge = 0; guard = performance.now() + 900; const t = $('h2', art); fold = t.offsetTop + t.offsetHeight - 30; progress();
  }
  function open(id, from) {
    if (sheet.open) return;
    opener = from || document.activeElement; root.style.overflow = 'hidden'; sheet.classList.remove('bye'); started = id; sheet.showModal(); fill(id); $('h2', current).focus({ preventScroll: true });
    const y = scrollY; requestAnimationFrame(() => requestAnimationFrame(() => { if (panel.scrollTop < 200) panel.scrollTop = 0; if (scrollY !== y) scrollTo({ top: y, behavior: 'instant' }); }));   // a browser may jump to the address part after '#'
  }
  /* the page behind moves on with the reader: closing leads back to the project that was read last */
  function follow(id) {
    if (id === started || !opener || !opener.isConnected) return;
    const k = big.indexOf(id), at = opener.closest('.proj, .all, #grid'); if (!at) return;
    if (at === grid) { opener = $(`a[href="#${id}"]`, grid); if (opener.offsetParent) opener.scrollIntoView({ block: 'center', behavior: 'instant' }); }
    else if (at === all) opener = $('a', tags[k]);
    else { opener = $('a', projects[k]); if (live) go(place(k, .85), true); else projects[k].scrollIntoView({ behavior: 'instant' }); }
  }
  function close() {
    if (!sheet.open || sheet.classList.contains('bye')) return;
    follow(current.id); quiet = performance.now() + 1500;
    sheet.classList.add('bye');
    setTimeout(() => sheet.close(), calm ? 0 : 310);
  }
  function tidy() {                                                                  // runs however the sheet was closed, also when the browser closed it by itself
    if (!current) return; if (!sheet.classList.contains('bye')) follow(current.id);
    sheet.classList.remove('bye'); shelf.append(current); current = null; root.style.overflow = ''; wake = 3; quiet = performance.now() + 900;
    if (opener && opener.isConnected) opener.focus({ preventScroll: true });
    if (cases.has(location.hash.slice(1))) { if (history.state && history.state.sheet) history.back(); else past('replace'); }
  }
  const leave = () => { if (history.state && history.state.sheet) history.back(); else { past('replace'); close(); } };
  function turn(id) {                                                                // to the next project, inside the sheet
    guard = performance.now() + 1500; body.classList.add('swap'); past('replace', id);
    setTimeout(() => { fill(id); panel.style.overflowY = 'hidden'; body.classList.remove('swap'); $('h2', current).focus({ preventScroll: true }); setTimeout(() => { panel.style.overflowY = ''; }, 420); }, calm ? 0 : 200);
  }
/* Felt is about things left unsaid: its insights come into focus as they are reached, by scrolling or by hand */
  const unsaid = $$('.learned li').map(l => ({ l, words: $$('h4 span', l) }));
  function clear() {
    if (!current || current.id !== 'felt' || calm) return; const h = panel.clientHeight;
    for (const { l, words } of unsaid) {
      const r = l.getBoundingClientRect(); if (r.bottom < -50 || r.top > h + 100) continue;
      words.forEach((e, k) => {
        const w = e.getBoundingClientRect(), read = smooth(h * (.90 - k * .06), h * (.62 - k * .06), w.top), near = cursor.on ? 1 - smooth(10, h * .2, Math.hypot(Math.max(w.left - cursor.x, 0, cursor.x - w.right), Math.max(w.top - cursor.y, 0, cursor.y - w.bottom))) : 0, v = Math.max(read, near);
        e.k = e.k === undefined ? v : e.k + (v - e.k) * .16; const f = (1 - e.k) * 13; e.style.setProperty('--a', lerp(.22, 1, e.k).toFixed(3)); e.style.setProperty('--f', f < .1 ? '0' : f.toFixed(1) + 'px');
      });
    }
  }
  (function watch() { if (sheet.open) clear(); requestAnimationFrame(watch); })();
  function progress() {
    const h = panel.clientHeight, y = panel.scrollTop, end = next.offsetTop - h; $('.sheet-bar .line').style.setProperty('--k', clamp(y / Math.max(1, end)).toFixed(4));
    const from = next.offsetTop - 64, k = clamp((y - from) / Math.max(1, panel.scrollHeight - h - from)); next.style.setProperty('--k', k.toFixed(3));
    const step = k - edge; edge = k; clearTimeout(wait); head.classList.toggle('stuck', y > fold);
    if (k > .992 && step < .5) wait = setTimeout(() => turn(next.dataset.to), Math.max(180, guard - performance.now()));
  }
  /* already at the very end: one more nudge down also continues */
  const nudge = e => { if (edge > .992 && performance.now() > guard && (e.deltaY > 0 || (['ArrowDown', 'PageDown', 'End', ' '].includes(e.key) && !e.target.closest('a,button')))) { clearTimeout(wait); turn(next.dataset.to); } };
  panel.addEventListener('wheel', nudge, { passive: true }); panel.addEventListener('keydown', nudge);
  panel.addEventListener('scroll', progress, { passive: true });
  $('#close').addEventListener('click', leave); sheet.addEventListener('close', tidy);
  sheet.addEventListener('cancel', e => { e.preventDefault(); leave(); });
  sheet.addEventListener('click', e => { if (e.target === sheet) leave(); });
  addEventListener('popstate', () => { const id = location.hash.slice(1); if (cases.has(id)) { if (sheet.open) fill(id); else open(id); } else { close(); try { history.scrollRestoration = 'auto'; } catch (e) { /* not available here */ } } });

  document.addEventListener('click', e => {
    const a = e.target.closest('a[href^="#"]'); if (!a || e.metaKey || e.ctrlKey || e.shiftKey) return;
    const id = a.hash.slice(1); bar.classList.remove('open'); $('.menu').setAttribute('aria-expanded', 'false');
    if (cases.has(id)) { e.preventDefault(); if (a === next) return turn(id); past('push', id); return open(id, a); }
    const y = target(id); if (y === null) return;
    e.preventDefault(); go(y, id.startsWith('p-') || (live && id === 'work'));
    if (live && id === 'work' && !a.classList.contains('skip')) play(Math.round(y), place(0, .15), 1300, 2300);
    if (a.classList.contains('skip')) $('.proj a').focus({ preventScroll: true });
  });

  /* ============ 3. small controls ============ */
  if (live) {
    const at = () => now.zone === 'circle' ? N : now.zone === 'leg' ? CITY[Math.max(0, now.leg)][0] - .5 : now.zone === 'project' && now.at < 0 ? N - .5 : Math.max(0, now.at);
    const move = d => { const i = clamp(d > 0 ? Math.floor(at() + 1) : Math.ceil(at() - 1), 0, N); go(place(i), true); if (i < N) say(`${i + 1} of ${N}, ${$('h3', projects[i]).textContent}`); else say('All nine projects'); };
    $$('.round', dock).forEach(b => b.addEventListener('click', () => move(+b.dataset.dir)));
    projects.forEach((p, i) => {
      steps[i].li.forEach((l, k) => $('button', l).addEventListener('click', () => go(place(i, [.2, .56, .85][k]), true)));
      p.addEventListener('focusin', e => { if (now.at !== i && performance.now() > quiet && e.target.matches(':focus-visible')) go(place(i, .2), true); });
    });
    addEventListener('keydown', e => {
      if (sheet.open || e.metaKey || e.ctrlKey || e.altKey || (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') || scrollY < L.T - L.S * .4 || scrollY > L.X - L.S * .5) return;
      e.preventDefault(); move(e.key === 'ArrowRight' ? 1 : -1);
    });
    const find = e => { const z = now.zone; if (z !== 'project' && z !== 'circle') return -1; const h = ring.hit(e.clientX, e.clientY); return z === 'project' && h !== now.at ? -1 : h; };
    const hold = e => { cursor.x = e.clientX; cursor.y = e.clientY; cursor.on = true; cursor.seen = cursor.last = performance.now(); };
    addEventListener('pointermove', e => {
      if (e.pointerType === 'touch') return;
      hold(e); pointer.tx = e.clientX / innerWidth * 2 - 1; pointer.ty = e.clientY / innerHeight * 2 - 1;
      if (now.shown === false || sheet.open || cursor.drag) return;
      const near = e.target.closest ? e.target : body, tag = near.closest('.all li'), h = tag ? tags.indexOf(tag) : near.closest('.stage') && !near.closest('a,button') ? find(e) : -1;
      stage.classList.toggle('act', h >= 0); if (hover !== h && now.zone === 'circle') { hover = h; wake = 60; }
    }, { passive: true });
    document.addEventListener('pointerleave', () => { cursor.on = false; cursor.seen = performance.now(); });
    /* on a touch screen the light follows the finger, also while it scrolls */
    const finger = e => { const t = e.touches[0]; if (t) hold(t); };
    addEventListener('touchstart', finger, { passive: true }); addEventListener('touchmove', finger, { passive: true });
    for (const k of ['touchend', 'touchcancel']) addEventListener(k, () => { cursor.on = false; cursor.seen = performance.now(); }, { passive: true });
    /* the full circle can be taken and spun, sideways, with its own weight */
    stage.addEventListener('pointerdown', e => { if (now.zone !== 'circle' || e.button || e.target.closest('button')) return; cursor.drag = { x: e.clientX, x0: e.clientX, t: performance.now(), id: e.pointerId, far: false }; fling = 0; });
    addEventListener('pointermove', e => {
      const g = cursor.drag; if (!g || e.pointerId !== g.id) return; const dx = e.clientX - g.x, now_ = performance.now(), dt = Math.max(.008, (now_ - g.t) / 1000); if (Math.abs(e.clientX - g.x0) > 7) { g.far = true; root.classList.add('grabbing'); hover = -1; }
      if (!g.far) return; const k = 1.5 / (L.W * .42); twist += dx * k; fling = lerp(fling, clamp(dx * k / dt, -7, 7), .35); g.x = e.clientX; g.t = now_; if (e.pointerType !== 'touch') hold(e);
    }, { passive: true });
    for (const k of ['pointerup', 'pointercancel']) addEventListener(k, () => { const g = cursor.drag; if (!g) return; cursor.drag = null; root.classList.remove('grabbing'); if (performance.now() - g.t > 90) fling = 0; if (g.far) now.spun = performance.now(); });
    stage.addEventListener('click', e => { if (performance.now() - (now.spun || -1e4) < 250) { e.preventDefault(); return; } if (e.target.closest('a,button') || getSelection().toString()) return; const h = find(e); if (h >= 0) { past('push', big[h]); open(big[h]); } }, true);
    stage.addEventListener('dragstart', e => e.preventDefault());
    tags.forEach((t, i) => { t.addEventListener('focusin', () => { hover = i; wake = 60; }); t.addEventListener('focusout', () => { hover = -1; wake = 60; }); });
  } else $$('.steps button').forEach(b => { b.tabIndex = -1; });

  $('.menu').addEventListener('click', e => { const o = bar.classList.toggle('open'); e.currentTarget.setAttribute('aria-expanded', o); });
  addEventListener('keydown', e => { if (e.key === 'Escape' && bar.classList.contains('open')) { bar.classList.remove('open'); $('.menu').setAttribute('aria-expanded', 'false'); $('.menu').focus(); } });
  document.addEventListener('pointerdown', e => { if (bar.classList.contains('open') && !bar.contains(e.target)) { bar.classList.remove('open'); $('.menu').setAttribute('aria-expanded', 'false'); } });

  /* depth, with a mouse: buttons lean towards the hand, pictures tilt under it, cards catch its light */
  if (!calm && cursor.fine) {
    let held = null; const rest = e => { e.classList.remove('lean'); for (const k of ['--tx', '--ty', '--rx', '--ry']) e.style.removeProperty(k); };
    document.addEventListener('pointermove', e => {
      if (e.pointerType !== 'mouse' || !e.target.closest) return;
      const button = e.target.closest('.btn:not(.mail .btn), .pill, .round'), link = e.target.closest('.grid a'), t = button || (link ? $('.pic', link) : e.target.closest('.card'));
      if (held && held !== t) { rest(held); held = null; } if (!t) return; held = t;
      const r = t.getBoundingClientRect(), x = clamp((e.clientX - r.left) / r.width), y = clamp((e.clientY - r.top) / r.height), set = (k, v) => t.style.setProperty(k, v);
      set('--x', (x * 100).toFixed(1) + '%'); set('--y', (y * 100).toFixed(1) + '%');
      if (button) { t.classList.add('lean'); set('--tx', ((x - .5) * 12).toFixed(1) + 'px'); set('--ty', ((y - .5) * 9).toFixed(1) + 'px'); }
      else if (link) { t.classList.add('lean'); set('--rx', ((.5 - y) * 9).toFixed(2) + 'deg'); set('--ry', ((x - .5) * 11).toFixed(2) + 'deg'); set('--tx', ((.5 - x) * 14).toFixed(1) + 'px'); set('--ty', ((.5 - y) * 10).toFixed(1) + 'px'); }
    }, { passive: true });
    document.addEventListener('pointerleave', () => { if (held) rest(held); held = null; });
  }

  /* galleries with arrows */
  $$('.strip').forEach(s => {
    const rail = $('.rail', s), b = $$('.round', s), state = () => { b[0].disabled = rail.scrollLeft < 8; b[1].disabled = rail.scrollLeft > rail.scrollWidth - rail.clientWidth - 8; };
    b.forEach(x => x.addEventListener('click', () => rail.scrollBy({ left: x.dataset.dir * rail.clientWidth * .75, behavior: calm ? 'auto' : 'smooth' })));
    rail.addEventListener('scroll', state, { passive: true }); state(); s.state = state;
  });

  /* independent work: filter and show all */
  const grid = $('#grid'), items = $$('li', grid), more = $('#all-work'); let show = 'all', full = false;
  function sift() {
    let n = 0; grid.classList.toggle('open', full || show !== 'all');
    items.forEach((l, i) => { const on = (show === 'all' || l.dataset.kind === show) && (full || show !== 'all' || i < 6), was = l.dataset.on !== '0'; l.classList.toggle('off', !on); l.classList.remove('new'); if (on && !was) { l.style.setProperty('--n', n++); void l.offsetWidth; l.classList.add('new'); } l.dataset.on = on ? 1 : 0; });
    more.hidden = full || show !== 'all'; more.parentElement.hidden = more.hidden; if (live) requestAnimationFrame(layout);
  }
  items.forEach((l, i) => { l.dataset.on = i < 6 ? 1 : 0; });
  $$('.tabs button').forEach(b => b.addEventListener('click', () => { show = b.dataset.show; $$('.tabs button').forEach(x => x.setAttribute('aria-pressed', x === b)); sift(); say(`${items.filter(l => l.dataset.on === '1').length} works shown`); }));
  more.addEventListener('click', () => { full = true; more.setAttribute('aria-expanded', 'true'); sift(); $('a', items[6]).focus({ preventScroll: true }); say('All 19 works shown'); });

  /* every picture is a drawing first. When it comes into view, light turns it into the design, once */
  if (!calm && 'IntersectionObserver' in window) {
    const pics = $$('.pic', grid), seenPic = new IntersectionObserver(list => {
      let n = 0; for (const e of list) if (e.isIntersecting) { const p = e.target; seenPic.unobserve(p); p.style.setProperty('--wait', n++ * 110 + 'ms'); p.style.setProperty('--at', `${30 + Math.random() * 40}% ${40 + Math.random() * 30}%`); requestAnimationFrame(() => p.classList.add('lit')); setTimeout(() => { p.classList.add('done'); const d = $('.drawing', p); if (d) d.remove(); }, 1900 + n * 110); }
    }, { threshold: .3 });
    pics.forEach(p => { const real = $('img', p), d = new Image(); d.className = 'drawing'; d.alt = ''; d.loading = 'lazy'; d.decoding = 'async'; d.width = real.width; d.height = real.height; d.src = real.getAttribute('src').replace('img/', 'draw/'); d.style.objectPosition = real.style.objectPosition; d.onerror = () => { d.remove(); p.classList.add('done'); }; real.classList.add('real'); p.prepend(d); seenPic.observe(p); });
  }

  /* contact */
  const copy = $('#copy'), mail = $('.mail a');
  copy.addEventListener('click', async () => {
    let ok = true; try { await navigator.clipboard.writeText(mail.textContent); } catch (e) { ok = false; const r = document.createRange(); r.selectNodeContents(mail); const s = getSelection(); s.removeAllRanges(); s.addRange(r); }
    copy.textContent = ok ? 'Copied' : 'Selected'; say(ok ? 'Email address copied' : 'Email address selected'); clearTimeout(copy.t); copy.t = setTimeout(() => { copy.textContent = 'Copy'; }, 2200);
  });
  const clock = () => { try { $('#clock').textContent = 'Bengaluru, India, ' + new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Kolkata' }).format(new Date()); } catch (e) { /* the place alone is fine */ } };
  clock(); setInterval(clock, 15000);

  /* while the visitor is in another tab, this one keeps the thought */
  const title = document.title;
  document.addEventListener('visibilitychange', () => { document.title = document.hidden ? 'Still curious? Vysakh S' : title; });

  /* a turned phone or a resized window keeps its place on the page */
  let mark = null, idle = 0;
  function remember() {
    const e = sheet.open ? null : document.elementFromPoint(L.W / 2, L.S * .4); if (!e) return;
    const p = e.closest('.hero, .intro, .stage'), r = (p || e).getBoundingClientRect();
    mark = { e: p || e, p, f: p ? -r.top / Math.max(1, r.height - L.S) : (L.S * .4 - r.top) / r.height };
  }
  function recall() {
    if (!mark) return; const y = top(mark.e), h = mark.e.offsetHeight;
    scrollTo({ top: mark.p ? y + mark.f * (h - L.S) : y + mark.f * h - L.S * .4, behavior: 'instant' }); ys = scrollY;
  }
  addEventListener('scroll', () => { clearTimeout(idle); idle = setTimeout(remember, 160); }, { passive: true });

  /* ============ start ============ */
  if (live) {
    layout(); ys = scrollY; requestAnimationFrame(frame);
    const names3d = () => ring.words(legs.map(l => $('b', l).textContent)); names3d(); if (document.fonts && document.fonts.ready) document.fonts.ready.then(names3d);
    let r = 0; const again = () => { cancelAnimationFrame(r); r = requestAnimationFrame(() => { const w = L.W; layout(); if (w !== L.W) recall(); }); };
    const sizes = new ResizeObserver(again); sizes.observe(document.body); sizes.observe(bar); addEventListener('resize', again);
    addEventListener('beforeprint', () => root.classList.remove('live')); addEventListener('afterprint', () => { root.classList.add('live'); layout(); });
    canvas.addEventListener('webglcontextrestored', () => { ring = window.Ring(canvas, window.RING_SCENE); layout(); names3d(); pull(); });
    /* the pictures come four at a time, the screens nearest to the visitor first */
    const pull = () => {
      const queue = [...new Set([0, 1, 8, 2, 7, 3, 6, 4, 5].flatMap(i => window.RING_SCENE[i].devices.map(d => d.tex)))];
      const next = async () => { while (queue.length) { try { await ring.load(queue.shift()); wake = 3; } catch (e) { /* that screen simply stays dark */ } } };
      for (let k = 0; k < 4; k++) next();
    };
    requestAnimationFrame(() => pull());
  } else {
    const fresh = () => { layout(); sections(scrollY); }; fresh(); new ResizeObserver(fresh).observe(document.body); addEventListener('resize', fresh); addEventListener('scroll', () => sections(scrollY), { passive: true });
  }
  const first = location.hash.slice(1);
  if (cases.has(first)) { const y = big.includes(first) ? target('p-' + first) : top($(`a[href="#${first}"]`, grid).closest('section')); scrollTo({ top: y, behavior: 'instant' }); ys = scrollY; open(first); } else if (first) { const y = target(first); if (y !== null) requestAnimationFrame(() => scrollTo({ top: y, behavior: 'instant' })); }
  window.__site = { L, place, go, ring, now, leg: j => L.T + legAt(j), replay() { born = 0; } };
})();
