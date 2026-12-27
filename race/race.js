// The reconciliation race inside Stock Count Check: a visitor matches six lines by hand, then LUAI does the same.
// openRace() is the only thing the page calls. All data here is invented.
import { buildCandidateIndex } from './match.js';

// ---------- the two lists: [code, item, quantity in the system, place, code on the shelf, quantity counted] ----------
// A shelf code of null means the item isn't on the shelf; a fifth value 'like:…' is a look-alike: another product one slip away.
const LINES = [
  ['SK-1001', 'Sugar 1 kg', 140, 'Aisle 1'],
  ['SK-1002', 'Flour 5 kg', 86, 'Aisle 1'],
  ['SK-1003', 'Flour 10 kg', 68, 'Aisle 1', 'SK-1003', 66],
  ['SK-1004', 'Salt 500 g', 210, 'Aisle 1'],
  ['SK-1005', 'Oats 1 kg', 95, 'Aisle 2'],
  ['SK-1006', 'Olive oil 1 L', 72, 'Aisle 2', 'sk 1006', 72],
  ['SK-1007', 'Olive oil 5 L', 27, 'Aisle 2'],
  ['SK-1008', 'Vinegar 1 L', 64, 'Aisle 2'],
  ['SK-1010', 'Rice 5 kg', 118, 'Aisle 3'],
  ['SK-1011', 'Rice 10 kg', 181, 'Aisle 3'],
  ['SK-1012', 'Rice 20 kg', 204, 'Aisle 3', 'SK-1012', 180],
  ['SK-1013', 'Pasta 500 g', 320, 'Aisle 3', 'SK-1013', 319],
  ['SK-1014', 'Pasta 1 kg', 230, 'Aisle 3'],
  ['SK-1015', 'Lentils 1 kg', 77, 'Aisle 3'],
  ['SK-1021', 'Tomatoes 400 g', 402, 'Aisle 4'],
  ['SK-1022', 'Tomatoes 800 g', 204, 'Aisle 4'],
  ['SK-1023', 'Chickpeas 400 g', 188, 'Aisle 4', 'SK1023', 188],
  ['SK-1024', 'Tuna 160 g', 260, 'Aisle 4'],
  ['SK-1031', 'Coffee 250 g', 90, 'Aisle 5', 'SK-1031', 92],
  ['SK-1032', 'Coffee 1 kg', 45, 'Aisle 5'],
  ['SK-1033', 'Tea 100 bags', 133, 'Aisle 5'],
  ['SK-1034', 'Cocoa 500 g', 54, 'Aisle 5'],
  ['SK-1035', 'Honey 500 g', 42, 'Aisle 5', 'like:SK-1053'],
  ['SK-1041', 'Paper towels', 60, 'Aisle 6', 'SK-1041', 48],
  ['SK-1042', 'Napkins 200', 36, 'Aisle 6', 'like:SK-1047'],
  ['SK-1043', 'Candles 50', 21, 'Aisle 6', null],
];
const SYSTEM = LINES.map(([code, item, q]) => ({ code, item, q }));
const SHELF = LINES.flatMap(([code, item, q, place, c2, q2], i) =>
  c2 === null ? [] : c2?.startsWith('like:') ? [{ code: c2.slice(5), item, q, place, of: -1, like: i }] : [{ code: c2 || code, item, q: c2 ? q2 : q, place, of: i }]);
const TRAP = LINES.findIndex(x => x[0] === 'SK-1042');
SHELF.push({ code: 'SK-1012', item: 'Rice 20 kg', q: 24, place: 'Overflow', of: 10 });
SHELF.push({ code: 'SK-1050', item: 'Foil 30 m', q: 18, place: 'Aisle 6', of: -1 });

// ---------- the rules, in the order a careful person would try them ----------
const clean = s => s.toUpperCase().replace(/[^A-Z0-9]/g, ''), same = s => s;
const RULES = [
  { name: 'Counted right', key: same, tol: 0 },
  { name: 'Off by one or two', key: same, tol: 2 },
  { name: 'Code written differently', key: clean, tol: 0 },
  { name: 'Asks a person', key: clean, ask: true },
];
// matches list A to list B; buildCandidateIndex is LUAI's, the loop around it is a short version of its rule chain
function match(A, B) {
  const doneA = new Uint8Array(A.length), doneB = new Uint8Array(B.length), found = [];
  RULES.forEach((rule, r) => {
    const fb = [];
    for (let j = 0; j < B.length; j++) if (!doneB[j]) fb.push(j);
    const index = buildCandidateIndex({
      eq: [{ a: A.map(x => rule.key(x.code)), b: B.map(x => rule.key(x.code)) }],
      range: rule.ask ? undefined : { kind: 'within', a: A.map(x => x.q), b: B.map(x => x.q), tol: rule.tol },
      fb,
    });
    for (let i = 0; i < A.length; i++) {
      if (doneA[i]) continue;
      const c = [...index.of(i)].filter(j => !doneB[j]);
      if (rule.ask ? !c.length : c.length !== 1) continue;
      doneA[i] = 1;
      c.forEach(j => (doneB[j] = 1));
      found.push({ i, to: c, rule: r });
    }
  });
  return found;
}
function timed(A, B) { const t = performance.now(), found = match(A, B); return { ms: performance.now() - t, found }; }

// 18,000 lines with the same mix of problems as the short list
function bigLists(n) {
  const A = [], B = [];
  for (let i = 0; i < n; i++) {
    const k = i % LINES.length, [code0, item, q, place, c2, q2] = LINES[k], code = 'SK-' + (100000 + i);
    A.push({ code, item, q });
    if (c2 === null) continue;
    if (c2?.startsWith('like:')) { B.push({ code: 'SK-' + (500000 + i), item, q, place }); continue; }
    B.push({ code: c2 && clean(c2) === clean(code0) && c2 !== code0 ? 'sk ' + (100000 + i) : code, item, q: c2 ? q2 : q, place });
    if (k === 10) B.push({ code, item, q: 24, place });
  }
  shuffle(B);
  return [A, B];
}
function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

