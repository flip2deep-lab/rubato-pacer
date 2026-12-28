// The ducks: a session wears a band on its wing, its agents stand by it. Drawn by code on a pixel grid, no `$`.
// A port of the accepted drawing (session.mjs): the pixels are its own; added here are the types, the turn of seats
// between sessions, a theme that may be unknown, and a class a duck so that they can be told apart.
import type { Duck, Flock, Kind, State } from '../types'

export type { Duck, Flock, Kind, State }
export type Theme = 'light' | 'dark' | undefined
type Palette = Record<string, string>
type Part = (f: number) => string

/** Who is drawn of `max`: every session first, then their agents in turn, one each. The rest is `hidden`. */
export function cast(sessions: readonly Flock[], max: number) {
  const heads = Math.min(max, sessions.length)
  const take: number[] = sessions.slice(0, heads).map(() => 0)
  let left = max - heads
  for (let more = true; more && left > 0;) {
    more = false
    for (let i = 0; i < heads && left > 0; i++) {
      if (take[i]! < sessions[i]!.agents.length) {
        take[i]!++
        left--
        more = true
      }
    }
  }
  const all = sessions.reduce((n, q) => n + 1 + q.agents.length, 0)
  return { heads, take, hidden: all - heads - take.reduce((a, b) => a + b, 0) }
}

const C: Palette = { Y: '#FFCF33', D: '#E3A008', L: '#FFF0B3', B: '#F0702E', b: '#C24E17', E: '#26215C', W: '#fff', M: '#E8338F', m: '#A91E66' }
const OLD: Palette = { ...C, Y: '#C6C0B4', D: '#8E8778', L: '#fff', B: '#D98A4E', b: '#A8622E' }
const P = '#6C5CE0', Q = '#3C3489', GOLD = '#C9962B', GREY = '#B3B3B3'
const R = (x: number, y: number, w: number, h: number, c: string) => `<path fill="${c}" d="M${x} ${y}h${w + .03}v${h + .03}h${-w - .03}z"/>`
// art from strings: a letter is a pixel, a colour is one path
const px = (s: readonly string[], x: number, y: number, pal = C) => {
  const d: Palette = {}
  s.forEach((r, j) => { for (let i = 0, n = 1; i < r.length; i += n) { for (n = 1; r[i + n] === r[i];) n++; const c = pal[r[i]!]; if (c) d[c] = (d[c] || '') + `M${x + i} ${y + j}h${n + .03}v1.03h${-n - .03}z` } })
  return Object.entries(d).map(([c, p]) => `<path fill="${c}" d="${p}"/>`).join('')
}
const rows = (s: string) => s.split(',')

// --- a session: looks right, at its agents; the raised wing wears the band ---
const HEAD = '      YYYYYY,    YYYYYYYYYY,   YYYYYYYYLLYY,   YYYYYYYYWEYY,   YYYYYYYYEEYBBB,   YYYYYYYYYYBBBBB,    YYYYYYYYYbbbb,     YYYYYYYY,      YYYYYY'
const STAND = rows(HEAD + ',YY  YYYYYYYYY,YYYYYYYYYYYYYY,YYYYDDDDDDYYYY,YYYYYDDDDDYYYY,DYYYYYYYYYYYYY, DYYYYYYYYYYYD,  DDYYYYYYYDD,     DDDDDD,     bb,     BBBBB')
const PAW = rows('      B B B,      BBBBB,       BBB,   m MMMMM,   mMMMMMM,    MWWWMM,    MMWWWM,   bMMMMM,  bbbMM,bbbb')
const SLEEP = rows('        YYYYYY,      YYYYYYYYY,YY   YYYYYYYEEYY,YYY  YYYYYYYYYYBBB,YYYYYYYYYYYYYYbbbb,YYYDDDDDDYYYYY,YYYYDDDDDYYmMMMMM,DYYYYYYYYYYMWWWMBBB, DYYYYYYYYYMMMMMBBBB,  DDDDDDDDDmMMMMmBB')
const Z = rows('ZZZZZ,   Z ,  Z  , Z   ,ZZZZZ')
// a pale outline: the edge of the shape only, the band stays
const outline = (g: readonly string[], t: number) => g.map((r, j) => [...r].map((c, i) => c === ' ' ? ' ' : 'Mm'.includes(c) ? 'M'
  : [[t, 0], [-t, 0], [0, t], [0, -t]].some(([a, b]) => (g[j + b!]?.[i + a!] ?? ' ') === ' ') ? 'o' : ' ').join(''))
