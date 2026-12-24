import { describe, expect, test } from 'claude-code/testing'
import { tasks } from './plan'

describe('a plan is its list of tasks', () => {
  const text = '# Plan\n- [ ] parse the input\n- [x] draw the chart\n* [ ] write the note\nnot a task\n'
  test('counts the tasks and the open ones', () => {
    expect([tasks(text).items, tasks(text).open]).toEqual([3, 2])
    expect(tasks('nothing here').items).toBe(0)
  })
  test('marks do not change it, the tasks do', () => {
    const of = (x: string) => tasks(x).hash
    expect(of(text.replace('- [ ] parse', '- [x] parse'))).toBe(of(text))
    expect(of(text.replace('not a task', 'still not one'))).toBe(of(text))
    expect(of(text.replace('parse the input', 'parse the output'))).not.toBe(of(text))
    expect(of(`${text}- [ ] one more\n`)).not.toBe(of(text))
  })
  test('an example in a code block is no task', () => {
    expect(tasks('```\n- [ ] example\n```\n- [ ] real').items).toBe(1)
  })
})