// ---------- words for times ----------
const num = n => n.toLocaleString('en-US');
function clock(ms) { return (ms / 1000).toFixed(1) + ' s'; }
// browsers round their clocks to as much as 1 ms, so nothing finer than that is claimed
function tiny(ms) { return ms < 1 ? 'under 0.001 s' : (ms / 1000).toFixed(3) + ' s'; }

const CSS = `
#race{position:fixed;inset:0;z-index:20;background:#050608;color:#fff;overflow:hidden auto;overscroll-behavior:contain;font:400 15px/1.5 Inter,system-ui,sans-serif;opacity:0;transition:opacity .25s;--c0:#e9edf7;--c1:#5b86ff;--c2:#4bd08b;--c3:#ffb648;--c4:#ff7a70;--soft:rgba(255,255,255,.66);--hair:rgba(255,255,255,.14)}
#race.on{opacity:1}
#race *{box-sizing:border-box;min-width:0}
#race button{font:inherit;color:inherit;cursor:pointer}
#race button:focus-visible{outline:2px solid #fff;outline-offset:2px}
#race h2{margin:0;font:500 clamp(28px,4.4vw,54px)/1.06 Inter,sans-serif;letter-spacing:-.04em;outline:none;text-wrap:balance}
#race h2 em,#race .em{font-family:"Instrument Serif",Georgia,serif;font-style:italic;font-weight:400;letter-spacing:-.01em;font-size:1.08em}
#race p{margin:0;color:var(--soft);max-width:62ch}
#race .top{position:sticky;top:0;z-index:3;display:flex;align-items:center;gap:22px;padding:12px max(16px,calc(50vw - 560px));background:#050608;border-bottom:1px solid var(--hair)}
#race .sc{display:flex;align-items:baseline;gap:8px;font-size:13px;color:var(--soft)}
#race .sc b{font-weight:500;font-size:21px;letter-spacing:-.03em;color:#fff;font-variant-numeric:tabular-nums;white-space:nowrap}
#race .top .x{margin-left:auto}
#race .bt{min-height:44px;padding:0 20px;border-radius:99px;border:1.5px solid rgba(255,255,255,.55);background:none;font-weight:500}
#race .bt:hover{background:rgba(120,145,200,.25)}
#race .bt.go{background:#3f6dff;border-color:#3f6dff}#race .bt.go:hover{background:#5a83ff}
#race .bt.sm{min-height:44px;padding:0 15px;font-size:13px;border-width:1px}
#race .in{width:min(1120px,100% - 32px);margin:0 auto;padding:28px 0 48px}
#race .row{display:flex;flex-wrap:wrap;gap:10px;align-items:center}
#race .start{min-height:calc(100dvh - 150px);display:grid;align-content:center;justify-items:start;gap:20px}
#race .start h2{font-size:clamp(36px,6.6vw,84px)}
#race .start p{font-size:17px}
#race .play{display:grid;grid-template-columns:minmax(0,330px) minmax(0,1fr);gap:36px;align-items:start}
#race .now{position:sticky;top:94px;display:grid;gap:14px}
#race .card{border-radius:16px;background:#3f6dff;padding:18px 20px;display:grid;grid-template-columns:1fr auto;gap:2px 12px;align-items:end}
#race .card small{grid-column:1/-1;font-size:13px;color:#fff}
#race .card b{font-weight:600;font-size:25px;letter-spacing:-.03em;line-height:1.2}
#race .card i{font-style:normal;grid-column:1}
#race .card strong{grid-column:2;grid-row:2/4;font-weight:500;font-size:44px;line-height:1;letter-spacing:-.05em;font-variant-numeric:tabular-nums}
#race .dots{display:flex;gap:6px}#race .dots i{flex:1;height:4px;border-radius:9px;background:var(--hair)}#race .dots i.ok{background:#8fb0ff}#race .dots i.help{background:var(--c3)}#race .dots i.at{background:#fff}
#race .say{min-height:1.5em;font-size:14px}
#race .lh{display:flex;justify-content:space-between;gap:12px;margin-bottom:8px;font-size:13px;color:var(--soft)}
#race .shelf{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px}
#race .it{display:grid;grid-template-columns:82px minmax(0,1fr) auto;gap:10px;align-items:center;min-height:46px;padding:0 14px;border:1px solid var(--hair);border-radius:11px;background:#101217;text-align:left;font-size:14px;font-variant-numeric:tabular-nums}
#race .it span:nth-child(2){color:var(--soft);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#race .it b{font-weight:500}
@media(hover:hover){#race .it:not(:disabled):hover{border-color:#fff;background:#191c24}}
#race .it:disabled{cursor:default;border-color:transparent;opacity:.5}#race .it.ok:disabled{opacity:1;color:#8fb0ff;background:none;border-color:#40548c}#race .it.help:disabled{opacity:1;color:var(--c3);background:none;border-color:color-mix(in srgb,var(--c3) 50%,transparent)}
#race .it.no{animation:rno .3s;border-color:#ff7a70}@keyframes rno{25%{transform:translateX(-5px)}75%{transform:translateX(5px)}}
#race .rules{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:8px 20px;margin:18px 0 16px}
#race .rules div{border-top:3px solid var(--hair);padding-top:8px;font-size:13px;line-height:1.3;color:var(--soft);display:flex;justify-content:space-between;gap:8px;transition:color .3s,border-color .3s}
#race .rules div b{color:inherit;font-weight:500;font-variant-numeric:tabular-nums}
#race .rules div.on{border-color:var(--c);color:#fff}
#race .web{position:relative;display:grid;grid-template-columns:minmax(0,1fr) minmax(0,.8fr) minmax(0,1fr)}
#race .web>div:first-child,#race .web>div:nth-of-type(2){grid-row:1}#race .web>div:nth-of-type(2){grid-column:3}
#race .web small{display:block;font-size:13px;color:var(--soft);height:26px}
#race .ln{height:22px;display:grid;grid-template-columns:74px minmax(0,1fr) auto;gap:8px;font-size:12.5px;line-height:22px;color:rgba(255,255,255,.5);font-variant-numeric:tabular-nums;transition:color .25s}
#race .ln span:nth-child(2){white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#race .ln.on{color:var(--c)}
#race .web svg{position:absolute;inset:0;width:100%;height:100%;pointer-events:none;overflow:visible}
#race .web path{fill:none;stroke-width:1.6;stroke:var(--c);stroke-dasharray:1;stroke-dashoffset:1;animation:rdr .45s cubic-bezier(.3,.7,.2,1) forwards}@keyframes rdr{to{stroke-dashoffset:0}}
#race #rAsk{position:sticky;bottom:12px;z-index:2;margin-top:18px}#race .ask{box-shadow:0 0 0 12px #050608;padding:18px 20px;border-radius:18px;background:#ffb648;color:#1a1204;display:grid;grid-template-columns:minmax(0,1fr) auto;gap:14px 24px;align-items:center;animation:rup .35s}@keyframes rup{from{opacity:0;transform:translateY(14px)}}
#race .ask b{display:block;font-weight:600;font-size:18px;letter-spacing:-.02em;outline:none}#race .ask p{color:inherit}
#race .ask .bt{border-color:#1a1204}#race .ask .bt.go{background:#1a1204;border-color:#1a1204;color:#fff}#race .ask .bt:focus-visible{outline-color:#1a1204}
#race .res{display:grid;grid-template-columns:minmax(0,1fr);gap:30px}
#race .tag{color:#fff;font-size:15px}
#race [hidden]{display:none!important}
#race h3{margin:0;font:500 clamp(23px,3vw,36px)/1.1 Inter,sans-serif;letter-spacing:-.035em;text-wrap:balance}#race h3 em{font-family:"Instrument Serif",Georgia,serif;font-weight:400;letter-spacing:-.01em;font-size:1.08em}
#race .bars{display:grid;gap:8px}#race .bars div{display:flex;justify-content:space-between;align-items:baseline;gap:14px;color:var(--soft)}#race .bars b{font-weight:500;color:#fff;font-size:clamp(22px,3vw,34px);letter-spacing:-.035em;font-variant-numeric:tabular-nums;white-space:nowrap}#race .bars b.g{color:var(--c2)}
#race .bars i{display:block;height:44px;border-radius:8px;transform-origin:0 50%}#race .yb{background:#3f6dff;animation:rgr 2.2s cubic-bezier(.3,.1,.3,1) backwards}@keyframes rgr{from{transform:scaleX(0)}}#race .bars .lb{width:1px;background:var(--c2);border-radius:0}
#race .lead{color:#fff;font-size:17px}
#race .trap{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:18px 32px;align-items:center;padding:22px 24px;border-radius:18px;background:#ff7a70;color:#200604}#race .trap p{color:inherit;margin-top:6px}#race .trap.caught{background:var(--c2);color:#04170c}#race .trap.shown{background:#1a1d26;color:#fff}
#race .two{display:grid;gap:10px;font-size:13px}#race .two span{display:block}#race .two small{display:block;font-size:13px}#race .two b{display:block;font-weight:600;font-size:clamp(24px,3.4vw,38px);line-height:1.15;letter-spacing:-.02em;font-variant-numeric:tabular-nums}#race u{text-decoration:none;box-shadow:inset 0 -4px currentColor;padding-bottom:3px}
#race details{border-top:1px solid var(--hair)}#race details+details{margin-top:-30px}#race summary{display:flex;align-items:baseline;gap:6px 14px;flex-wrap:wrap;padding:20px 34px 20px 0;cursor:pointer;list-style:none;position:relative}#race summary::-webkit-details-marker{display:none}#race summary::after{content:"";position:absolute;right:8px;top:27px;width:9px;height:9px;border:solid #fff;border-width:0 2px 2px 0;transform:rotate(45deg);transition:transform .2s}#race details[open] summary::after{transform:translateY(5px) rotate(225deg)}#race summary:focus-visible{outline:2px solid #fff}
#race summary b{font-weight:500;font-size:clamp(20px,2.4vw,27px);letter-spacing:-.03em}#race summary small{font-size:14px;color:var(--soft)}
#race .tabs{display:flex;gap:6px;overflow-x:auto;scrollbar-width:none;padding:3px 3px 12px}#race .tabs .bt{flex:none}#race .tabs .bt[aria-selected=true]{background:#fff;color:#0a0f1c;border-color:#fff}
#race .list{padding-bottom:24px;font-size:14px;outline-offset:4px}#race .list div{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,.8fr) minmax(0,2fr);gap:2px 18px;padding:10px 0;border-top:1px solid var(--hair)}#race .list b{font-weight:500}#race .list span{color:var(--soft)}
#race .imp{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:26px 48px;padding:4px 0 30px}#race h4{margin:0 0 4px;font:500 17px/1.3 Inter,sans-serif;letter-spacing:-.015em}#race .imp a{color:#8fb0ff;font-size:14px;display:inline-block;padding:4px 0}
#race .month{display:grid;gap:16px;padding-top:34px;border-top:1px solid var(--hair)}#race #rSizes{scroll-margin-top:90px}#race .bt[aria-pressed=true]{background:#fff;color:#0a0f1c;border-color:#fff}
#race .back{display:grid;gap:4px;margin:10px 0}#race .back strong{font-weight:500;font-size:clamp(46px,10vw,128px);line-height:1;letter-spacing:-.06em;color:var(--c2)}#race .back span{font-size:17px;max-width:62ch}
#race .built{display:grid;grid-template-columns:1fr 1fr;gap:34px 48px;padding:34px 0 10px;border-top:1px solid var(--hair)}#race .built>div{display:grid;gap:12px;justify-items:start;align-content:start}#race a.bt{display:inline-flex;align-items:center;color:#fff;text-decoration:none}#race .mail{user-select:all;overflow-wrap:anywhere}
#race .big{display:grid;gap:10px}#race .big[hidden]{display:none}#race canvas{display:block;width:100%;height:auto;image-rendering:pixelated}
#race .key{display:flex;flex-wrap:wrap;gap:6px 20px;font-size:13px;color:var(--soft)}#race .key i{display:inline-block;width:9px;height:9px;border-radius:2px;margin-right:7px;background:var(--c)}
#race .fine{font-size:13px;border-top:1px solid var(--hair);padding-top:14px;max-width:none}
@media(max-width:820px){
 #race .top{gap:14px}#race .sc{display:block;line-height:1.2}#race .sc b{display:block;font-size:18px}
 #race .in{padding-top:16px}#race .play{grid-template-columns:minmax(0,1fr);gap:14px}
 #race .now{top:68px;z-index:2;background:#050608;gap:10px;padding:4px 0 10px;margin-top:-4px}
 #race .card{padding:12px 16px}#race .card b{font-size:21px}#race .card strong{font-size:36px}
 #race .shelf{grid-template-columns:minmax(0,1fr)}#race .built,#race .imp,#race .trap{grid-template-columns:minmax(0,1fr)}#race .two{grid-template-columns:1fr 1fr}#race .list div{grid-template-columns:1fr 1fr}#race .list span{grid-column:1/-1}#race .bars i{height:32px}
 #race .rules{grid-template-columns:repeat(2,minmax(0,1fr))}
 #race .ln{grid-template-columns:minmax(0,1fr) auto}#race .ln span:nth-child(2){display:none}
 #race .ask{grid-template-columns:minmax(0,1fr);padding:16px}
}
@media(prefers-reduced-motion:reduce){#race,#race *{animation-duration:.01ms!important;animation-delay:0s!important;transition:none!important}}
`;