const merge = (a: readonly string[], b: readonly string[], x: number, y: number) => a.map((r, j) => { const o = [...r.padEnd(27)]; [...(b[j - y] || '')].forEach((c, i) => { if (c !== ' ') o[x + i] = c }); return o.join('') })
function session(state: Flock['state'], x: number, g: number, f: number, room: boolean, small: boolean, faint: number) {
  if (state === 'sleep') { // lies low and breathes, a «z» over its head
    const lie = SLEEP.map(r => small ? r.replaceAll('W', 'M') : r)
    const art = f ? [lie[0]!, ...lie.slice(0, 6), ...lie.slice(6)] : lie
    return px(art, x, g - art.length) + px(Z, x + (f ? 18 : 17), g - (f ? 22 : 20), { Z: P })
  }
  const art = merge(STAND, PAW, 13, f ? 5 : 7).map(r => small ? r.replaceAll('W', 'M') : r) // small, the white stripes only wash the band out
  return state === 'unseen' ? `<g opacity="${faint}">${px(outline(art, room ? 1 : 2), x, g - art.length, { o: 'currentColor', M: C.M! })}</g>` : px(art, x, g - art.length)
}

// --- agents: four ages, by the model ---
const BODY = rows('         YYYYYY,        YYYYYYYY,       YLLYYYYYYY,       YLYYYYYYYY,      BYWEYYYYYYY,   BBBBYEEYYYYYYY,  BBBBBYYYYYYYYYY,   bbbbYYYYYYYYYD,       YYYYYYYYDD,        YYYYYYDD    YY,       YYYYYYYYY  YYYD,    YYYYYYYYYYYYYYYYYD,   YYYYYYYYYYYYYYYYYYD,   YYYYYYYYYYYYYYYYYD,   YYYYYYYYYYYYYYYYDD,   DYYYYYYYYYYYYYYYD,    DYYYYYYYYYYYYYDD,     DDYYYYYYYYDDD,       DDDDDDDDD')
const WING = rows('  DDDDDD,DYYYYYYD,DYYYYYD, DDDDD')
const SON = rows('       YYYY,      YYYYYY,     YLLYYYY,    BYWEYYYY,  BBBYEEYYYY,   bbbYYYYYD,      YYYYDD   ,     YYYYYY  YY,   YYYYYYYYYYYYD,  YYYYYYYYYYYYYD,  YYYYYYYYYYYYYD,  DYYYYYYYYYYYD,   DYYYYYYYYYDD,    DDDDDDDDD')
const SWING = rows('  DDDDD,DYYYYYD, DDDDD')
const HAI = rows('   YYYY,  YYYYYY,  YEYYYY,BBYEYYYY,bbYYYYYD,   YYYD  Y,  YYYYYYYY, YYYDDYYYD, YYYYYYYYD,  DYYYYDD')
const BEARD = rows(' gwwwww,gwwwwwwg,gwwwwwwg,gwwwwwg,gwwwwwg, gwwwg, gwwwg,  gwg,   g')
const feet = (x: number, y: number, l: number, r: number, c: Palette) => [l, r].map(o => R(x + o, y, 2, 2, c.b!) + R(x + o - 2, y + 2, 4, 1, c.B!)).join('')
// h, w: height and width; seat: place at the desk; art(x, y, frame 0|1, state)
type Model = { h: number; w: number; seat: number; up: number; art: (x: number, y: number, f: number, s: State) => string }
const KIND: Record<Kind, Model> = {
  haiku: { h: 11, w: 10, seat: 18, up: 6, art(x, y, f, s) { // hops and kicks; waiting, swings its feet
    const hop = s === 'working' && f ? -2 : 0
    return px(HAI, x, y + hop) + (hop ? R(x + 6, y + 4, 3, 1, C.D!) : '') + R(x + 3 - f, y + 10 + hop, 2, 1, C.B!) + R(x + 6 + (s === 'waiting' ? f * 2 : f), y + 10 + hop - (s === 'waiting' && f ? 1 : 0), 2, 1, C.B!)
  } },
  sonnet: { h: 17, w: 15, seat: 16, up: 0, art(x, y, f, s) { // types with its wings; waiting, blinks and shifts
    const t = s === 'working' && f, blink = s === 'waiting' && f
    return px(SON, x, y) + (blink ? R(x + 6, y + 3, 2, 2, C.Y!) + R(x + 6, y + 4, 2, 1, C.E!) : '') + px(SWING, x + (t ? 4 : 7), y + (t ? 7 : 9)) + feet(x, y + 14, 5 + (blink ? 1 : 0), 9, C)
  } },
  opus: { h: 22, w: 21, seat: 16, up: 0, art(x, y, f, s) { // sets its glasses right, the tassel swings
    const fix = s === 'working' && f ? 1 : 0
    return px(BODY, x, y) + R(x + 7, y + 3 - fix, 5, 4, Q) + R(x + 8, y + 4 - fix, 3, 2, C.Y!) + R(x + 9, y + 4 - fix, 1, 2, C.E!) + R(x + 12, y + 4 - fix, 5, 1, Q)
      + R(x + 9, y - 1, 6, 2, Q) + R(x + 5, y - 2, 14, 1, P) + R(x + (f ? 19 : 18), y - 1, 1, 3, GOLD) + R(x + (f ? 19 : 17), y + 2, 2, 2, GOLD)
      + px(WING, x + (fix ? 5 : 9), y + (fix ? 8 : 11)) + feet(x, y + 19, 7, 12, C)
  } },
  fable: { h: 22, w: 21, seat: 16, up: 0, art(x, y, f, s) { // strokes its beard; waiting, nods off
    const nod = s === 'waiting' && f ? 2 : 0, pet = s === 'working' && f, h = y + nod
    return px(BODY, x, y, OLD) + (nod ? R(x + 8, h + 4, 2, 2, OLD.Y!) + R(x + 7, h + 4, 4, 1, C.E!) : '') + R(x + 6, h + 2, 5, 1, C.W!)
      + R(x + 7, h + 6, 4, 1, GOLD) + R(x + 11, h + 5, 5, 1, GOLD) + px(BEARD, x + 3, h + 8, { w: '#FFFDF6', g: '#7F7869' }) + R(x + 12, y - 2, 1, 2, OLD.D!)
      + px(WING, x + (pet ? 5 : 9), y + (pet ? 13 : 11), OLD) + feet(x, y + 19, 7, 12, OLD)
  } },
}
const MARK: Partial<Record<State, (x: number, y: number, f: number, c?: string) => string>> = {
  waiting: (x, y, f, c = P) => px(rows(' vvv ,v   v,    v,  vv ,  v  ,     ,  v  '), x + f * 2, y, { v: c }),
  done: (x, y) => [3, 4, 5, 4, 3, 2, 1].map((h, i) => R(x + i, y + h, 1.3, 2, '#1FA971')).join(''),
  failed: (x, y) => [[0, 0], [1, 1], [2, 2], [3, 3], [4, 4], [4, 0], [3, 1], [1, 3], [0, 4]].map(([a, b]) => R(x + a!, y + b!, 1.3, 1.3, '#D1495B')).join(''),
}
const laptop = (x: number, y: number, w: number) => R(x, y, w, 2, GREY) + R(x, y + 2, w, 1, '#878787')
const desk = (x: number, g: number, f: number) => R(x, g - 9, 17, 2, '#A8703A') + R(x + 1, g - 7, 2, 7, '#7E5128') + R(x + 14, g - 7, 2, 7, '#7E5128')
  + R(x + 1, g - 20, 11, 10, '#9A9A9A') + R(x + 2, g - 19, 9, 8, '#1E1A45') + R(x + 1, g - 10, 15, 1, '#C4C4C4')
  + ['#4fc3f7', '#ff8ab0', '#ffd54f'].map((c, i) => R(x + 3 + (i ? 1 : 0), g - 18 + i * 2, 3 + i + f, 1, c)).join('')
