/** Keep the original full-viewport styles and input handlers inside the archive. */
export function mountArchive(root: HTMLElement) {
  const frame = root.querySelector<HTMLIFrameElement>('[data-archive-frame]')!
  const lite = root.querySelector<HTMLElement>('.vault-fallback')!
  let ready = false
  let inVault = true
  let pendingOpen = false
  let rememberSelection = 0
  let code: string | undefined = history.state?.archive
  const send = (type: string, detail?: string) => frame.dispatchEvent(new CustomEvent(type, { detail }))

  root.addEventListener('archive-select', e => {
    code = (e as CustomEvent<string>).detail
    root.dataset.code = code
    if (ready) send('rhine-select', code)
  })
  root.addEventListener('archive-open', () => {
    if (ready) send('rhine-open')
    else pendingOpen = true
  })
  frame.addEventListener('rhine-selected', e => {
    code = (e as CustomEvent<string>).detail
    root.dataset.code = code
    // A single throw can cross dozens of records within one animation.
    clearTimeout(rememberSelection)
    rememberSelection = window.setTimeout(() => history.replaceState({ ...history.state, archive: code }, ''), 150)
  })
  frame.addEventListener('rhine-latest', () => {
    document.getElementById('latest')?.scrollIntoView({ block: 'start' })
    document.querySelector<HTMLAnchorElement>('#latest a')?.focus({ preventScroll: true })
  })
  const terminal = () => document.querySelector<HTMLButtonElement>('[data-terminal]')?.click()
  frame.addEventListener('rhine-terminal', terminal)

  // Forward shortcuts even before the first click in the embedded viewport.
  document.addEventListener('keydown', e => {
    if (!ready || e.defaultPrevented || e.isComposing || e.ctrlKey || e.altKey || e.metaKey ||
        !['ArrowDown','ArrowUp','ArrowRight','ArrowLeft','Enter','Escape','/'].includes(e.key) ||
        root.getBoundingClientRect().bottom < innerHeight * .6 ||
        document.querySelector('dialog[open],.rt.is-open,.expanded,#opening-sequence') ||
        (e.target as Element).closest('input,textarea,button,a,[contenteditable]')) return
    e.preventDefault()
    frame.focus({ preventScroll: true })
    frame.contentDocument?.body.dispatchEvent(new KeyboardEvent('keydown', {key: e.key, bubbles: true, cancelable: true}))
  }, true)

  new IntersectionObserver(([entry]) => {
    inVault = entry.intersectionRatio >= .2
    document.body.classList.toggle('in-vault', inVault)
    if (ready) send('rhine-visibility', inVault ? 'visible' : 'hidden')
  }, { threshold: .2 }).observe(root)

  async function fallback() {
    if (!frame.isConnected) return
    clearTimeout(timeout)
    ready = false
    frame.remove()
    root.classList.remove('has-os')
    lite.hidden = false
    const { mountFallback } = await import('./archive-fallback')
    mountFallback(root)
    if (pendingOpen) root.dispatchEvent(new Event('archive-open'))
  }
  const timeout = window.setTimeout(fallback, 30000)
  frame.addEventListener('rhine-error', fallback)
  function onReady() {
    clearTimeout(timeout)
    ready = true
    if (code) send('rhine-select', code)
    if (pendingOpen) {
      send('rhine-open')
      pendingOpen = false
    }
    if (!inVault) send('rhine-visibility', 'hidden')
  }
  frame.addEventListener('rhine-ready', onReady)
  // The frame may finish loading before the module on the blog page.
  if (frame.dataset.status === 'ready') onReady()
  if (frame.dataset.status === 'error') void fallback()
  if (location.hash === '#terminal') terminal()
}
