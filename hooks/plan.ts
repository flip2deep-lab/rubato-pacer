// The plan the person agreed to, as far as it matters here: its tasks and how many are open. No `$` here.
// The thresholds in this file are chosen by the project.

/** Minutes between two words about the plan, at least. */
export const APART = 30
/** Minutes a session stands with room before it is reminded: between two agents there is always a moment. */
export const IDLE = 5

/** Of a plan file: a number standing for the list of tasks, how many there are and how many are open.
 * A task is a line with a check box outside a code block; what is in the box is no part of the list. */
export function tasks(text: string): { hash: number; items: number; open: number } {
  let [hash, items, open] = [2166136261, 0, 0]
  let code = false
  for (const line of text.split('\n')) {
    if (/^\s*(```|~~~)/.test(line)) code = !code
    const task = code ? null : /^\s*(?:[-*+]|\d+\.) \[(.)\]\s+(.*)/.exec(line)
    if (task === null) continue
    items += 1
    if (task[1] === ' ') open += 1
    for (const c of `${task[2]!.trim()}\n`) hash = Math.imul(hash ^ c.codePointAt(0)!, 16777619) >>> 0
  }
  return { hash, items, open }
}