function agent({ k, s }: Duck, x: number, g: number, f: number, room: boolean, theme: Theme) {
  const m = KIND[k] || KIND.sonnet, y = g - m.h
  if (room && (s === 'working' || s === 'waiting' || s === 'failed')) { // at the desk
    const X = x + m.seat, up = y - m.up
    let o = desk(x, g, s === 'working' ? f : 0)
    if (m.up) o += [['#6C5CE0', 2], ['#C0392B', 4], ['#1FA971', 6]].map(([c, h]) => R(X, g - (h as number), 11, 2, c as string)).join('')
    o += m.art(X, up, s === 'failed' ? 0 : f, s)
    if (s === 'waiting') o += R(x + 2, g - 19, 9, 8, '#1E1A45') + MARK.waiting!(x + 3, g - 19, f, '#C9C2FF') // on its screen
    if (s === 'failed') { // a "blue screen" in the colours of the app
      const [bg, ink] = theme === 'dark' ? ['#191919', '#F9F9F9'] : ['#fff', '#191919']
      o += R(x + 2, g - 19, 9, 8, bg!) + px(rows('i  i,  i ,   i,    ,iiiii'), x + 3, g - 18, { i: ink! }) + px(rows(' w,ww,ww'), X + m.w - 1, up + 1, { w: '#4fa8e8' })
    }
    return o
  }
  const tall = k === 'haiku' ? 8 : 9 // the mark stands before the beak
  return m.art(x, y, s === 'working' || s === 'waiting' ? f : 0, s)
    + (s === 'arrived' ? laptop(x + (k === 'haiku' ? 0 : k === 'sonnet' ? 2 : 4), y + (k === 'haiku' ? 6 : k === 'sonnet' ? 9 : 12), m.w - (k === 'haiku' ? 5 : 8)) : '')
    + (MARK[s] ? MARK[s]!(x - 3, Math.max(0, y - tall), s === 'waiting' ? f : 0) : '')
}
const DIGITS = ['75557', '26227', '71747', '71717', '55711', '74717', '74757', '71111', '75757', '75717']
// "+N": digits 3x5, a pixel is 2x2
const plus = (n: number, x: number, g: number) => [...'+' + n].map((ch, i) => [...(ch === '+' ? '02720' : DIGITS[Number(ch)]!)].map((v, j) =>
  [4, 2, 1].map((b, c) => +v & b ? R(x + i * 8 + c * 2, g - 12 + j * 2, 2, 2, 'currentColor') : '').join('')).join('')).join('')