let root = null, leave = null, links = {};
export function openRace(from, more = {}) {
  if (root) return;
  links = more;
  if (!document.getElementById('raceCss')) { const s = document.createElement('style'); s.id = 'raceCss'; s.textContent = CSS; document.head.append(s); }
  root = document.createElement('section');
  root.id = 'race';
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-modal', 'true');
  root.setAttribute('aria-label', 'Race LUAI: match the stock count');
  root.innerHTML = `<div class="top"><div class="sc">You <b id="rYou">0.0 s</b></div><div class="sc">LUAI <b id="rIt">waiting</b></div><button class="bt sm x" id="rX" type="button">Leave</button></div><div class="in" id="rIn"></div>`;
  // the page behind keeps still and out of reach
  const behind = [...document.body.children].filter(e => !e.inert && !/^(SCRIPT|STYLE)$/.test(e.tagName));
  behind.forEach(e => (e.inert = true));
  document.body.append(root);
  const keys = e => {
    if (e.key === 'Escape') { e.preventDefault(); leave(); }
    if (/^Arrow(Left|Right)$/.test(e.key) && $('rTabs')) turnTab?.(e.key === 'ArrowRight' ? 1 : -1);
    if (/^(Escape|Arrow(Left|Right))$/.test(e.key)) e.stopImmediatePropagation();
  };
  addEventListener('keydown', keys, true);
  root.addEventListener('wheel', e => { if (root.scrollHeight <= root.clientHeight + 1) e.preventDefault(); }, { passive: false });
  leave = () => {
    const old = root;
    root = null; run++;
    removeEventListener('keydown', keys, true);
    behind.forEach(e => (e.inert = false));
    old.classList.remove('on');
    setTimeout(() => old.remove(), 260);
    from?.focus({ preventScroll: true });
  };
  $('rX').onclick = leave;
  requestAnimationFrame(() => root?.classList.add('on'));
  start();
}

