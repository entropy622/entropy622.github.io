import { projectTracks } from '@/data/projects'
import { profile } from '@/data/profile'
import { archiveRecords, divisions } from '@/utils/archive'
import type { BlogPost } from '@/utils/blog'

/** Use the same public IDs as the terminal and the article headers. */
export function catalog(posts: BlogPost[]) {
  const articles = new Map(posts.map(post => ['/blog/' + post.id, post]))
  const works = projectTracks.flatMap(track => track.projects)
  const files = archiveRecords(posts)
  return files.map(file => {
    const division = divisions[file.section]
    const project = file.section === 2
    const post = project ? undefined : articles.get(file.href)
    const work = project ? works[Number(file.code.slice(2)) - 1] : undefined
    const tags = post?.data.tags ?? []
    const related = files.filter(other => other.section === file.section && other.code !== file.code)
      .slice(0, 8).map(other => ({ label: other.code + '　' + other.title, href: other.href }))
    return {
      id: file.code,
      title: file.title,
      en: division.title.toUpperCase(),
      category: division.label,
      department: project ? file.meta : tags.slice(0, 2).join(' / ') || division.label,
      date: work?.year || (project ? '项目收录' : file.meta),
      lead: profile.name,
      clearance: project ? 'PROJECT FILE' : 'PUBLIC RECORD',
      abstract: post?.data.description?.trim() || work?.description || file.title,
      keywords: file.keywords,
      links: work?.links ?? related,
      source: file.href,
      // A portfolio record can point at the same article as a blog record.
      key: division.id + ':' + file.href,
      project,
    }
  })
}
export type RecordData = ReturnType<typeof catalog>[number] & { findings?: string[] }
export interface ArchiveData {
  records: RecordData[]
  categories: string[]
  columns: string[]
  demo: boolean
}