const COLOR = { light: '#1F2328', dark: '#F0F6FC', none: '#848D97' } // none: reads on white and on near black

const H = 24

/** Who stands where: a part for each duck, and how wide they are together. */
function lay(sessions: readonly Flock[], room: boolean, max: number, small: boolean, theme: Theme): { parts: Part[]; wide: number } {
  const g = H, { heads, take, hidden } = cast(sessions, max)
  let x = 0
  const parts: Part[] = []
  const duck = (name: string, draw: Part) => parts.push(f => `<g class="d ${name}">${draw(f)}</g>`)
  sessions.slice(0, heads).forEach((q, i) => {
    const at = x
    duck(`session ${q.state}`, f => session(q.state, at, g, f, room, small, theme ? .5 : .8))
    x += 27
    for (const a of q.agents.slice(0, take[i])) {
      const m = KIND[a.k], desked = room && (a.s === 'working' || a.s === 'waiting' || a.s === 'failed'), at = x + (desked ? 0 : 3)
      duck(`agent ${a.k} ${a.s}`, f => agent(a, at, g, f, room, theme))
      x += desked ? m.seat + m.w + 3 : m.w + 5
    }
    x += 5 // between sessions
  })
  x -= 5
  if (hidden) { const at = x + 2; parts.push(() => `<g class="plus${hidden}">${plus(hidden, at, g)}</g>`); x = at + 8 * String(hidden).length + 6 }
  return { parts, wide: x + 1 }
}