const $ = id => document.getElementById(id), still = () => matchMedia('(prefers-reduced-motion:reduce)').matches;
let run = 0; // goes up when a race ends or restarts, so that nothing left over from the last one draws
const wait = ms => new Promise(r => setTimeout(r, still() ? Math.min(ms, 250) : ms));
function show(html, focus) { const el = $('rIn'); el.innerHTML = html; root.scrollTop = 0; $(focus)?.focus({ preventScroll: true }); }

function start() {
  run++;
  $('rYou').textContent = '0.0 s';
  $('rIt').textContent = 'waiting';
  show(`<div class="start"><p class="tag">LUAI’s reconciliation app: Stock Count Check</p><h2>Someone does this <em>by hand.</em><br>Try it for six lines.</h2>
    <p>The system says what should be there. The shelf list says what was counted. For each system line, find its line on the shelf. Then LUAI gets the same job.</p>
    <p>Watch out: codes can be typed differently, a count can be off by one or two, and an item may not be on the shelf at all.</p>
    <button class="bt go" id="rGo" type="button">Start the clock</button></div>`, 'rGo');
  $('rGo').onclick = play;
}

// ---------- the visitor's turn ----------
function play() {
  const me = ++run, truth = match(SYSTEM, SHELF), pickFrom = (r, n) => shuffle(truth.filter(x => x.rule === r)).slice(0, n).map(x => x.i);
  let todo = shuffle([...pickFrom(0, 3), ...pickFrom(1, 1), ...pickFrom(2, 1)]);
  todo.splice(3 + Math.floor(Math.random() * 2), 0, TRAP); // the look-alike comes late, when the lines start to blur
  const shelf = shuffle([...SHELF]);
  let at = 0, wrong = 0, helped = 0, trap = '', before = 0, t0 = 0, ticking = 0;
  show(`<div class="play"><div class="now"><div class="card" id="rCard"></div><div class="dots" id="rDots"></div>
      <p class="say" id="rSay" aria-live="polite">Tap the shelf line that matches.</p><div class="row"><button class="bt sm" id="rNone" type="button">Not on the shelf</button><button class="bt sm" id="rHelp" type="button">Show me</button><button class="bt sm" id="rOver" type="button" hidden>Hand over to LUAI</button></div></div>
    <div><div class="lh"><span>Shelf count, ${SHELF.length} lines</span><span>Counted</span></div><div class="shelf" id="rShelf">${shelf.map((x, j) =>
      `<button class="it" type="button" data-j="${j}"><span>${x.code}</span><span>${x.item}, ${x.place}</span><b>${x.q}</b></button>`).join('')}</div></div></div>`);
  const line = () => {
    const x = SYSTEM[todo[at]];
    $('rCard').innerHTML = `<small>In the system, line ${at + 1} of ${todo.length}</small><b>${x.code}</b><i>${x.item}</i><strong>${x.q}</strong>`;
    $('rDots').children[at].className = 'at';
  };
  const dots = () => ($('rDots').innerHTML = todo.map((_, n) => `<i class="${done[n] || ''}"></i>`).join('')), done = [];
  const spent = () => before + (ticking ? performance.now() - t0 : 0);
  const tick = () => { if (run !== me || !ticking) return; $('rYou').textContent = clock(spent()); requestAnimationFrame(tick); };
  const go = () => { t0 = performance.now(); ticking = 1; tick(); dots(); line(); };
  const stop = () => { before = spent(); ticking = 0; $('rYou').textContent = clock(before); };
  const over = () => luai({ ms: before, wrong, helped, trap, did: todo.slice(0, at) });
  const settle = (b, how) => {
    if (b) { b.disabled = true; b.classList.add(how); }
    $('rDots').children[at].className = done[at] = how;
    if (++at < todo.length) { line(); return; }
    stop();
    if (at > 6) { over(); return; }
    // six are done: the clock waits while the visitor decides
    root.querySelector('.play').hidden = true;
    const box = document.createElement('div');
    box.className = 'start';
    box.innerHTML = `<h2 id="rH" tabindex="-1">Six done.<br><em>Twenty</em> to go.</h2><p>That took you ${clock(before)}. This is a small count. A real one has thousands of lines, and it comes back every time someone counts.</p><div class="row"><button class="bt go" id="rGive" type="button">Hand it to LUAI</button><button class="bt" id="rKeep" type="button">Keep going by hand</button></div>`;
    $('rIn').append(box); root.scrollTop = 0; $('rH').focus({ preventScroll: true });
    $('rGive').onclick = over;
    $('rKeep').onclick = () => {
      box.remove(); root.querySelector('.play').hidden = false; $('rOver').hidden = false;
      todo = [...todo, ...shuffle(truth.filter(x => x.rule < 3 && !todo.includes(x.i)).map(x => x.i))];
      $('rSay').textContent = 'The clock is running again. Hand over whenever you like.';
      go();
    };
  };
  $('rOver').onclick = () => { stop(); over(); };
  go();
  $('rShelf').onclick = e => {
    const b = e.target.closest('.it');
    if (!b || b.disabled || run !== me || !ticking) return;
    const x = shelf[+b.dataset.j], want = SYSTEM[todo[at]];
    // nothing is given away here: a look-alike is taken like any other match, and comes back in the result
    if (x.of === todo[at] || x.like === todo[at]) {
      if (x.like === todo[at]) trap = 'fell';
      $('rSay').textContent = 'Matched.';
      settle(b, 'ok');
    } else {
      wrong++;
      $('rSay').textContent = `No, that is ${x.item}.`;
      b.classList.remove('no'); void b.offsetWidth; b.classList.add('no');
      setTimeout(() => b.classList.remove('no'), 400);
    }
  };
  $('rNone').onclick = () => {
    if (run !== me || !ticking) return;
    if (todo[at] === TRAP) { trap = 'caught'; $('rSay').textContent = 'Noted: not on the shelf.'; settle(null, 'ok'); return; }
    wrong++;
    $('rSay').textContent = 'This one is on the shelf. Look again.';
  };
  $('rHelp').onclick = () => {
    if (run !== me || !ticking) return;
    helped++;
    if (todo[at] === TRAP) { trap = 'shown'; $('rSay').textContent = 'It isn’t on the shelf. SK-1047 looks like it, but is another product.'; settle(null, 'help'); return; }
    const j = shelf.findIndex(x => x.of === todo[at]), b = $('rShelf').children[j];
    $('rSay').textContent = `It was ${shelf[j].code}, counted ${shelf[j].q}.`;
    b.scrollIntoView({ block: 'center', behavior: still() ? 'auto' : 'smooth' });
    settle(b, 'help');
  };
}

