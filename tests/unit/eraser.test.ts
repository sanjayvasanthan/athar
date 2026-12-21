import { describe, expect, it } from 'vitest'
import type { InkElement, InkMarkup, InkShape, InkStroke, InkText } from '@shared/types'
import { hitTest, rubOut } from '@/features/ink/geometry'

const line = (x1: number, x2: number, y = 50, step = 10): InkStroke => {
  const points: [number, number, number][] = []
  for (let x = x1; x <= x2; x += step) points.push([x, y, 0.5])
  return { id: 'a', type: 'stroke', tool: 'pen', color: '#cc0000', width: 2, opacity: 0.8, points }
}

const strokes = (elements: InkElement[] | null): InkStroke[] => (elements ?? []).filter((element): element is InkStroke => element.type === 'stroke')

describe('partial eraser', () => {
  it('cuts a line in two where the eraser passes, keeping both ends', () => {
    const result = rubOut([line(0, 200)], { x: 100, y: 50 }, 7)
    const pieces = strokes(result)
    expect(pieces).toHaveLength(2)
    const [left, right] = pieces
    // The cut sits where the ink would touch the eraser: radius 7 + half the width 1.
    expect(left.points[0][0]).toBe(0)
    expect(left.points[left.points.length - 1][0]).toBeCloseTo(92)
    expect(right.points[0][0]).toBeCloseTo(108)
    expect(right.points[right.points.length - 1][0]).toBe(200)
    for (const piece of pieces) {
      expect(piece).toMatchObject({ tool: 'pen', color: '#cc0000', width: 2, opacity: 0.8 })
      expect(hitTest(piece, { x: 100, y: 50 }, 6)).toBe(false)
    }
    expect(left.id).toBe('a')
    expect(right.id).not.toBe('a')
  })

  it('cuts between widely spaced points', () => {
    // Only two points, 200 apart: the cut must still land in the middle.
    const pieces = strokes(rubOut([line(0, 200, 50, 200)], { x: 100, y: 50 }, 5))
    expect(pieces).toHaveLength(2)
    expect(pieces[0].points.at(-1)![0]).toBeCloseTo(94)
    expect(pieces[1].points[0][0]).toBeCloseTo(106)
  })

  it('trims an end, and removes a mark entirely when all of it is rubbed', () => {
    const trimmed = strokes(rubOut([line(0, 100)], { x: 100, y: 50 }, 10))
    expect(trimmed).toHaveLength(1)
    expect(trimmed[0].points.at(-1)![0]).toBeCloseTo(89)
    expect(rubOut([line(0, 10, 50, 2)], { x: 5, y: 50 }, 20)).toEqual([])
  })

  it('leaves ink that the eraser does not reach untouched', () => {
    const stroke = line(0, 200)
    expect(rubOut([stroke], { x: 100, y: 80 }, 7)).toBeNull()
  })

  it('turns a rubbed shape into even-width pieces of the same colour', () => {
    const rect: InkShape = { id: 'r', type: 'shape', shape: 'rect', color: '#1155cc', width: 2, opacity: 1, x1: 0, y1: 0, x2: 100, y2: 60 }
    const pieces = strokes(rubOut([rect], { x: 50, y: 0 }, 6))
    // The top edge is cut once, so the outline becomes one open line around the other three sides.
    expect(pieces).toHaveLength(1)
    expect(pieces[0]).toMatchObject({ even: true, color: '#1155cc', width: 2 })
    expect(pieces[0].points[0][0]).toBeCloseTo(57)
    expect(pieces[0].points.at(-1)![0]).toBeCloseTo(43)
    // Two cuts leave two pieces.
    expect(strokes(rubOut(rubOut([rect], { x: 50, y: 0 }, 6)!, { x: 50, y: 60 }, 6))).toHaveLength(2)
    // Rubbing the middle of a rectangle (nothing there) changes nothing.
    expect(rubOut([rect], { x: 50, y: 30 }, 6)).toBeNull()
  })

  it('shortens a highlight over PDF text and leaves typed text boxes alone', () => {
    const highlight: InkMarkup = { id: 'h', type: 'markup', markup: 'highlight', color: '#ffe14d', rects: [{ x: 0, y: 40, w: 200, h: 20 }], text: 'words' }
    const note: InkText = { id: 't', type: 'text', x: 90, y: 40, w: 100, h: 20, text: 'Note', color: '#000', fontSize: 14 }
    const result = rubOut([highlight, note], { x: 100, y: 50 }, 10)!
    const rects = (result[0] as InkMarkup).rects
    expect(rects.map((rect) => [Math.round(rect.x), Math.round(rect.w)])).toEqual([
      [0, 90],
      [110, 90]
    ])
    expect(result[1]).toBe(note)
  })
})
