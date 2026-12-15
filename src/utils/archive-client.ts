import type { ArchiveRecord } from './archive'

export const files: ArchiveRecord[] = JSON.parse(document.getElementById('archive-data')!.textContent!)
export const searchFiles = (text: string) => {
  const parts = text.toLowerCase().trim().split(/\s+/)
  return files.filter(file => {
    const source = [file.code, file.title, file.meta, file.keywords].join(' ').toLowerCase()
    return parts.every(part => source.includes(part))
  })
}