// ---------- LUAI's turn: measured first, then drawn slowly enough to follow ----------
async function luai(you) {
  const me = ++run;
  // the visitor's own lines go on top, with their partners near them, so that they show on a phone as well
  const near = x => you.did.includes(x.of) || you.did.includes(x.like), far = shuffle(SHELF.filter(x => !near(x)));
  const shelf = [...shuffle([...SHELF.filter(near), ...far.splice(0, 4)]), ...far], order = [...new Set([...you.did, ...SYSTEM.keys()])];
  const small = timed(you.did.map(i => SYSTEM[i]), shelf), all = timed(SYSTEM, shelf);
  you.small = small.ms; you.all = all.ms;
  const row = (x, side, k) => `<div class="ln" id="${side}${k}"><span>${x.code}</span><span>${x.item}</span><span>${x.q}</span></div>`;
  $('rIt').textContent = 'its turn';
  show(`<h2 id="rH" tabindex="-1">Your ${you.did.length}, given to <em>LUAI.</em></h2>
    <div class="rules" id="rRules">${RULES.map((r, i) => `<div style="--c:var(--c${i})"><span>${r.name}</span><b></b></div>`).join('')}<div style="--c:var(--c4)"><span>No partner</span><b></b></div></div>
    <div class="web" id="rWeb"><div><small>In the system</small>${order.map(k => row(SYSTEM[k], 'ra', k)).join('')}</div><div><small>On the shelf</small>${shelf.map((x, k) => row(x, 'rb', k)).join('')}</div><svg id="rSvg" aria-hidden="true"></svg></div><div id="rAsk"></div>`, 'rH');
  const lines = [];
  const draw = (fresh) => {
    const w = $('rWeb').getBoundingClientRect();
    $('rSvg').innerHTML = lines.map(([i, j, r, d], n) => {
      const a = $('ra' + i).getBoundingClientRect(), b = $('rb' + j).getBoundingClientRect();
      const x1 = a.right - w.left + 8, x2 = b.left - w.left - 8, y1 = a.top - w.top + 11, y2 = b.top - w.top + 11, m = (x1 + x2) / 2;
      return `<path pathLength="1" style="--c:var(--c${r});${n >= fresh ? `animation-delay:${d}s` : 'animation:none;stroke-dashoffset:0'}" d="M${x1} ${y1}C${m} ${y1} ${m} ${y2} ${x2} ${y2}"/>`;
    }).join('');
  };
  const add = list => {
    const from = lines.length, step = Math.min(.05, .5 / list.length);
    list.forEach(({ i, to, rule }, n) => to.forEach(j => {
      lines.push([i, j, rule, n * step]);
      for (const id of ['ra' + i, 'rb' + j]) { const e = $(id); e.style.setProperty('--c', `var(--c${rule})`); e.classList.add('on'); }
    }));
    draw(from);
  };
  const redraw = () => (run === me ? draw(1e9) : removeEventListener('resize', redraw));
  addEventListener('resize', redraw);
  await wait(1300); if (run !== me) return;
  add(small.found.map(f => ({ ...f, i: you.did[f.i] })));
  $('rIt').textContent = tiny(small.ms);
  const lone = (id) => { const e = $(id); e.style.setProperty('--c', 'var(--c4)'); e.classList.add('on'); };
  lone('ra' + TRAP); lone('rb' + shelf.findIndex(x => x.like === TRAP));
  $('rH').innerHTML = you.trap === 'fell' ? 'One of yours is <em>not a match.</em>' : `${small.found.length} matched, one <em>left alone.</em>`;
  await wait(2600); if (run !== me) return;
  $('rH').textContent = `Now all ${SYSTEM.length}.`;
  lines.length = 0;
  document.querySelectorAll('#rWeb .ln').forEach(e => e.classList.remove('on'));
  $('rSvg').innerHTML = '';
  for (let r = 0; r < RULES.length; r++) {
    await wait(350); if (run !== me) return;
    const list = all.found.filter(f => f.rule === r), cell = $('rRules').children[r];
    cell.classList.add('on');
    cell.lastElementChild.textContent = list.length;
    add(list);
    await wait(750); if (run !== me) return;
  }
  const free = SYSTEM.map((_, i) => i).filter(i => !all.found.some(f => f.i === i)), extra = shelf.map((_, j) => j).filter(j => !all.found.some(f => f.to.includes(j)));
  free.forEach(i => lone('ra' + i)); extra.forEach(j => lone('rb' + j));
  $('rRules').children[4].classList.add('on'); $('rRules').children[4].lastElementChild.textContent = free.length;
  Object.assign(you, { found: all.found, shelf, free, extra });
  you.auto = all.found.filter(f => f.rule < 3).length;
  $('rH').textContent = `${you.auto} matched on its own. Now it asks you.`;
  $('rAsk').innerHTML = `<div class="ask"><div><b id="rQ" tabindex="-1">Is this the same rice?</b><p>The system says 204 bags of Rice 20 kg. The shelf list has 180 in Aisle 3 and 24 in Overflow. Together that makes 204.</p></div><div class="row"><button class="bt go" type="button" data-a="Yes, same rice">Yes, same rice</button><button class="bt" type="button" data-a="No, keep them apart">No, keep them apart</button></div></div>`;
  $('rQ').focus({ preventScroll: true });
  $('rAsk').onclick = e => { const a = e.target.closest('[data-a]'); if (a && run === me) { you.yes = a.dataset.a.startsWith('Yes'); you.when = new Date(); result(you); } };
}

