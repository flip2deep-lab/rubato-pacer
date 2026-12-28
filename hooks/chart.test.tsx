import { describe, expect, mock, test } from 'claude-code/testing'
import { bars, columns } from './chart'
import { EARLY, QUIET } from './shape'
import type { Hist, Row } from './shape'
import { words } from './words'

const w = words('en')

const T = 30_000_000
const row = (i: number, used: number, mode = 2, idle = 0, marks = 0): Row =>
  [T + i * 300, used, 40, 12, mode, idle, 5, 20, 5, 3, marks, 92, 0, 0, 0, 0, 0, 0, 0, 300, 2, 0]
const hist: Hist = {
  rows: [row(0, 60, 0), row(1, 93), row(2, 100, 2, 45), row(3, 20, 2, 0, QUIET), row(4, 30, 1, 0, EARLY)],
  weeks: [], resets: [[T, 97], [T + 10_080, 64]],
}

describe('the drawing', () => {
  const svg = columns(hist, T + 10_100, w)
  test('has a column a window and one a week, and says each in words', () => {
    expect(svg.match(/class="w/g)!.length).toBe(5)
    expect(svg.match(/class="k/g)!.length).toBe(2)
    expect(svg).toContain('7% left')
    expect(svg).toContain('ran out 45 min early')
  })
  test('a week that is not over yet is not a reset', () => {
    expect(columns(hist, T + 5, w).match(/class="k/g)!.length).toBe(1)
  })
  test('tells apart the windows Rubaduck did not steer', () => {
    expect(svg).toContain('class="w log"')
    expect(svg).toContain('class="w off"')
  })
  test('stays small with eight weeks of windows', () => {
    const rows = Array.from({ length: 269 }, (_, i) => row(i, i % 101))
    expect(columns({ rows, weeks: [], resets: [] }, T + 1e6, w).length).toBeLessThan(20_000)
  })
})

test('in text: a line a window, the latest last, never wider than asked', () => {
  const lines = bars(hist, 40, w)
  expect(lines.length).toBe(5)
  expect(lines[1]).toContain('7%')
  expect(lines[2]).toContain('ran out 45 min early')
  expect(lines.every(x => x.length <= 40)).toBe(true)
  expect(bars(undefined, 40, w)).toEqual([])
})

const PANE = {
  plugin: 'rubaduck', component: 'Pane', requestId: 'rubaduck-chart',
  props: { title: 'Rubaduck', isFocused: false, bodyColumns: 60, placement: 'dock', scroll: { offset: 0, bodyRows: 20 }, view: {} },
} as const

for (const held of [hist, undefined]) {
  test(`the pane draws on every surface, ${held ? 'with' : 'without'} a record`, async ($, on) => {
    mock.clock(on)
    mock.store(on, held ? { hist: held } : {})
    for (const surface of ['terminal', 'desktop', 'vscode', 'mobile'] as const) {
      const ui = await $.ui.mount({ ...PANE, surface })
      const found = await ui.find(held ? (surface === 'terminal' ? { type: 'Text', text: /7%/ } : { type: 'Svg' }) : { type: 'Text', text: /No window/ })
      expect(found !== undefined).toBe(true)
      await ui.unmount()
    }
  })
}

test('/rubaduck chart opens the pane that is drawn', async ($, on) => {
  mock.clock(on)
  mock.store(on, { hist })
  const opened: string[] = []
  on('ui.open', (_, e) => { opened.push(e.id); return { value: { isPlaced: true } } as never })
  await $.command.run({ command: 'rubaduck', args: 'chart' } as never)
  expect(opened).toEqual([PANE.requestId])
})
