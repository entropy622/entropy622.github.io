import { projectTracks } from '@/data/projects'
import { postKind, postKindLabel, sortPublicPosts, type BlogPost } from './blog'

export const divisions = [
  { id: 'tech', label: postKindLabel.tech, title: 'Tech Notes', code: 'X', href: '/blog/category/tech' },
  { id: 'daily', label: postKindLabel.daily, title: 'Daily Log', code: 'D', href: '/blog/category/daily' },
  { id: 'works', label: '作品', title: 'Projects', code: 'P', href: '/projects' }
] as const

export type ArchiveRecord = {
  code: string
  title: string
  href: string
  section: number
  meta: string
  keywords: string
}

export function fileCode(section: number, number: number) {
  return divisions[section].code + '-' + String(number).padStart(3, '0')
}

export function archiveRecords(posts: BlogPost[]): ArchiveRecord[] {
  const counts = [0, 0, 0]
  const next = (section: number) => ({
    section,
    code: fileCode(section, ++counts[section])
  })
  const entries = sortPublicPosts(posts).map(post => {
    const date = post.data.updatedDate ?? post.data.publishDate
    return {
      ...next(postKind(post) === 'tech' ? 0 : 1),
      title: post.data.title,
      href: '/blog/' + post.id,
      meta: [date.getFullYear(), date.getMonth() + 1, date.getDate()].map(n => String(n).padStart(2, '0')).join('.'),
      keywords: [post.data.description, ...post.data.tags].join(' ')
    }
  })
  return entries.concat(projectTracks.flatMap(track => track.projects.map(project => ({
    ...next(2),
    title: project.name,
    href: project.links[0].href,
    meta: track.title,
    keywords: project.description
  }))))
}
