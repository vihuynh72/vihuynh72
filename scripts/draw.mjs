// Redraws the sky at the top of the profile README. It never edits the README itself.
// Run by .github/workflows/sky.yml once a day, so the moon in the picture is always tonight's moon.
// No dependencies on purpose, so the only thing that can go stale is Node itself.
import { writeFileSync, mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const ROOT = new URL('../', import.meta.url)

const W = 880
const H = 340
const SEA = 252 // the waterline
const MOON = { x: 744, y: 100, r: 38 }
const LAMP = { x: 685, y: 177 } // the lighthouse light
const EASE = 'cubic-bezier(.22,1,.36,1)' // the one easing curve; it never overshoots

// One blue ramp and one gold per theme. Every fill is flat: no gradients and no glows.
const THEMES = {
  dark: {
    sky: ['#0a0f2e', '#0d1437', '#111a44', '#162151', '#1c2960'], // the base, then four rings closing in on the moon
    sea: '#070b22',
    glint: '#25316d',
    cloud: '#1a2558',
    smoke: '#5b6bbd',
    land: ['#27346f', '#1e295e'],
    tree: '#34438c',
    wall: '#4a5aa8',
    tower: '#c3ccf2',
    rim: '#5b6bbd',
    moonLit: '#fff0c2',
    moonDark: '#1a2356',
    crater: '#ead7a0',
    dot: '#dfe6ff',
    gold: '#f2c14e',
    ink: '#f3f5fc',
    sub: '#aeb9e6',
    onInk: '#0a0f2e',
    beam: 0.16,
  },
  light: {
    sky: ['#a9bde9', '#b3c5ec', '#bfcff0', '#ccd9f4', '#dae4f8'],
    sea: '#8aa3da',
    glint: '#b3c5ec',
    cloud: '#e6edfb',
    smoke: '#f3f5fc',
    land: ['#3f5796', '#324781'],
    tree: '#324781',
    wall: '#5d76b6',
    tower: '#f3f5fc',
    rim: '#7f97d2',
    moonLit: '#fffdf2',
    moonDark: '#c3d0f0',
    crater: '#ece4cc',
    dot: '#ffffff',
    gold: '#e0a526',
    ink: '#0f1840',
    sub: '#2c3a74',
    onInk: '#f3f5fc',
    beam: 0.34,
  },
}

const n = (v) => +v.toFixed(2)

// ---------- the moon ----------

const SYNODIC = 29.530588853 // days from one new moon to the next
const NEW_MOON = Date.UTC(2000, 0, 6, 18, 14) // a known new moon

// phase runs 0 (new) to 0.5 (full) and back to 1; lit is the bright share of the disc
export function moon(date) {
  const days = (date - NEW_MOON) / 864e5
  const phase = (((days % SYNODIC) + SYNODIC) % SYNODIC) / SYNODIC
  return { phase, lit: (1 - Math.cos(2 * Math.PI * phase)) / 2 }
}

// The bright part: the outer edge of the disc on one side, then the shadow line (half an ellipse) back up.
function litPath({ x, y, r }, phase) {
  const waxing = phase < 0.5
  const k = Math.cos(2 * Math.PI * phase)
  const edge = waxing ? 1 : 0
  const shadow = k > 0 === waxing ? 0 : 1
  return `M${x} ${y - r}A${r} ${r} 0 0 ${edge} ${x} ${y + r}A${n(Math.abs(k) * r)} ${r} 0 0 ${shadow} ${x} ${y - r}Z`
}

// ---------- the picture ----------

// Keeps the stars off the words and off the moon.
const free = (x, y) => !(x < 330 && y > 44) && !(x < 560 && y > 122) && Math.hypot(x - MOON.x, y - MOON.y) > MOON.r + 14

function mulberry32(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const pine = (x, y, h) =>
  `M${x} ${y - h}l${n(h * 0.3)} ${n(h * 0.44)}h${n(-h * 0.13)}l${n(h * 0.25)} ${n(h * 0.56)}h${n(-h * 0.84)}l${n(h * 0.25)} ${n(-h * 0.56)}h${n(-h * 0.13)}Z`

const ISLAND = 'M462 252C478 236 500 226 528 222C552 218 566 206 592 204C622 202 640 214 664 216C690 218 712 232 726 252'
const FONT = 'ui-rounded,"SF Pro Rounded",system-ui,-apple-system,"Segoe UI",sans-serif'

// Where each cloud rests, how big it is, and how many seconds it takes to cross.
const CLOUDS = [[380, 28, 1, 150], [612, 146, 0.8, 210], [118, 10, 0.7, 120]]
const cloud = (k) =>
  `<rect y="${10 * k}" width="${120 * k}" height="${14 * k}" rx="${7 * k}"/><rect x="${24 * k}" width="${64 * k}" height="${16 * k}" rx="${8 * k}"/><rect x="${56 * k}" y="${20 * k}" width="${84 * k}" height="${10 * k}" rx="${5 * k}"/>`

// The motion, in order. Once on load: the words rise, the moon comes up from behind the sea, the stars come out,
// and the windows and the lighthouse switch on. After that the things that would really move keep moving:
// clouds, water, chimney smoke, fireflies, the lighthouse beam, one boat, and now and then a shooting star.
// Each cloud's start is timed so that a still frame shows it at its resting place.
const css = (c) => `
text{font-family:${FONT}}
.up{animation:up .5s ${EASE} backwards}
.u1{animation-delay:.06s}.u2{animation-delay:.12s}.u3{animation-delay:.18s}
.rise{animation:rise 2.4s ${EASE} .1s backwards}
.dot{animation:appear .8s ease-out backwards}
.dot.tw{animation:appear .8s ease-out backwards,tw 4.5s ease-in-out infinite}
.a0{animation-delay:.3s,2s}.a1{animation-delay:.6s,3.3s}.a2{animation-delay:.9s,4.6s}.a3{animation-delay:1.2s,5.9s}.a4{animation-delay:1.5s,7.2s}
.lit{animation:appear .3s ease-out backwards}
.w0{animation-delay:1.9s}.w1{animation-delay:2.1s}.w2{animation-delay:2.3s}
.beamOn{animation:appear .6s ease-out 2.5s backwards}
.beam{transform-box:fill-box;transform-origin:left center;animation:sweep 3.6s cubic-bezier(.37,0,.63,1) 2.5s infinite alternate}
.flash{transform-box:fill-box;transform-origin:center;animation:flash 3.6s linear 2.5s infinite}
.water{animation:appear 1s ease-out 2s backwards}
.bar{transform-box:fill-box;transform-origin:center;animation:shimmer 3.2s ease-in-out infinite alternate}
.s1{animation-delay:-.8s}.s2{animation-delay:-1.6s}.s3{animation-delay:-2.4s}
.sail{animation:sail 90s linear -34.7s infinite}
.bob{animation:bob 4s ease-in-out infinite alternate}
.shoot{opacity:0;animation:shoot 9s linear 3.5s infinite}
.shoot.b{animation-name:shoot2;animation-duration:13s;animation-delay:8s}
.wave{animation:wave 5s ease-in-out infinite alternate}
${CLOUDS.map(([x, , , secs], i) => `.c${i}{animation:c${i} ${secs}s linear ${n((-secs * (x + 220)) / 1120)}s infinite}@keyframes c${i}{from{transform:translateX(${-x - 220}px)}to{transform:translateX(${900 - x}px)}}`).join('')}
.smoke{transform-box:fill-box;transform-origin:center;animation:smoke 6s ease-out infinite}
.k1{animation-delay:-2s}.k2{animation-delay:-4s}
.fly{animation:wander 9s ease-in-out infinite,blink 2.6s ease-in-out infinite}
.go{animation:go 5s ${EASE} 3s infinite}
@keyframes up{from{opacity:0;transform:translateY(10px)}}
@keyframes rise{from{transform:translateY(176px)}}
@keyframes appear{from{opacity:0}}
@keyframes tw{50%{opacity:.2}}
@keyframes sweep{from{transform:scaleX(1)}to{transform:scaleX(-1)}}
@keyframes flash{0%,38%,62%,100%{opacity:0;transform:scale(.4)}50%{opacity:.9;transform:scale(1)}}
@keyframes shimmer{to{transform:scaleX(.55)}}
@keyframes sail{from{transform:translateX(-370px)}to{transform:translateX(590px)}}
@keyframes bob{to{transform:translateY(-2px)}}
@keyframes shoot{0%{opacity:0;transform:translate(600px,18px)}1.5%{opacity:1}7%,100%{opacity:0;transform:translate(430px,92px)}}
@keyframes shoot2{0%{opacity:0;transform:translate(520px,12px)}1%{opacity:1}5%,100%{opacity:0;transform:translate(372px,76px)}}
@keyframes wave{from{opacity:.25;transform:translateX(-6px)}to{opacity:1;transform:translateX(6px)}}
@keyframes smoke{0%{opacity:0;transform:translate(0,0) scale(.6)}15%{opacity:.55}100%{opacity:0;transform:translate(14px,-34px) scale(2.2)}}
@keyframes wander{25%{transform:translate(8px,-6px)}50%{transform:translate(15px,3px)}75%{transform:translate(4px,8px)}}
@keyframes blink{50%{opacity:.15}}
@keyframes go{0%,84%,100%{transform:translateX(0)}92%{transform:translateX(4px)}}
@media (prefers-reduced-motion:reduce){*{animation:none!important}}
`

export function sky(theme, m) {
  const c = THEMES[theme]
  const rand = mulberry32(11)
  const dots = Array.from({ length: 200 }, () => ({ x: rand() * W, y: rand() * (SEA - 10), r: 0.5 + rand() * 0.9, o: 0.45 + rand() * 0.55, beat: Math.floor(rand() * 5), tw: rand() < 0.45 }))
    .filter((p) => free(p.x, p.y))
    .map((p) => `<circle class="dot${p.tw ? ' tw' : ''} a${p.beat}" cx="${n(p.x)}" cy="${n(p.y)}" r="${n(p.r)}" opacity="${n(p.o)}"/>`)
    .join('')
  const lit = litPath(MOON, m.phase)
  const rings = [300, 210, 130, 70].map((r, i) => `<circle cx="${MOON.x}" cy="${MOON.y}" r="${r}" fill="${c.sky[i + 1]}"/>`).join('')
  const bars = [[260, 0, 54], [266, -9, 26], [272, 7, 38], [279, -4, 20], [287, 6, 30], [296, -7, 14], [306, 3, 22], [317, -3, 10], [328, 2, 14]]
    .map(([y, dx, w], i) => `<rect class="bar s${i % 4}" x="${MOON.x + dx - w / 2}" y="${y}" width="${w}" height="2.5" rx="1.25" opacity="${n(1 - i * 0.08)}"/>`)
    .join('')
  const waves = Array.from({ length: 22 }, () => ({ x: 16 + rand() * (W - 60), y: SEA + 10 + rand() * 72, w: 12 + rand() * 24 }))
    .filter((v) => Math.abs(v.x + v.w / 2 - MOON.x) > 46)
    .map((v, i) => `<rect class="wave s${i % 4}" x="${n(v.x)}" y="${n(v.y)}" width="${n(v.w)}" height="2" rx="1"/>`)
    .join('')
  const clouds = CLOUDS.map(([x, y, k], i) => `<g class="c${i}"><g transform="translate(${x} ${y})">${cloud(k)}</g></g>`).join('')
  const flies = [[478, 236], [588, 196], [652, 206], [706, 240], [540, 196]]
    .map(([x, y], i) => `<circle class="fly s${i % 4}" cx="${x}" cy="${y}" r="1.3"/>`)
    .join('')

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" role="img" aria-labelledby="title">
<title id="title">Vi Huynh. A small island at night under tonight's moon.</title>
<style>${css(c)}</style>
<defs>
<clipPath id="card"><rect width="${W}" height="${H}" rx="12"/></clipPath>
<clipPath id="lit"><path d="${lit}"/></clipPath>
<linearGradient id="trail" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="46" y2="-20"><stop offset="0" stop-color="${c.dot}"/><stop offset="1" stop-color="${c.dot}" stop-opacity="0"/></linearGradient>
</defs>
<g clip-path="url(#card)">
<rect width="${W}" height="${H}" fill="${c.sky[0]}"/>
<g class="rise">${rings}</g>
<g fill="${c.dot}">${dots}</g>
<g fill="${c.cloud}">${clouds}</g>
<g class="rise">
<circle cx="${MOON.x}" cy="${MOON.y}" r="${MOON.r}" fill="${c.moonDark}"/>
<path d="${lit}" fill="${c.moonLit}"/>
<g clip-path="url(#lit)" fill="${c.crater}"><circle cx="${MOON.x - 12}" cy="${MOON.y - 13}" r="7"/><circle cx="${MOON.x + 14}" cy="${MOON.y + 4}" r="9"/><circle cx="${MOON.x - 6}" cy="${MOON.y + 18}" r="5"/><circle cx="${MOON.x + 19}" cy="${MOON.y - 19}" r="4"/></g>
</g>
<g class="shoot"><path d="M0 0L46-20" stroke="url(#trail)" stroke-width="2" stroke-linecap="round"/></g>
<g class="shoot b"><path d="M0 0L46-20" stroke="url(#trail)" stroke-width="2" stroke-linecap="round"/></g>
<rect y="${SEA}" width="${W}" height="${H - SEA}" fill="${c.sea}"/>
<g fill="${c.glint}">${waves}</g>
<g class="water" fill="${c.moonLit}" opacity=".6">${bars}</g>
<path d="${ISLAND}Z" fill="${c.land[0]}"/>
<path d="M462 252C478 240 506 234 540 234C580 234 620 240 660 240C690 240 712 244 726 252Z" fill="${c.land[1]}"/>
<path d="${ISLAND}" fill="none" stroke="${c.rim}" stroke-width="1.5"/>
<rect x="456" y="250" width="276" height="3" rx="1.5" fill="${c.rim}"/>
<path d="${pine(494, 234, 20)}${pine(505, 232, 28)}${pine(608, 206, 24)}${pine(622, 208, 16)}${pine(642, 216, 20)}" fill="${c.tree}"/>
<g fill="${c.smoke}"><circle class="smoke" cx="564" cy="184" r="3" opacity="0"/><circle class="smoke k1" cx="564" cy="184" r="3" opacity="0"/><circle class="smoke k2" cx="564" cy="184" r="3" opacity="0"/></g>
<path d="M514 226V210h24v16ZM545 216V198h24v18ZM562 187h4v9h-4Z" fill="${c.wall}"/>
<path d="M511 211L526 199L541 211ZM542 199L557 186L572 199Z" fill="${c.tree}"/>
<g fill="${c.gold}"><rect class="lit w0" x="523" y="214" width="6" height="7"/><rect class="lit w1" x="550" y="203" width="5" height="7"/><rect class="lit w2" x="559" y="203" width="5" height="7"/></g>
<g transform="translate(${LAMP.x} ${LAMP.y})"><g class="beamOn"><path class="beam" d="M0 0L165-20V20Z" fill="${c.moonLit}" opacity="${c.beam}"/></g></g>
<path d="M678 220L681 186H689L692 220Z" fill="${c.tower}"/>
<path d="M679.3 206L680 198H690L690.7 206Z" fill="${c.land[0]}"/>
<path d="M677 183h16v3h-16ZM679 172L685 164L691 172Z" fill="${c.tree}"/>
<rect class="lit w2" x="681" y="172" width="8" height="11" fill="${c.gold}"/>
<circle class="flash" cx="${LAMP.x}" cy="${LAMP.y}" r="8" fill="${c.moonLit}" opacity="0"/>
<g fill="${c.gold}">${flies}</g>
<g class="sail"><g transform="translate(330 292)"><g class="bob"><path d="M-12 0H12L8 6H-8ZM0-2V-22L12-4Z" fill="${c.wall}"/><circle cx="-6" cy="-3" r="1.6" fill="${c.gold}"/></g></g></g>
<text class="up" x="46" y="112" font-size="56" font-weight="600" letter-spacing="-1" fill="${c.ink}">Vi Huynh</text>
<text class="up u1" x="48" y="148" font-size="20" fill="${c.sub}">Backend and AI systems</text>
<text class="up u2" x="48" y="176" font-size="20" fill="${c.sub}">I build software for the communities I belong to</text>
<g class="up u3">
<rect x="48" y="200" width="172" height="36" rx="8" fill="${c.ink}"/>
<text x="64" y="223" font-size="15" font-weight="500" fill="${c.onInk}">vihuynh72.dev</text>
<path class="go" d="M186 218h12m-5-5l5 5-5 5" fill="none" stroke="${c.onInk}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>
</g>
</g>
</svg>
`
}

// The tests import this file, so it only draws when it is run directly.
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const m = moon(new Date())
  mkdirSync(new URL('assets/', ROOT), { recursive: true })
  for (const theme of Object.keys(THEMES)) writeFileSync(new URL(`assets/sky-${theme}.svg`, ROOT), sky(theme, m))
  console.log(`drawn, moon ${Math.round(m.lit * 100)}% lit`)
}