/** One `<svg>` of two frames. Room: desks, up to 12 ducks; else the strip, up to 6. */
export function scene(sessions: readonly Flock[], { room = false, height = room ? 20 : 18, theme }: { room?: boolean; height?: number; theme?: Theme } = {}): string {
  const { parts, wide: w } = lay(sessions, room, room ? 12 : 6, height <= 24, theme)
  const draw = (f: number) => parts.map(p => p(f)).join('')
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-1 0 ${w} ${H}" width="${+(w * height / H).toFixed(1)}" height="${height}" color="${COLOR[theme ?? 'none']}">`
    + '<style>.f1{visibility:hidden;animation:q .8s steps(1) infinite -.4s}.f0{animation:q .8s steps(1) infinite}@keyframes q{0%{visibility:visible}50%{visibility:hidden}}@media(prefers-reduced-motion:reduce){.f0,.f1{animation:none}}</style>'
    + `<g class="f0">${draw(0)}</g><g class="f1">${draw(1)}</g></svg>`
}

/** A pixel of the drawing in the app's cells: 1.5 px, and a cell of its code font is 7.8 x 16 px (13 px, its default). */
export const CELL = { x: 1.5 / 7.8, y: 1.5 / 16 }
/** An app draws no tree over 100,000 characters; a square takes up to 145. */
const SQUARES = 650

/** How many ducks fit in so many columns, and the columns they take; null, when not even one does. */
export function fitting(sessions: readonly Flock[], columns: number): { most: number; columns: number } | null {
  for (let most = Math.min(12, sessions.reduce((n, q) => n + 1 + q.agents.length, 0)); most > 0; most--) {
    const { wide, list } = tiles(sessions, most, 0)
    if (wide * CELL.x <= columns && Math.max(list.length, tiles(sessions, most, 1).list.length) <= SQUARES) return { most, columns: +(wide * CELL.x).toFixed(3) }
  }
  return null
}

export type Tile = readonly [x: number, y: number, w: number, h: number, color: string]

/** One frame of the same ducks as rectangles, for a place that takes no `<svg>`: no two overlap, all lie in `wide` x `tall`. */
export function tiles(sessions: readonly Flock[], max: number, frame: number): { wide: number; tall: number; list: Tile[] } {
  const { parts, wide } = lay(sessions, false, max, true, undefined)
  const grid = Array.from({ length: H }, () => new Array<string>(wide).fill(''))
  for (const [, color, d] of parts.map(p => p(frame)).join('').matchAll(/<path fill="([^"]+)" d="([^"]+)"/g)) {
    for (const [, x, y, w, h] of d!.matchAll(/M(-?[\d.]+) (-?[\d.]+)h([\d.]+)v([\d.]+)/g)) {
      const right = +x! + 1 + Math.max(1, Math.floor(+w!)), foot = +y! + Math.max(1, Math.floor(+h!))
      for (let j = Math.max(0, +y!); j < Math.min(H, foot); j++) {
        for (let i = Math.max(0, +x! + 1); i < Math.min(wide, right); i++) grid[j]![i] = color === 'currentColor' ? COLOR.none : color!
      }
    }
  }
  // Equal runs of rows that follow each other are one tile.
  const list: [number, number, number, number, string][] = []
  let open = new Map<string, [number, number, number, number, string]>()
  grid.forEach((row, y) => {
    const now: typeof open = new Map()
    for (let x = 0, n = 1; x < wide; x += n) {
      for (n = 1; row[x + n] === row[x];) n++
      if (!row[x]) continue
      const key = `${x} ${n} ${row[x]}`
      const tile = open.get(key) ?? [x, y, n, 0, row[x]!]
      if (tile[3]++ === 0) list.push(tile)
      now.set(key, tile)
    }
    open = now
  })
  return { wide, tall: H, list }
}
