import { describe, expect, test } from 'claude-code/testing'

import { KINDS, against, isLoad, kindOf, note, strained, sum, teach } from './load'
import type { Kind, Ran } from './load'

const T = 30_000_000

describe('kindOf', () => {
  test('knows a program with its subcommand, whatever the path, the arguments and what comes before', () => {
    const one = kindOf('npm test')
    expect(one).toBe(kindOf('cd /a/b && FOO=1 nice /usr/bin/npm test -- --x=1 | tail -5'))
    expect(one === kindOf('npm install')).toBe(false)
    expect(kindOf('make -j8')).toBe(kindOf('make /some/path'))
  })
  test('says nothing of a wait or of nothing', () => {
    expect(kindOf('sleep 30')).toBe(undefined)
    expect(kindOf('cd /x')).toBe(undefined)
    expect(kindOf('')).toBe(undefined)
  })
})

describe('teach', () => {
  test('comes to the median and stays near it when a few run long', () => {
    let k: Kind[] = []
    for (let i = 0; i < 60; i++) k = teach(k, 1, i % 5 === 0 ? 200 : 18 + (i % 4), T + i)
    expect(k[0]![1] > 17 && k[0]![1] < 24).toBe(true)
    expect(against(k, 1, 40) > 1.6).toBe(true)
  })
  test('leaves out what it hardly knows and waits with a ceiling', () => {
    let k: Kind[] = []
    for (let i = 0; i < 4; i++) k = teach(k, 1, 20 + i, T)
    expect(against(k, 1, 90)).toBe(0)
    for (let i = 0; i < 20; i++) k = teach(k, 2, 60, T)
    expect(against(k, 2, 180)).toBe(0)
  })
  test('keeps the kinds seen last', () => {
    let k: Kind[] = []
    for (let i = 0; i < 50; i++) k = teach(k, i, 10, T + i)
    expect(k.length).toBe(KINDS)
    expect(k.some(x => x[0] === 49)).toBe(true)
    expect(k.some(x => x[0] === 0)).toBe(false)
  })
})

describe('sum', () => {
  const ran = (t: number, s: number, kind: number, x: number, agent = true): Ran => ({ t: T + t, s, kind, x, agent })
  test('takes the middle of the last five and the share agents stood', () => {
    const all = [ran(-40, 900, 1, 9), ran(-20, 600, 1, 1), ran(-10, 600, 2, 3), ran(-5, 300, 1, 2), ran(0, 300, 2, 4, false)]
    // 10 + 10 + 5 minutes of one agent's thirty.
    expect(sum(all, T, 0.5)).toEqual({ slow: 3, stand: 0.83 })
    expect(strained(sum(all, T, 0.5))).toBe(true)
    expect(strained(sum(all, T, 2))).toBe(false)
  })
  test('counts only the part of a long command that lies within the half hour', () => {
    const all = [ran(-29, 3600, 1, 2), ran(-1, 6, 2, 2), ran(0, 6, 1, 2)]
    expect(sum(all, T, 0.5)!.stand).toBe(0.04)
  })
  test('is silent on one kind, on two commands, without agents', () => {
    expect(sum([ran(-3, 60, 1, 3), ran(-2, 60, 1, 3), ran(-1, 60, 1, 3)], T, 1)).toBe(undefined)
    expect(sum([ran(-3, 60, 1, 3), ran(-2, 60, 2, 3)], T, 1)).toBe(undefined)
    expect(sum([ran(-3, 60, 1, 3), ran(-2, 60, 2, 3), ran(-1, 60, 1, 3)], T, 0)).toBe(undefined)
  })
})

test('two weeks of it take under 9 KB', () => {
  let k: Kind[] = []
  for (let i = 0; i < 40; i++) k = teach(k, 4_000_000_000 + i, 1234.56, T)
  let log: [number, number, number][] = []
  for (let i = 0; i < 700; i++) log = note(log, T + i * 30, { slow: 12.34, stand: 0.67 })
  expect(isLoad({ k, log })).toBe(true)
  expect(JSON.stringify({ k, log }).length).toBeLessThan(9 * 1024)
})
