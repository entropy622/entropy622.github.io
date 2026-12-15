import type { ArchiveData } from './catalog'

const data: ArchiveData = JSON.parse(document.getElementById('records')!.textContent!)
export const { records, columns: archiveColumns, demo } = data
export const categories = ['全部档案', ...data.categories]
const lanes = archiveColumns.map(label => records.flatMap((r, i) => r.category === label ? [i] : []))
export const columnFiles = (lane: number) => lanes[lane]
const locations = records.map((record, index) => {
  const lane = archiveColumns.indexOf(record.category)
  const row = 12 + lanes[lane].indexOf(index)
  return { lane, row, slot: lane * 32 + row % 32 }
})
export const fileLocation = (index: number) => locations[index]
export const labelNumber = (index: number) => 'NO.' + (demo ? records[index].id.slice(2) : records[index].id)

// A row rebase must leave the item under every column unchanged.
function gcd(a: number, b: number): number { return b ? gcd(b, a % b) : a }
export const rowPeriod = lanes.reduce((n, lane) => n / gcd(n, lane.length) * lane.length, 1)
