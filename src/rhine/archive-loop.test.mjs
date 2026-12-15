import assert from 'node:assert/strict'
import { test } from 'node:test'

// As in the browser, import the scene index after installing the page's payload.
// The longest lane also exercises records beyond the 32-row rendering pool.
const columns = ['日常', '作品', '技术笔记']
const records = [12, 10, 37].flatMap((count, lane) =>
  Array.from({length: count}, () => ({category: columns[lane]})))
const textContent = JSON.stringify({columns, categories: columns, records})
globalThis.document = {getElementById: () => ({textContent})}
const {columnFiles, fileLocation, rowPeriod} = await import('./data.ts')
const {fileAtCell, selectionCell, wrap, visibleCell, cellKey, LOOP_ROWS, LOOP_COLUMNS} = await import('./archive-loop.ts')
delete globalThis.document

test('all files map back to the same record after wrapping and rebasing', () => {
  for (let index = 0; index < records.length; index++) {
    const {lane, row} = fileLocation(index)
    assert.equal(fileAtCell({lane, row}), index)
    for (const n of [-3, -1, 1, 5]) {
      assert.equal(fileAtCell({lane: lane + columns.length * n, row: row - n * rowPeriod}), index)
    }
  }
})

test('switching unequal columns and crossing seams retains the last selected file', () => {
  for (const direction of [-1, 1]) {
    const memory = columns.map((_, lane) => columnFiles(lane)[0])
    let cell = {lane: 2, row: 12}
    for (let step = 0; step < 10000; step++) {
      const axis = step % 17 < 10 ? 'row' : 'lane'
      const index = fileAtCell(cell)
      const {lane} = fileLocation(index)
      const files = columnFiles(lane)
      const target = axis === 'row'
        ? files[wrap(files.indexOf(index) + direction, files.length)]
        : memory[wrap(lane + direction, columns.length)]
      const next = selectionCell(target, cell, {axis, direction})
      assert.equal(next[axis] - cell[axis], direction)
      assert.equal(fileAtCell(next), target)
      memory[fileLocation(target).lane] = target
      cell = next
    }
  }
})

test('the instance pool has no overlapping cells far from the origin', () => {
  const count = LOOP_COLUMNS * LOOP_ROWS
  const center = {lane: -1234.25, row: 20480.55}
  const cells = Array.from({length: count}, (_, i) => cellKey(visibleCell(i, center)))
  assert.equal(new Set(cells).size, count)
})
