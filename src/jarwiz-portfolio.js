// A persistent poster remains beneath every film. Each visible scene can play;
// scrolling never hands a single shared player from one scene to another.
const videos = [...document.querySelectorAll('video[data-demo]')]
const toggle = document.querySelector('#motion-toggle')
const header = document.querySelector('.site-header')
const reduced = matchMedia('(prefers-reduced-motion: reduce)')
const minimumVisible = .5
const failed = new Set()
const states = new Map(videos.map(video => [video, {
  stage: video.closest('.jarwiz-video-stage, .film-stage') || video.parentElement,
  visible: false, wanted: false, pending: false, epoch: 0, frame: 0, retries: 0, blocked: false,
}]))
let motionOverride
let scrollFrame = 0

function motionEnabled() {
  return motionOverride ?? (!reduced.matches && !navigator.connection?.saveData)
}
function syncMotionLabel() {
  if (!toggle) return
  toggle.hidden = false
  toggle.textContent = motionEnabled() ? 'Motion on' : 'Motion off'
  toggle.setAttribute('aria-pressed', String(motionEnabled()))
  toggle.setAttribute('aria-label', motionEnabled() ? 'Pause product animations' : 'Enable product animations')
}
function cover(video) {
  const state = states.get(video)
  state.stage.classList.remove('is-playing')
  if (state.frame && video.cancelVideoFrameCallback) video.cancelVideoFrameCallback(state.frame)
  state.frame = 0
}
function reveal(video, epoch) {
  const state = states.get(video)
  if (state.frame) return
  const ready = () => {
    state.frame = 0
    if (state.epoch === epoch && state.wanted && !video.paused && video.readyState >= 2) {
      state.stage.classList.add('is-playing')
    }
  }
  if (video.requestVideoFrameCallback) state.frame = video.requestVideoFrameCallback(ready)
  else requestAnimationFrame(ready)
}
function pause(video) {
  const state = states.get(video)
  if (state.wanted || state.pending || !video.paused || state.blocked) state.epoch++
  state.wanted = false
  state.pending = false
  video.pause()
  cover(video)
}
function reconcile() {
  const enabled = motionEnabled() && !document.hidden && !document.querySelector('.image-dialog[open]')
  videos.forEach(video => {
    const state = states.get(video)
    const wanted = enabled && state.visible && !video.closest('[hidden]') && !failed.has(video)
    if (!wanted) { pause(video); return }
    if (state.wanted && (state.pending || !video.paused || state.blocked)) return
    if (!state.wanted) { state.retries = 0; state.blocked = false }
    state.wanted = true
    const epoch = ++state.epoch
    if (!video.getAttribute('src')) {
      const source = video.dataset.videoSrc || (video.dataset.file && `${import.meta.env.BASE_URL}work/jarwiz-launch-v1/${video.dataset.file}`)
      if (source) video.src = source
    }
    video.muted = true
    video.playsInline = true
    video.preload = 'auto'
    state.pending = true
    video.play().then(() => {
      if (state.epoch !== epoch) return
      state.pending = false
      state.retries = 0
      reveal(video, epoch)
    }).catch(error => {
      if (state.epoch !== epoch) return
      state.pending = false
      cover(video)
      // A pause/load during rapid scrolling can interrupt play(). It is not a
      // permanently broken film: retry while still visible, with a bounded count.
      if (error.name === 'AbortError' && state.wanted && state.retries++ < 2) {
        setTimeout(reconcile, 80)
      } else { state.blocked = true }
    })
  })
}
function measureVisibility() {
  scrollFrame = 0
  const top = Math.max(0, header?.getBoundingClientRect().bottom || 0)
  videos.forEach(video => {
    const state = states.get(video)
    const rect = state.stage.getBoundingClientRect()
    const width = Math.max(0, Math.min(rect.right, innerWidth) - Math.max(rect.left, 0))
    const height = Math.max(0, Math.min(rect.bottom, innerHeight) - Math.max(rect.top, top))
    const viewableArea = Math.min(rect.width, innerWidth) * Math.min(rect.height, Math.max(0, innerHeight - top))
    state.visible = viewableArea > 0 && width * height >= viewableArea * minimumVisible
  })
  reconcile()
}
function scheduleVisibility() {
  if (!scrollFrame) scrollFrame = requestAnimationFrame(measureVisibility)
}
if ('IntersectionObserver' in window) {
  const visible = new IntersectionObserver(scheduleVisibility, { threshold: [0, minimumVisible, 1] })
  videos.forEach(video => visible.observe(states.get(video).stage))
}
videos.forEach(video => {
  video.addEventListener('playing', () => {
    const state = states.get(video)
    if (state.wanted) reveal(video, state.epoch)
    else pause(video)
  })
  video.addEventListener('waiting', () => { if (video.readyState < 3) cover(video) })
  video.addEventListener('emptied', () => cover(video))
  video.addEventListener('pause', () => { if (video.paused) cover(video) })
  video.addEventListener('error', () => { failed.add(video); pause(video) })
})
toggle?.addEventListener('click', () => {
  motionOverride = !motionEnabled()
  if (motionOverride) { failed.clear(); states.forEach(state => { state.blocked = false }) }
  syncMotionLabel()
  measureVisibility()
})
reduced.addEventListener('change', () => { syncMotionLabel(); measureVisibility() })
document.addEventListener('visibilitychange', measureVisibility)
window.addEventListener('scroll', scheduleVisibility, { passive: true })
window.addEventListener('resize', scheduleVisibility, { passive: true })
window.addEventListener('pagehide', () => videos.forEach(pause))
window.addEventListener('pageshow', measureVisibility)
syncMotionLabel()
measureVisibility()

