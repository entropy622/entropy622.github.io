import { archiveScene } from './archive-scene'
import { files } from '@/utils/archive-client'

export function mountFallback(root: HTMLElement) {
  const get = <T extends HTMLElement = HTMLElement>(s: string) => root.querySelector<T>(s)!
  const canvas = get<HTMLCanvasElement>('canvas')
  const read = get<HTMLAnchorElement>('.vault-read')
  const reduce = matchMedia('(prefers-reduced-motion: reduce)')
  const scene = archiveScene(canvas, files[0].code)
  const lanes = [...root.querySelectorAll<HTMLButtonElement>('[data-lane]')]
  const sections = lanes.map(l => files.filter(f => f.section === Number(l.dataset.lane)))
  const wrap = (n:number, length:number) => ((n % length) + length) % length
  const positions = sections.map(() => 0)
  let lane = 0
  let opening = false

  function select(section: number, row: number, dx = section-lane, dz = row-positions[lane], animate = true) {
    lane = wrap(section, sections.length)
    const list = sections[lane]
    const index = positions[lane] = wrap(row, list.length)
    const file = list[index]
    root.dataset.code = file.code
    read.href = file.href
    get('h1').textContent = file.title
    get('[data-meta]').textContent = file.meta
    get('[data-action]').textContent = file.section === 2 ? '查看作品' : '阅读文章'
    get('[data-section]').textContent = lanes[lane].dataset.label!
    get('[data-code]').textContent = file.code
    get('[data-current]').textContent = String(index+1).padStart(2,'0')
    get('[data-total]').textContent = String(list.length).padStart(2,'0')
    lanes.forEach((b,i) => b.setAttribute('aria-pressed', String(lane === i)))
    get('.vault-ticks').replaceChildren(...list.map((_,i) => {
      const tick = document.createElement('i')
      if (index === i) tick.className = 'current'
      return tick
    }))
    if (animate) {
      scene.select(file.code, dx, dz)
      if (!reduce.matches) get('.vault-file').animate([
        { opacity: .25, transform: 'translateY(9px)' }, { opacity: 1, transform: 'translateY(0)' }
      ], { duration: 340, easing: 'ease-out' })
    }
  }
  function step(dx: number, dz: number) {
    const next = wrap(lane + dx, sections.length)
    select(next, positions[next] + dz, dx, dz)
  }
  function locate(code: string, animate = true) {
    const section = sections.findIndex(list => list.some(file => file.code === code))
    if (section === -1) return
    const row = sections[section].findIndex(file => file.code === code)
    select(section,row,section-lane,row-positions[lane],animate)
  }
  locate(root.dataset.code || files[0].code, true)
  lanes.forEach((b,i) => b.addEventListener('click', () => step(i-lane,0)))
  root.querySelectorAll<HTMLElement>('[data-step]').forEach(b => b.addEventListener('click', () => step(0, Number(b.dataset.step))))
  root.addEventListener('archive-select', event => locate((event as CustomEvent<string>).detail))
  root.addEventListener('archive-open', () => read.click())
  document.addEventListener('keydown', e => {
    if (e.isComposing || e.ctrlKey || e.altKey || e.metaKey || e.defaultPrevented || opening ||
        root.getBoundingClientRect().bottom < innerHeight*.6 || document.querySelector('dialog[open],.rt.is-open,.expanded,#opening-sequence') ||
        (e.target as Element).closest('input,textarea,[contenteditable],.rt')) return
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') step(0, e.key === 'ArrowLeft' ? -1 : 1)
    else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') step(e.key === 'ArrowUp' ? -1 : 1, 0)
    else if (e.key === 'Enter' && !(e.target as Element).closest('button,a,[role=button]')) read.click()
    else return
    e.preventDefault()
  })
  let start: {x:number, y:number} | undefined
  canvas.addEventListener('pointerdown', e => {
    if (!e.isPrimary || e.button !== 0) return
    start = {x: e.clientX, y: e.clientY}
    canvas.setPointerCapture(e.pointerId)
  })
  canvas.addEventListener('pointercancel', () => start = undefined)
  canvas.addEventListener('pointerup', e => {
    if (!start || opening || !e.isPrimary) return
    const dx = e.clientX-start.x, dy = e.clientY-start.y
    start = undefined
    if (Math.abs(dx) > 40 && Math.abs(dx)>Math.abs(dy)) return step(0,-Math.sign(dx))
    if (Math.hypot(dx,dy)>10) return
    const hit = scene.pick(e.clientX,e.clientY)
    if (!hit) return
    if (!hit.i && !hit.j) read.click()
    else step(hit.i,hit.j)
  })
  root.addEventListener('pointermove', e => {
    if (e.pointerType === 'mouse') scene.move(e.clientX / innerWidth - .5, e.clientY / innerHeight - .5)
  })
  root.addEventListener('pointerleave', () => scene.move(0,0))
  read.addEventListener('click', e => {
    if (e.metaKey || e.ctrlKey || e.altKey || e.shiftKey || e.button !== 0) return
    history.replaceState({...history.state, archive: root.dataset.code}, '')
    if (reduce.matches) return
    e.preventDefault()
    if (opening) return
    opening = true
    const href = read.href
    scene.focus(true)
    root.classList.add('is-extracting')
    setTimeout(() => location.assign(href), 340)
  })
  addEventListener('pageshow', () => {
    opening = false
    scene.focus(false)
    root.classList.remove('is-extracting')
  })
}