// ---------- the result: the same lines side by side, then what that means over a month ----------
function result(you) {
  const me = ++run, n = you.did.length, per = you.ms / n;
  const slips = [you.wrong && `${you.wrong} wrong tap${you.wrong > 1 ? 's' : ''}`, you.helped && `${you.helped} shown to you`].filter(Boolean).join(', ');
  // LUAI's share of the visitor's bar; its clock can't be read finer than 1 ms, so this is the most it can be
  const share = Math.max(you.small, 1) / you.ms, times = Math.floor(1 / share / 100) * 100;
  show(`<div class="res">
    <h2 id="rH" tabindex="-1">Same ${n} lines.<br>${times ? `At least <em>${num(times)} times</em> faster.` : 'LUAI was <em>faster.</em>'}</h2>
    <div class="bars"><div><span>You${slips ? ', ' + slips : ''}</span><b>${clock(you.ms)}</b></div><i class="yb"></i>
      <div><span>LUAI</span><b class="g">${tiny(you.small)}</b></div><i class="lb"></i>
      <p>Both bars are to scale. LUAI’s is there: if yours were a kilometre long, it would be at most ${metres(share * 1000)}.</p></div>
    ${trapCard(you)}
    <p class="lead">${you.yes ? 'And the rice? You said it was the same, so all 204 bags are accounted for.' : 'And the rice? You kept it apart, so 24 bags still need someone to go and look.'} LUAI did the searching. The decision stayed yours.</p>
    <section class="month"><h3>Now make it a <em>month</em> of work.</h3><p>How many lines would your team check in a month? LUAI will match that many now, in your browser.</p>
      <div class="row" id="rSizes">${[1000, 5000, 18000].map(k => `<button class="bt" type="button" data-n="${k}" aria-pressed="false">${num(k)} lines</button>`).join('')}</div>
      <div class="big" id="rBig" hidden><div class="back" aria-live="polite"><strong id="rBack1"></strong><span id="rBack2"></span></div>
        <canvas id="rCv" width="200" height="90" role="img"></canvas>
        <div class="key">${RULES.map((r, i) => `<span style="--c:var(--c${i})"><i></i>${r.name}</span>`).join('')}<span style="--c:#3a3f4c"><i></i>No partner found</span></div><p id="rBigSay"></p></div></section>
    <details><summary><b>What LUAI did with every line</b><small>And why, one by one</small></summary><div class="tabs" role="tablist" aria-label="Lines" id="rTabs"></div><div class="list" id="rList" role="tabpanel" tabindex="0"></div></details>
    <details><summary><b>The impact</b><small>What changes besides speed, and what research found</small></summary><div class="imp">
      <div><h4>Accuracy</h4><p>The last line gets the same check as the first. When no rule fits, LUAI leaves the line open instead of guessing.</p></div>
      <div><h4>Reasons</h4><p>Every line can answer “why?”. LUAI shows the rule, both values, how they read after cleaning, and which conditions were met. It explains the lines that didn’t match, too.</p></div>
      <div><h4>History</h4><p>What a person decides is kept with their name, the time and their note. A decision can be reviewed again later.</p></div>
      <div><h4>Report</h4><p>The result downloads as an Excel file: every match, the rule behind it, and whether LUAI or a person decided.</p></div>
      <div><h4>Stock records drift</h4><p>Researchers examined nearly 370,000 stock records from 37 stores of one retailer. 65% were inaccurate.</p><a href="https://ideas.repec.org/a/inm/ormnsc/v54y2008i4p627-641.html" target="_blank" rel="noopener">DeHoratius and Raman, 2008</a></div>
      <div><h4>Checking by eye is weak</h4><p>In a test with 195 students, checking typed data by eye was not significantly better than typing it once without a check.</p><a href="https://online210.psych.wisc.edu/wp-content/uploads/PSY-210_Unit_Materials/PSY-210_Unit05_Materials/Barchard_abstract_CHB_2011.pdf" target="_blank" rel="noopener">Barchard and Pace, 2011</a></div></div></details>
    <section class="built"><div><h3>What it took to make this feel <em>instant</em></h3><p>The first version checked every record against every other one. I rebuilt the engine to group them by number codes instead. On 18,000 records a side, one rule went from 14.9 seconds to 0.054, with identical matches in every comparison run.</p>${links.engine ? '<button class="bt sm" id="rEng" type="button">See the matching engine</button>' : ''}</div>
      <div><h3>Is someone doing this <em>by hand</em> for you?</h3><p>Tell me about the job that keeps coming back.</p><a class="bt go" href="mailto:luciuschloeofficial@gmail.com">Let’s talk</a><p class="mail">luciuschloeofficial@gmail.com</p></div></section>
    <div class="row"><button class="bt" id="rAgain" type="button">Try again</button><button class="bt" id="rBack" type="button">Back to the project</button></div>
    <p class="fine">Matches are found by LUAI’s own code, running in your browser. The rule steps around it are a short version made for this page. LUAI’s time is the matching only: it leaves out setting up the rules and the decisions left to a person, and the drawing is slowed down so you can follow it. Hours are estimates worked out from your own time. The stock lists are invented.</p></div>`, 'rH');
  tabs(you);
  $('rAgain').onclick = play;
  $('rBack').onclick = () => leave();
  if (links.engine) $('rEng').onclick = () => { leave(); links.engine(); };
  $('rSizes').onclick = async e => {
    const b = e.target.closest('[data-n]');
    if (!b) return;
    const N = +b.dataset.n, mine = (you.go = (you.go || 0) + 1);
    for (const x of $('rSizes').children) x.setAttribute('aria-pressed', x === b);
    await new Promise(r => requestAnimationFrame(() => setTimeout(r, 30)));
    if (run !== me || you.go !== mine) return;
    const { ms, found } = timed(...bigLists(N)), auto = found.filter(f => f.rule < 3).length, saved = per * auto, h = saved / 36e5;
    $('rBack1').textContent = h >= 1 ? `${h < 10 ? h.toFixed(1).replace('.0', '') : Math.round(h)} hour${h.toFixed(1) === '1.0' ? '' : 's'} back` : `${Math.round(saved / 6e4)} minutes back`;
    $('rBack2').textContent = `every month, at your pace of ${(per / 1000).toFixed(1)} seconds a line${h >= 12 ? `. That is ${(h / 8).toFixed(1).replace('.0', '')} working days of eight hours` : ''}. LUAI matched them in ${tiny(ms)}.`;
    $('rBigSay').textContent = `Each square is one stock line. LUAI matched ${num(auto)} on its own. The other ${num(N - auto)} still go to a person, and aren’t in the time saved.`;
    $('rBig').hidden = false;
    paint(() => run === me && you.go === mine, found, N);
    $('rSizes').scrollIntoView({ block: 'start', behavior: still() ? 'auto' : 'smooth' });
  };
}
// the look-alike the visitor met: what they did, and what told the two apart
function trapCard(you) {
  const a = SYSTEM[TRAP], b = SHELF.find(x => x.like === TRAP), mark = (x, y) => [...x].map((c, i) => (c === y[i] ? c : `<u>${c}</u>`)).join('');
  const say = { fell: ['You matched these two. They are different products.', 'Same name, same count, one digit apart. LUAI compared the whole code, so it left the line open.'],
    caught: ['You spotted the look-alike.', 'Same name, same count, one digit apart. You kept them separate, and so did LUAI.'],
    shown: ['This was the look-alike.', 'Same name, same count, one digit apart. LUAI compared the whole code, so it left the line open.'] }[you.trap];
  return `<div class="trap ${you.trap}"><div><h3>${say[0]}</h3><p>${say[1]}</p></div><div class="two"><span><small>In the system</small><b>${mark(a.code, b.code)}</b>${a.item}, ${a.q}</span><span><small>On the shelf</small><b>${mark(b.code, a.code)}</b>${b.item}, ${b.q}</span></div></div>`;
}
// every line with its reason, under the same four headings as LUAI's own review screen
function tabs(you) {
  const why = ({ i, to, rule }) => {
    const a = SYSTEM[i], bs = to.map(j => you.shelf[j]), sum = bs.reduce((n, b) => n + b.q, 0);
    if (rule === 0) return 'Same code, same count.';
    if (rule === 1) return `Same code. The count is off by ${Math.abs(a.q - sum)}, and this rule allows up to ${RULES[1].tol}.`;
    if (rule === 2) return `Same count. Without spaces, dashes and small letters, both codes read ${clean(a.code)}.`;
    if (bs.length > 1) return `Same code in ${bs.length} places: ${bs.map(b => b.q).join(' + ')} makes ${sum}. ${you.yes ? 'You said it is the same rice.' : 'You kept them apart.'}`;
    return `Same code, but ${a.q} against ${sum}. Too far apart for a rule, so it waits for a person.`;
  };
  const line = (a, b, t) => `<div><b>${a}</b><b>${b}</b><span>${t}</span></div>`, pair = f => line(`${SYSTEM[f.i].code} ${SYSTEM[f.i].item}`, f.to.map(j => you.shelf[j].code).join(', '), why(f));
  const asked = f => f.rule === 3, settled = f => f.rule < 3 || (you.yes && f.to.length > 1), T = {
    Matched: you.found.filter(settled).map(pair),
    'Review queue': you.found.filter(f => asked(f) && f.to.length === 1).map(pair),
    Unmatched: [...(you.yes ? [] : you.found.filter(f => asked(f) && f.to.length > 1).map(pair)),
      ...you.free.map(i => { const b = SHELF.find(x => x.like === i), a = SYSTEM[i]; return line(`${a.code} ${a.item}`, 'nothing', b ? `The closest line is ${b.code}: same name and count, but the code differs.` : 'No shelf line has this code.'); }),
      ...you.extra.map(j => { const b = you.shelf[j]; return line('nothing', `${b.code} ${b.item}`, b.like >= 0 ? `Not the same code as ${SYSTEM[b.like].code}.` : 'Counted on the shelf, but the system doesn’t know it.'); })],
    History: [line('You', you.when.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }), `${you.yes ? 'Matched' : 'Rejected the proposed match of'} SK-1012 with SK-1012 (Aisle 3) and SK-1012 (Overflow).`)],
  };
  const names = Object.keys(T), pick = (t, focus) => {
    $('rTabs').innerHTML = names.map(n => `<button class="bt sm" type="button" role="tab" aria-controls="rList" aria-selected="${n === t}" tabindex="${n === t ? 0 : -1}">${n} ${T[n].length}</button>`).join('');
    $('rList').innerHTML = T[t].join(''); $('rList').setAttribute('aria-label', t);
    if (focus) $('rTabs').children[names.indexOf(t)].focus();
  };
  const at = e => [...$('rTabs').children].indexOf(e.target.closest('button'));
  $('rTabs').onclick = e => { const k = at(e); if (k >= 0) pick(names[k], 1); };
  // the arrow keys are kept from the page behind, so they arrive through openRace
  turnTab = d => { const k = [...$('rTabs').children].indexOf(document.activeElement); if (k >= 0) pick(names[(k + d + names.length) % names.length], 1); };
  pick('Unmatched');
}
let turnTab = null;
function metres(m) { return m < 1 ? `${Math.max(1, Math.ceil(m * 100))} centimetre${Math.ceil(m * 100) > 1 ? 's' : ''}` : `${Math.ceil(m)} metre${Math.ceil(m) > 1 ? 's' : ''}`; }
// one dot for each line, lit rule by rule
function paint(live, found, n) {
  // whole device pixels for every square, so that the grid stays even on any screen
  const cv = $('rCv'), g = cv.getContext('2d'), d = devicePixelRatio || 1, w = Math.floor(cv.parentElement.clientWidth * d);
  const k = Math.max(2, Math.floor(w / Math.sqrt(n * (innerWidth < 700 ? 1 : 3)))), cols = Math.floor(w / k), gap = k > 3 ? 1 : 0;
  cv.width = cols * k; cv.height = Math.ceil(n / cols) * k; cv.style.width = cv.width / d + 'px';
  cv.setAttribute('aria-label', num(n) + ' stock lines, coloured by the rule that matched them');
  // spread over the picture, so that the lines of one kind don't form stripes
  const spot = shuffle([...Array(n).keys()]), color = getComputedStyle(root), cs = [0, 1, 2, 3].map(i => color.getPropertyValue('--c' + i));
  g.fillStyle = '#3a3f4c';
  for (let i = 0; i < n; i++) g.fillRect(i % cols * k, Math.floor(i / cols) * k, k - gap, k - gap);
  let at = 0;
  const t0 = performance.now(), T = still() ? 0 : 1600;
  const step = now => {
    if (!live()) return;
    const to = T ? Math.min(found.length, Math.ceil(found.length * (now - t0) / T)) : found.length;
    for (; at < to; at++) { const s = spot[found[at].i]; g.fillStyle = cs[found[at].rule]; g.fillRect(s % cols * k, Math.floor(s / cols) * k, k - gap, k - gap); }
    if (at < found.length) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}
