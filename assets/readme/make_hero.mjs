// Builds the README's animated hero, assets/readme/hero.svg, and its still, hero-still.jpg, from the live app.
// The SVG holds four real screenshots as WebP (the start, then a hub placed on #1 three times) that cross-fade, with a cursor,
// click ripples, a pulse on each new hub and one caption per step: a GIF in full colour, at a fraction of the size.
//
// Run from the repo root, with playwright-core and a Chromium it can launch (not a project dependency):
//   PLAYWRIGHT_CORE=/path/to/playwright-core/index.mjs node assets/readme/make_hero.mjs [app URL]
// The caption font comes from web/node_modules (npm install in web/).
import { readFileSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'

const { chromium } = await import(process.env.PLAYWRIGHT_CORE || 'playwright-core')
const APP = process.argv[2] || 'https://hubradar.vercel.app'
const OUT = new URL('.', import.meta.url)
const FONT = new URL('../../web/node_modules/@fontsource/barlow-semi-condensed/files/barlow-semi-condensed-latin-600-normal.woff2', import.meta.url)
const W = 1440, H = 900, EMBED = 1.5, Q = 0.8 // CSS px of the app; embedded pixels per CSS px; WebP quality
const C = { paper: '#fdfdfb', ink: '#1a1a1a', brand: '#2d3d6d' } // web/src/index.css --paper, --ink, --brand

// ---- 1. record the app: start, then three times hover #1's number and click it (contract v1.8: places a hub there)
const browser = await chromium.launch({ args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 2 })
await page.addInitScript(() => localStorage.setItem('hh-lang', 'en'))
await page.goto(APP, { waitUntil: 'networkidle' })
await page.waitForTimeout(6000)
await page.getByRole('button', { name: /zoom out/i }).click() // one step out, so all three hubs stay in view
await page.waitForTimeout(3500)
const park = () => page.mouse.move(W - 140, H - 20)
await park()
await page.waitForTimeout(500)

const frames = [await page.screenshot()], hovers = [], hubs = []
let button
for (let k = 1; k <= 3; k++) {
  const btn = page.getByRole('button', { name: /^Place a hub: .*rank 1$/ })
  const box = await btn.boundingBox()
  if (button) assert.deepEqual(box, button, '#1 moved in the list: the cursor would click the wrong place')
  button = box
  const row = await btn.locator('xpath=ancestor::tr[1]').boundingBox()
  await btn.hover()
  await page.waitForTimeout(700)
  hovers.push({ box: row, png: await page.screenshot({ clip: row }) })
  await btn.click()
  await park()
  await page.waitForTimeout(3500)
  frames.push(await page.screenshot())
  const hub = await page.getByText(`+${k}`, { exact: true }).first().boundingBox()
  assert.ok(hub, `no marker for hub ${k}`)
  hubs.push({ x: hub.x + hub.width / 2, y: hub.y + hub.height / 2 })
}

// ---- 2. encode in the browser: downscale to EMBED as WebP (a third smaller than JPEG), measure the captions in the app's font
const enc = await browser.newPage()
const encode = (png, w, h, type = 'image/webp', q = Q) => enc.evaluate(async ({ src, w, h, type, q }) => {
  const img = new Image(); img.src = src; await img.decode()
  const c = document.createElement('canvas'); c.width = w; c.height = h
  const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(img, 0, 0, w, h)
  return c.toDataURL(type, q)
}, { src: 'data:image/png;base64,' + png.toString('base64'), w, h, type, q })

const FS = 16, PAD = 12, CH = 34 // caption font size, padding, chip height
const CAPTIONS = [
  'Every hex scored as a hub site: the 5 best areas',
  'Hub 1 on #1: the parcels it reaches stop counting, so the list moves on',
  'Hub 2 on the new #1',
  'Hub 3: only 3 areas are left with enough parcels for a hub',
]
const font = 'data:font/woff2;base64,' + readFileSync(FONT).toString('base64')
const widths = await enc.evaluate(async ({ font, texts, size }) => {
  const f = new FontFace('BSC', `url(${font})`, { weight: '600' }); await f.load(); document.fonts.add(f)
  const g = document.createElement('canvas').getContext('2d'); g.font = `600 ${size}px BSC`
  return texts.map((t) => g.measureText(t).width)
}, { font, texts: CAPTIONS, size: FS })

const F = []
for (const png of frames) F.push(await encode(png, W * EMBED, H * EMBED))
const HV = []
for (const h of hovers) HV.push(await encode(h.png, Math.round(h.box.width * EMBED), Math.round(h.box.height * EMBED)))
const still = await encode(frames[0], W * 2, H * 2, 'image/jpeg', 0.86)
await browser.close()

// ---- 3. the timeline, in seconds of one loop
const T = 18.5, CLICK = [2.75, 6.85, 10.95], END = 17 // loop length, the three clicks, when the last frame fades out
const pct = (t) => `${((100 * t) / T).toFixed(3)}%`
let css = '', n = 0
/** One animation from [time, declarations, easing to the next step] steps; returns its class. */
const anim = (steps) => {
  const k = `k${n++}`
  const body = steps.map(([t, v, ease]) => `${pct(t)}{${v}${ease ? `;animation-timing-function:${ease}` : ''}}`).join('')
  css += `@keyframes ${k}{${body}}.${k}{animation:${k} ${T}s linear infinite}`
  return k
}
const op = (pairs) => anim(pairs.map(([t, o]) => [t, `opacity:${o}`]))
/** Visible from a to b, fading over d. */
const show = (a, b, d = 0.3) => op([[0, 0], [a, 0], [a + d, 1], [b, 1], [b + d, 0], [T, 0]])
const EASE = 'cubic-bezier(.45,0,.25,1)'

const img = (href, x, y, w, h, cls = '') => `<image${cls ? ` class="${cls}"` : ''} x="${x}" y="${y}" width="${w}" height="${h}" href="${href}"/>`
const parts = [img(F[0], 0, 0, W, H)]
// frame k fades in over the click; the one below it is dropped once it is covered
for (let k = 1; k <= 3; k++) {
  const a = CLICK[k - 1] + 0.15, b = k < 3 ? CLICK[k] + 0.86 : END
  parts.push(img(F[k], 0, 0, W, H, `o ${k < 3 ? op([[0, 0], [a, 0], [a + 0.7, 1], [b, 1], [b + 0.01, 0], [T, 0]]) : show(a, b, 0.7)}`))
}
hovers.forEach((h, i) => {
  const c = CLICK[i]
  parts.push(img(HV[i], h.box.x, h.box.y, h.box.width, h.box.height, `o ${op([[0, 0], [c - 0.45, 0], [c - 0.3, 1], [c + 0.15, 1], [c + 0.85, 0], [T, 0]])}`))
})

// captions: a paper chip with an ink rule, top left of the map
const CX = 406, CY = 124
CAPTIONS.forEach((text, i) => {
  const cls = i === 0
    ? op([[0, 1], [CLICK[0] + 0.15, 1], [CLICK[0] + 0.45, 0], [T - 0.6, 0], [T - 0.2, 1], [T, 1]])
    : `o ${show(CLICK[i - 1] + 0.45, i < 3 ? CLICK[i] + 0.15 : END)}`
  parts.push(`<g class="${cls}"><rect x="${CX}" y="${CY}" width="${Math.ceil(widths[i] + 2 * PAD + 6)}" height="${CH}" fill="${C.paper}" stroke="${C.ink}" stroke-width="1.5"/>` +
    `<rect x="${CX}" y="${CY}" width="6" height="${CH}" fill="${C.brand}"/>` +
    `<text x="${CX + 6 + PAD}" y="${CY + CH / 2 + FS * 0.36}">${text.replace(/&/g, '&amp;')}</text></g>`)
})

// a ripple at each click, a pulse on each new hub
const ring = (x, y, r, w, t0, dur, s0, s1) =>
  `<circle class="o fx ${anim([[0, `opacity:0;transform:scale(${s0})`], [t0, `opacity:0;transform:scale(${s0})`], [t0 + 0.02, `opacity:.95;transform:scale(${s0})`, 'cubic-bezier(.2,.6,.35,1)'], [t0 + dur, `opacity:0;transform:scale(${s1})`], [T, `opacity:0;transform:scale(${s1})`]])}" cx="${x}" cy="${y}" r="${r}" fill="none" stroke="${C.brand}" stroke-width="${w}"/>`
const bx = button.x + button.width / 2, by = button.y + button.height / 2
CLICK.forEach((c, i) => {
  parts.push(ring(bx, by, 16, 2.5, c, 0.6, 0.5, 1.7))
  parts.push(ring(hubs[i].x, hubs[i].y, 22, 3, c + 0.55, 1.3, 0.4, 2.6))
  parts.push(ring(hubs[i].x, hubs[i].y, 22, 2, c + 0.9, 1.3, 0.4, 2.6))
})

// the cursor: in from the map, onto #1's number for each click, aside between clicks, then away
const at = (x, y, o = 1) => `transform:translate(${x.toFixed(1)}px,${y.toFixed(1)}px);opacity:${o}`
const start = [W * 0.68, H * 0.78], rest = [bx + 140, by + 250] // rest: the empty panel below the list
const moves = [[0, at(...start, 0)], [0.6, at(...start, 0)], [0.9, at(...start), EASE], [2.25, at(bx, by)]]
CLICK.forEach((c, i) => {
  moves.push([c + 0.35, at(bx, by), EASE], [c + 1.15, at(...rest)])
  if (i < 2) moves.push([CLICK[i + 1] - 1.25, at(...rest), EASE], [CLICK[i + 1] - 0.5, at(bx, by)])
})
moves.push([15.6, at(...rest), EASE], [16.4, at(rest[0] + 120, rest[1] + 70, 0)], [T, at(rest[0] + 120, rest[1] + 70, 0)])
const press = anim([[0, 'transform:scale(1)'], ...CLICK.flatMap((c) => [[c - 0.08, 'transform:scale(1)'], [c, 'transform:scale(.8)'], [c + 0.15, 'transform:scale(1)']]), [T, 'transform:scale(1)']])
parts.push(`<g class="o ${anim(moves)}"><g class="tip ${press}"><g transform="scale(1.35)" filter="url(#sh)">` +
  `<path d="M0 0V17.2L4.6 13.1 7.6 20 10.6 18.7 7.7 12H13.3Z" fill="#fff" stroke="${C.ink}" stroke-width="1.3" stroke-linejoin="round"/></g></g></g>`)

const label = 'HubRadar ranks the five best areas of Hamm for a shared parcel hub on a heat map. A hub is placed on the #1 area three times: ' +
  'each time the area it reaches turns green, because those parcels no longer count, and the ranking moves on to the next best area.'
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${label}">
<defs><filter id="sh" x="-50%" y="-50%" width="200%" height="200%"><feDropShadow dx="0" dy="1" stdDeviation="1.1" flood-opacity=".35"/></filter></defs>
<style>@font-face{font-family:BSC;font-weight:600;src:url(${font}) format("woff2")}
text{font:600 ${FS}px BSC,"Arial Narrow",Arial,sans-serif;fill:${C.ink}}
.o{opacity:0}.fx{transform-box:fill-box;transform-origin:center}.tip{transform-box:fill-box;transform-origin:0 0}
${css}
@media (prefers-reduced-motion:reduce){*{animation:none!important}}</style>
${parts.join('\n')}
</svg>
`
writeFileSync(new URL('hero.svg', OUT), svg)
writeFileSync(new URL('hero-still.jpg', OUT), Buffer.from(still.split(',')[1], 'base64'))
console.log(`hero.svg ${(svg.length / 1e6).toFixed(2)} MB, hero-still.jpg written; hubs at`, hubs.map((h) => `${h.x.toFixed(0)},${h.y.toFixed(0)}`).join(' '))