const dialog = document.querySelector('.image-dialog')
const detailImage = dialog.querySelector('img')
const title = dialog.querySelector('#image-dialog-title')
let opener
let previousOverflow
for (const link of document.querySelectorAll('[data-enlarge]')) {
  link.addEventListener('click', event => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    event.preventDefault()
    opener = link
    const description = link.dataset.alt || link.querySelector('img')?.alt || 'Product detail'
    detailImage.src = link.href
    detailImage.alt = description
    title.textContent = description
    previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    dialog.showModal()
    dialog.querySelector('.dialog-scroll').scrollTo(0, 0)
    reconcile()
  })
}
dialog.querySelector('.dialog-close').addEventListener('click', () => dialog.close())
dialog.addEventListener('click', event => {
  if (event.target !== dialog) return
  const rect = dialog.getBoundingClientRect()
  if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) dialog.close()
})
dialog.addEventListener('close', () => {
  document.body.style.overflow = previousOverflow || ''
  opener?.focus({ preventScroll: true })
  reconcile()
})
const sections = [...document.querySelectorAll('main > section[id]')]
const anchors = [...document.querySelectorAll('.contents a')]
let pending = false
function updateSection() {
  const currentSection = [...sections].reverse().find(section => section.getBoundingClientRect().top < innerHeight * .35) || sections[0]
  for (const link of anchors) {
    if (link.hash === '#' + currentSection.id) link.setAttribute('aria-current', 'location')
    else link.removeAttribute('aria-current')
  }
  pending = false
}
window.addEventListener('scroll', () => {
  if (!pending) { pending = true; requestAnimationFrame(updateSection) }
}, { passive: true })
updateSection()

dialog.addEventListener('keydown', event => {
  if (event.key !== 'Tab') return
  const close = dialog.querySelector('.dialog-close')
  const scroll = dialog.querySelector('.dialog-scroll')
  if (event.shiftKey && document.activeElement === close) {
    event.preventDefault(); scroll.focus()
  } else if (!event.shiftKey && document.activeElement === scroll) {
    event.preventDefault(); close.focus()
  }
})
