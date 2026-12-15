// Long-lens camera and rack pitch adapted from LBEILC/RhineLabUI (MIT,
// /licenses/RhineLabUI-MIT.txt). Draw only the three visible faces of each
// cassette. Orthographic projection lets all instances share the same optics.
const lanePitch = 5.2
const rowPitch = .62
const width = 4.8
const depth = .32
const height = 3.6

function plate(w: number, h: number, paint: (ctx: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  paint(canvas.getContext('2d')!)
  return canvas
}

function coat(ctx: CanvasRenderingContext2D, gradient: CanvasGradient, colors: string[]) {
  colors.forEach((color, i) => gradient.addColorStop(i / (colors.length - 1), color))
  ctx.fillStyle = gradient
  ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height)
}

function fastener(c: CanvasRenderingContext2D, x: number, y: number) {
  c.save()
  c.translate(x, y)
  const metal = c.createLinearGradient(-7, -10, 6, 10)
  ;['#544937','#d3bfa5','#fff','#84766a','#fffcf4','#a19283'].forEach((color,i) => metal.addColorStop(i/5, color))
  c.fillStyle = metal
  c.shadowColor = '#54433166'
  c.shadowBlur = 4
  c.shadowOffsetY = 2
  c.beginPath()
  c.arc(0,0,12,0,Math.PI*2)
  c.fill()
  c.fillStyle = '#5b5047'
  c.rotate(.4)
  c.fillRect(-6,-1.5,12,3)
  c.fillRect(-1.5,-6,3,12)
  c.restore()
}

function cover(code?: string) {
  return plate(960, 720, c => {
    coat(c, c.createLinearGradient(0,0,880,450), code
      ? ['#fffaf2','#f6eee3','#f6eee7','#ede3d8','#fff9ee']
      : ['#dbccbc','#b9a591','#b09a82','#c4b49e','#aa937b'])
    const shade = c.createLinearGradient(0,0,0,code ? 435 : 128)
    shade.addColorStop(0, code ? '#fffdfa91' : '#fffdfa40')
    shade.addColorStop(.2, '#fffdf900')
    shade.addColorStop(1, '#73543769')
    c.fillStyle = shade
    c.fillRect(0,0,960,720)
    c.lineWidth = 2
    c.strokeStyle = '#fffdf8c7'
    c.strokeRect(2,2,956,712)
    c.strokeStyle = '#947b624f'
    c.strokeRect(9,9,942,701)
    c.strokeStyle = '#ffffff96'
    c.strokeRect(12,12,936,695)
    c.fillStyle = code ? '#e7a255' : '#f3e4d4'
    c.fillRect(48,0,51,42)
    c.fillStyle = '#ffffff82'
    c.fillRect(49,0,49,5)
    fastener(c,928,31)
    if (!code) return
    // Printed registration marks, recessed rails and double reel under acrylic.
    c.strokeStyle = '#cbbbaba6'
    c.lineWidth = 3
    c.beginPath()
    c.moveTo(116,38)
    c.lineTo(534,38)
    c.lineTo(563,60)
    c.lineTo(670,60)
    c.lineTo(695,38)
    c.lineTo(885,38)
    c.stroke()
    for (const [x,y,r] of [[385,395,204],[683,244,126]]) {
      for (const [inset, color, weight] of [[0,'#bcae9b4a',3],[5,'#ffffff73',5],[16,'#c3b3a43f',11],[29,'#fff8',4],[40,'#a898852b',12],[52,'#b97c4638',12],[64,'#fff9',7]] as const) {
        c.beginPath()
        c.arc(x,y,r-inset,0,Math.PI*2)
        c.lineWidth = weight
        c.strokeStyle = color
        c.stroke()
      }
    }
    c.fillStyle = '#f4efe6'
    c.fillRect(104,65,224,101)
    c.strokeStyle = '#a59c8a'
    c.lineWidth = 1
    c.strokeRect(104,65,224,101)
    c.fillStyle = '#4c453f'
    c.fillRect(113,113,205,1)
    c.fillRect(263,76,55,13)
    c.font = 'bold 15px Arial'
    c.fillText('RHINE LAB, LLC.',114,89)
    c.font = '11px Arial'
    c.fillText('INTERNAL DATABASE',114,105)
    c.font = 'bold 31px Arial'
    c.fillText('NO.' + code.slice(-3),113,146)
    c.font = 'bold 20px Arial'
    c.fillText(code,260,144)
    c.rotate(Math.PI/2)
    c.font = '900 34px Arial'
    c.fillStyle = '#a4917c66'
    c.fillText('RHINE LAB',130,-32)
  })
}

