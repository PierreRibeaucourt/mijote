/** Effets ponctuels : petite célébration, ingrédients qui filent vers l'onglet Liste. */

const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches

function themeColors(): string[] {
  const s = getComputedStyle(document.documentElement)
  return ['--accent', '--accent-soft', '--ink-3', '--accent'].map((v) => s.getPropertyValue(v).trim())
}

/** Une gerbe sobre de petites particules, depuis un point de l'écran. */
export function celebrate(x = innerWidth / 2, y = innerHeight * 0.45) {
  if (reduced()) return
  const canvas = document.createElement('canvas')
  const dpr = devicePixelRatio || 1
  canvas.width = innerWidth * dpr
  canvas.height = innerHeight * dpr
  Object.assign(canvas.style, {
    position: 'fixed',
    inset: '0',
    width: '100vw',
    height: '100vh',
    pointerEvents: 'none',
    zIndex: '70',
  })
  document.body.appendChild(canvas)
  const ctx = canvas.getContext('2d')!
  ctx.scale(dpr, dpr)
  const colors = themeColors()
  const parts = Array.from({ length: 34 }, (_, i) => {
    const a = (i / 34) * Math.PI * 2 + Math.random() * 0.3
    const v = 4 + Math.random() * 5
    return {
      x,
      y,
      vx: Math.cos(a) * v,
      vy: Math.sin(a) * v - 3.5,
      r: 2 + Math.random() * 2.5,
      c: colors[i % colors.length],
      rot: Math.random() * Math.PI,
      vr: (Math.random() - 0.5) * 0.3,
      round: i % 3 === 0,
    }
  })
  const start = performance.now()
  const frame = (t: number) => {
    const k = (t - start) / 1100
    ctx.clearRect(0, 0, innerWidth, innerHeight)
    for (const p of parts) {
      p.vy += 0.22
      p.vx *= 0.985
      p.x += p.vx
      p.y += p.vy
      p.rot += p.vr
      ctx.globalAlpha = Math.max(0, 1 - k * k)
      ctx.fillStyle = p.c
      ctx.save()
      ctx.translate(p.x, p.y)
      ctx.rotate(p.rot)
      if (p.round) {
        ctx.beginPath()
        ctx.arc(0, 0, p.r, 0, Math.PI * 2)
        ctx.fill()
      } else ctx.fillRect(-p.r, -p.r / 2.5, p.r * 2, p.r / 1.25)
      ctx.restore()
    }
    if (k < 1) requestAnimationFrame(frame)
    else canvas.remove()
  }
  requestAnimationFrame(frame)
}

/** Fait filer des étiquettes depuis leurs éléments vers la cible (l'onglet Liste). */
export function flyTo(sources: HTMLElement[], targetSelector: string) {
  const target = [...document.querySelectorAll<HTMLElement>(targetSelector)].find((el) => el.offsetParent !== null)
  if (!target) return
  const t = target.getBoundingClientRect()
  const tx = t.left + t.width / 2
  const ty = t.top + t.height / 2
  const list = sources.slice(0, 14)
  list.forEach((src, i) => {
    const r = src.getBoundingClientRect()
    if (reduced() || r.bottom < 0 || r.top > innerHeight) return
    const ghost = document.createElement('div')
    ghost.textContent = src.dataset.flyLabel ?? src.textContent ?? ''
    Object.assign(ghost.style, {
      position: 'fixed',
      left: `${r.left}px`,
      top: `${r.top + r.height / 2 - 14}px`,
      maxWidth: '220px',
      padding: '4px 10px',
      borderRadius: '999px',
      background: 'var(--surface)',
      color: 'var(--ink)',
      font: '500 14px var(--font-sans)',
      whiteSpace: 'nowrap',
      overflow: 'hidden',
      textOverflow: 'ellipsis',
      boxShadow: '0 4px 18px rgba(40,28,20,.16)',
      zIndex: '65',
      pointerEvents: 'none',
    })
    document.body.appendChild(ghost)
    const dx = tx - r.left - 20
    const dy = ty - (r.top + r.height / 2)
    const anim = ghost.animate(
      [
        { transform: 'translate(0,0) scale(1)', opacity: 1 },
        { transform: `translate(${dx * 0.45}px, ${dy * 0.35 - 60}px) scale(0.9)`, opacity: 1, offset: 0.45 },
        { transform: `translate(${dx}px, ${dy}px) scale(0.25)`, opacity: 0 },
      ],
      { duration: 720, delay: i * 45, easing: 'cubic-bezier(.5,0,.3,1)', fill: 'forwards' },
    )
    anim.onfinish = () => ghost.remove()
  })
  setTimeout(
    () =>
      target.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.18)' }, { transform: 'scale(1)' }], {
        duration: 360,
        easing: 'ease-out',
      }),
    620 + Math.min(list.length, 14) * 45,
  )
}
