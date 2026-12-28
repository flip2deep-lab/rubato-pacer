// The kit gives a test five seconds. One that plays hours of fake time takes seconds on an idle computer and more
// than that on a busy one, as CI is: a file of such tests takes its `test` from here.
import { test as kit } from 'claude-code/testing'
import type { TestBody, TestOptions } from 'claude-code/testing'

export function test(name: string, ...rest: [body: TestBody] | [options: TestOptions, body: TestBody]): void {
  const [options, body] = rest.length === 1 ? [{}, rest[0]] : rest
  kit(name, { timeoutMs: 30_000, ...options }, body)
}