const spine = plate(92,720,c => {
  coat(c,c.createLinearGradient(0,0,92,0),['#fffdf4','#ebe1d4','#e0d5c7','#e4d8ca','#e0d3c5','#cec0b0','#fff6e8'])
  c.fillStyle = '#fff8'
  c.fillRect(14,0,2,720)
  c.fillRect(62,0,2,720)
  const grad = c.createLinearGradient(0,0,0,669)
  grad.addColorStop(0,'#fffdf9a3')
  grad.addColorStop(.05,'#ffead100')
  grad.addColorStop(1,'#886a504f')
  c.fillStyle = grad
  c.fillRect(0,0,92,720)
})
const ridge = plate(960,92,c => {
  coat(c,c.createLinearGradient(0,0,0,92),['#fffaf6','#fff9ed','#faf1e6','#f3eadd','#eee1d0','#fcf4e8','#fffdf6'])
  c.fillStyle = '#c7aa843f'
  c.fillRect(0,32,960,2)
  c.fillRect(0,73,960,2)
  c.fillStyle = '#fffc'
  c.fillRect(0,35,960,4)
  c.fillRect(0,75,960,3)
  c.fillStyle = '#efddc8'
  c.fillRect(48,42,51,50)
})
const plain = cover()

export function archiveScene(canvas: HTMLCanvasElement, initial: string) {
  const ctx = canvas.getContext('2d', { alpha: false })!
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  let active = cover(initial)
  let lane = 0, row = 0, lift = 1, zoom = 0, goal = 0
  let mx = 0, my = 0, tx = 0, ty = 0
  let raf = 0, last = 0, visible = true
  let w = 0, h = 0, ratio = 1
  let hits: {x: number, y: number, i: number, j: number}[] = []
  let xx = 0, xy = 0, zx = 0, zy = 0, scale = 0

  function draw() {
    // Resizing clears the buffer. Resize and paint together so the previous
    // frame stays visible while the browser is laying out a new viewport.
    const pixelsX = Math.round(w * ratio), pixelsY = Math.round(h * ratio)
    if (canvas.width !== pixelsX) canvas.width = pixelsX
    if (canvas.height !== pixelsY) canvas.height = pixelsY
    const portrait = w / h <= 1.06 || w <= 740
    // Unit vectors of the horizontal rack axes in the film camera.
    const angle = Math.atan2(62.26,43.28) + mx * .023
    const pitch = .367 + my * .014
    xx = Math.cos(angle)
    zx = Math.sin(angle)
    xy = -zx * pitch
    zy = xx * pitch
    const up = Math.sqrt(1 - pitch * pitch)
    scale = (portrait ? Math.min(w / 6.6, h / 11) : Math.min(w / 12.6, h / 7.25)) * (1 + zoom * .24)
    const originX = (w * (portrait ? .225 : .266) + mx * 10) / scale
    const originY = (h * (portrait ? .407 : .54) + my * 7) / scale
    const unit = scale * ratio
    ctx.resetTransform()
    ctx.fillStyle = '#d5c6b6'
    ctx.fillRect(0,0,canvas.width,canvas.height)
    hits = []
    // Rack lanes never intersect. Paint distant lanes first, then each
    // successive row towards the lens. The lifted file stays in its slot.
    const reach = Math.ceil((w + h) / scale)
    const lanes = Math.ceil(reach / lanePitch) + 1
    const rows = Math.ceil(reach / rowPitch) + 1
    for (let i = lanes; i >= -lanes; i--) {
      for (let j = -rows; j <= rows; j++) {
        const x = (i + lane) * lanePitch
        const z = (j + row) * rowPitch
        const selected = i === 0 && j === 0
        const rise = selected ? lift * (1.64 + .48 * zoom) : 0
        const u = originX + x * xx + z * zx
        const v = originY + x * xy + z * zy - rise * up
        if (u > w/scale || u + width*xx < 0 || v + height*up < 0 || v + width*xy > h/scale + .3) continue
        const a = u * unit, b = v * unit
        hits.push({x: u, y: v, i, j})
        // The projected faces meet along the upper front left edge.
        ctx.setTransform(zx*unit,zy*unit,0,up*unit,a,b)
        ctx.drawImage(spine,-depth,0,depth+.011,height)
        ctx.setTransform(xx*unit,xy*unit,zx*unit,zy*unit,a,b)
        ctx.drawImage(ridge,0,-depth,width,depth+.01)
        ctx.setTransform(xx*unit,xy*unit,0,up*unit,a,b)
        ctx.drawImage(selected ? active : plain,0,0,width,height)
        if (selected && lift < 1) {
          ctx.globalAlpha = Math.sin(lift * Math.PI)
          const light = ctx.createLinearGradient(0,0,width,0)
          light.addColorStop(0,'#fff6dc00')
          light.addColorStop(.48,'#fff6dca0')
          light.addColorStop(1,'#fff6dc00')
          ctx.fillStyle = light
          ctx.fillRect(0, 0, width, height)
          ctx.globalAlpha = 1
        }
      }
    }
    ctx.resetTransform()
  }

  function tick(t: number) {
    raf = 0
    const dt = Math.min(50,t - last || 16)
    last = t
    const rest = reduced.matches
    const ease = (value: number, speed: number) => rest || Math.abs(value) < .002 ? 0 : value * Math.exp(-dt / speed)
    lane = ease(lane,115)
    row = ease(row,105)
    zoom = goal + ease(zoom-goal,100)
    lift = Math.min(1, rest ? 1 : lift + dt/390)
    mx = tx + ease(mx-tx,120)
    my = ty + ease(my-ty,120)
    if (w && h) draw()
    if (lane || row || lift !== 1 || mx !== tx || my !== ty || zoom !== goal) request()
  }
  function request() {
    if (!raf && visible) raf = requestAnimationFrame(tick)
  }
  new ResizeObserver(() => {
    w = canvas.clientWidth
    h = canvas.clientHeight
    ratio = Math.min(devicePixelRatio, 2, 2400 / Math.max(w,h))
    request()
  }).observe(canvas)
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting
    if (visible) request()
  }).observe(canvas)
  return {
    pick(x: number, y: number) {
      const rect = canvas.getBoundingClientRect()
      return hits.slice().reverse().find(hit => {
        const a = (x-rect.left)/scale - hit.x, b = (y-rect.top)/scale - hit.y
        const z = (b - a * xy/xx) / (zy - zx * xy/xx)
        const across = (a - z * zx) / xx
        if (z >= -depth && z <= 0 && across >= 0 && across <= width) return true
        if (a < 0) return a >= -depth*zx && b >= a*zy/zx && b < a*zy/zx + height*.9
        return a <= width*xx && b >= a*xy/xx && b < a*xy/xx + height*.9
      })
    },
    move(x: number, y: number) {
      if (reduced.matches) return
      tx = x
      ty = y
      request()
    },
    select(code: string, dx: number, dz: number) {
      lane = Math.max(-1,Math.min(1,lane + dx))
      row = Math.max(-5,Math.min(5,row + dz))
      lift = 0
      active = cover(code)
      request()
    },
    focus(value: boolean) {
      goal = Number(value)
      request()
    }
  }
}
