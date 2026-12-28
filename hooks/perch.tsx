// The ducks on the edge of the prompt, drawn on the app's side: squares, since that place takes no Svg.
import type { ClientSurface, RenderElement } from 'claude-code'

import { CELL, tiles } from './ducks'
import type { Flock } from './ducks'

const at = (n: number) => +n.toFixed(3)

/** `most`: how many ducks fit. A step is the other frame; nobody looking, or less motion asked for, there is none. */
export default function Perch({ flock, most }: { flock: Flock[]; most: number }, s: ClientSurface<number>): RenderElement {
  if (s.state === undefined) {
    s.setState(0)
    s.every(400, () => {
      if (s.isWindowFocused && !s.isMotionReduced) s.setState(1 - (s.state ?? 0))
    })
  }
  const { Box } = s.elements
  const { wide, tall, list } = tiles(flock, most, s.state ?? 0)
  return (
    <Box width={at(wide * CELL.x)} height={at(tall * CELL.y)}>
      {list.map(([x, y, w, high, color]) => (
        <Box position="absolute" left={at(x * CELL.x)} top={at(y * CELL.y)} width={at(w * CELL.x)} height={at(high * CELL.y)} backgroundColor={color as `#${string}`} />
      ))}
    </Box>
  )
}
