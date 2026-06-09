import { useEffect, useMemo, useRef, CSSProperties } from 'react'
import * as THREE from 'three'
import { Reality, World, Sphere, Material } from '@webspatial/react-sdk'

// Decided once at module load. The PICO Web App runtime puts "WebSpatial" in the UA;
// a normal browser does not, so it falls through to the Three.js renderer below.
const IS_XR = typeof navigator !== 'undefined' && /WebSpatial/.test(navigator.userAgent)

type Props = { depth: number }
type Vec3 = { x: number; y: number; z: number }

// ── Shared graph geometry ─────────────────────────────────────────────────────

// P3: tetrahedron + center vertex — the crossing-free 3D embedding.
const P3: [number, number, number][] = [
  [1, 1, 1],
  [1, -1, -1],
  [-1, 1, -1],
  [-1, -1, 1],
  [0, 0, 0],
]
// P2: flat regular pentagon (z = 0).
const P2: [number, number, number][] = Array.from({ length: 5 }, (_, i) => {
  const a = -Math.PI / 2 + (i * 2 * Math.PI) / 5
  return [Math.cos(a) * 1.4, Math.sin(a) * 1.4, 0]
})
const EDGES: [number, number][] = []
for (let i = 0; i < 5; i++) for (let j = i + 1; j < 5; j++) EDGES.push([i, j])

function rot(p: number[], ax: number, ay: number): number[] {
  const [x, y, z] = p
  const cy = Math.cos(ay)
  const sy = Math.sin(ay)
  const x1 = x * cy + z * sy
  const z1 = -x * sy + z * cy
  const cx = Math.cos(ax)
  const sx = Math.sin(ax)
  return [x1, y * cx - z1 * sx, y * sx + z1 * cx]
}

// ── App (XR) renderer: position-only volumetric graph ─────────────────────────
// Nodes and edges are ALL spheres. Edges are short strings of small spheres from
// dot A to dot B. Only `position` is used — never rotation/scale — because position
// is the one transform confirmed to render correctly on-device. This sidesteps the
// box/cylinder orientation bugs entirely.

const UNIT_M = 0.085 // meters per normalized unit (raise = bigger/more pop; too big overlaps the slider)
const Z_PUSH = 0.06 // shift whole graph toward the viewer, out of the panel (raise = more out)
const NODE_R_XR = 0.022 // node spheres
const EDGE_DOT_R = 0.011 // edge beads
const EDGE_DOTS = 7 // beads per edge (interior points); overlap → reads as a line

function buildXRScene(t: number, ax: number, ay: number): { nodes: Vec3[]; dots: Vec3[] } {
  const nodes: Vec3[] = []
  for (let i = 0; i < 5; i++) {
    const p = [
      (1 - t) * P3[i][0] + t * P2[i][0],
      (1 - t) * P3[i][1] + t * P2[i][1],
      (1 - t) * P3[i][2] + t * P2[i][2],
    ]
    const r = rot(p, ax, ay)
    nodes.push({ x: r[0] * UNIT_M, y: r[1] * UNIT_M, z: r[2] * UNIT_M + Z_PUSH })
  }

  const dots: Vec3[] = []
  EDGES.forEach(([a, b]) => {
    const A = nodes[a]
    const B = nodes[b]
    for (let k = 1; k <= EDGE_DOTS; k++) {
      const f = k / (EDGE_DOTS + 1)
      dots.push({
        x: A.x + (B.x - A.x) * f,
        y: A.y + (B.y - A.y) * f,
        z: A.z + (B.z - A.z) * f,
      })
    }
  })

  return { nodes, dots }
}

function K5Reality3D({ depth }: Props) {
  const t = 1 - depth / 100
  const damp = 1 - t // settle face-on (flat pentagon toward viewer) at the 2D end
  // Fixed viewing tilt; the user physically walks around for other angles.
  const scene = useMemo(() => buildXRScene(t, -0.45 * damp, 0.7 * damp), [t, damp])

  const logged = useRef(false)
  useEffect(() => {
    if (logged.current) return
    logged.current = true
    console.log('[K5] XR =', IS_XR, '| UA =', navigator.userAgent)
    console.log('[K5] nodes =', JSON.stringify(scene.nodes))
    console.log('[K5] edge-bead count =', scene.dots.length)
  }, [scene])

  return (
    <Reality
      className="k5-canvas"
      style={
        {
          width: '100%',
          height: '340px',
          display: 'block',
          '--xr-depth': '900px',
        } as CSSProperties
      }
    >
      <Material type="unlit" id="node-mat" color="#1d9e75" />
      <Material type="unlit" id="edge-mat" color="#5f5e5a" />
      <World>
        {scene.nodes.map((n, i) => (
          <Sphere key={`n${i}`} radius={NODE_R_XR} materials={['node-mat']} position={n} />
        ))}
        {scene.dots.map((d, i) => (
          <Sphere key={`d${i}`} radius={EDGE_DOT_R} materials={['edge-mat']} position={d} />
        ))}
      </World>
    </Reality>
  )
}

// ── Browser renderer: Three.js flat 3D (reliable fallback) ────────────────────

const NODE_R = 0.14
const EDGE_R = 0.03

function makeLabelSprite(n: number, color: string): THREE.Sprite {
  const c = document.createElement('canvas')
  c.width = c.height = 64
  const cx = c.getContext('2d')!
  cx.clearRect(0, 0, 64, 64)
  cx.fillStyle = color
  cx.font = 'bold 42px sans-serif'
  cx.textAlign = 'center'
  cx.textBaseline = 'middle'
  cx.fillText(String(n), 32, 34)
  const tex = new THREE.CanvasTexture(c)
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false })
  const s = new THREE.Sprite(mat)
  s.scale.set(0.42, 0.42, 1)
  return s
}

function K5ThreeGraph({ depth }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const depthRef = useRef(depth)
  depthRef.current = depth

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return

    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true })
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    renderer.setClearAlpha(0)

    const scene = new THREE.Scene()
    const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 100)
    camera.position.set(0, 0, 4.6)
    camera.lookAt(0, 0, 0)

    scene.add(new THREE.AmbientLight(0xffffff, 0.8))
    const key = new THREE.DirectionalLight(0xffffff, 0.7)
    key.position.set(2, 3, 4)
    scene.add(key)
    const fill = new THREE.DirectionalLight(0xffffff, 0.3)
    fill.position.set(-3, -2, -2)
    scene.add(fill)

    const nodeMat = new THREE.MeshPhongMaterial({ color: 0x1d9e75, shininess: 60 })
    const edgeMat = new THREE.MeshPhongMaterial({ color: 0x5f5e5a, shininess: 20 })
    let labelColor = '#ffffff'
    const readColors = () => {
      const s = getComputedStyle(document.documentElement)
      const g = (n: string, f: string) => s.getPropertyValue(n).trim() || f
      nodeMat.color.set(g('--node', '#1d9e75'))
      edgeMat.color.set(g('--edge', '#5f5e5a'))
      labelColor = g('--node-text', '#ffffff')
    }
    readColors()
    const mq = window.matchMedia('(prefers-color-scheme: dark)')
    mq.addEventListener('change', readColors)

    const graph = new THREE.Group()
    scene.add(graph)

    const nodeGeo = new THREE.SphereGeometry(NODE_R, 28, 18)
    const nodes: THREE.Mesh[] = P3.map((_, i) => {
      const m = new THREE.Mesh(nodeGeo, nodeMat)
      const lbl = makeLabelSprite(i + 1, labelColor)
      lbl.position.set(0, NODE_R + 0.16, 0)
      m.add(lbl)
      graph.add(m)
      return m
    })

    const edgeGroup = new THREE.Group()
    graph.add(edgeGroup)
    const Y = new THREE.Vector3(0, 1, 0)
    const va = new THREE.Vector3()
    const vb = new THREE.Vector3()
    const dir = new THREE.Vector3()
    const nodePos = (i: number, t: number, out: THREE.Vector3) =>
      out.set(
        (1 - t) * P3[i][0] + t * P2[i][0],
        (1 - t) * P3[i][1] + t * P2[i][1],
        (1 - t) * P3[i][2] + t * P2[i][2],
      )
    const rebuild = (t: number) => {
      nodes.forEach((m, i) => nodePos(i, t, m.position))
      for (const c of edgeGroup.children) (c as THREE.Mesh).geometry.dispose()
      edgeGroup.clear()
      EDGES.forEach(([a, b]) => {
        nodePos(a, t, va)
        nodePos(b, t, vb)
        dir.subVectors(vb, va)
        const len = dir.length()
        if (len < 1e-5) return
        const geo = new THREE.CylinderGeometry(EDGE_R, EDGE_R, len, 12)
        const mesh = new THREE.Mesh(geo, edgeMat)
        mesh.position.copy(va).add(vb).multiplyScalar(0.5)
        mesh.quaternion.setFromUnitVectors(Y, dir.normalize())
        edgeGroup.add(mesh)
      })
    }
    let lastT = -1

    const resize = () => {
      const w = canvas.clientWidth || 1
      const h = canvas.clientHeight || 1
      renderer.setSize(w, h, false)
      camera.aspect = w / h
      camera.updateProjectionMatrix()
    }
    const ro = new ResizeObserver(resize)
    ro.observe(canvas)
    resize()

    let autoY = 0
    let dragX = 0
    let dragY = 0
    let dragging = false
    let lx = 0
    let ly = 0
    const onDown = (e: PointerEvent) => {
      dragging = true
      canvas.style.cursor = 'grabbing'
      lx = e.clientX
      ly = e.clientY
      canvas.setPointerCapture(e.pointerId)
    }
    const onMove = (e: PointerEvent) => {
      if (!dragging) return
      dragY += (e.clientX - lx) * 0.01
      dragX += (e.clientY - ly) * 0.01
      lx = e.clientX
      ly = e.clientY
    }
    const onUp = () => {
      dragging = false
      canvas.style.cursor = 'grab'
    }
    canvas.addEventListener('pointerdown', onDown)
    canvas.addEventListener('pointermove', onMove)
    canvas.addEventListener('pointerup', onUp)

    let raf = 0
    const animate = () => {
      const t = 1 - depthRef.current / 100
      if (Math.abs(t - lastT) > 0.002) {
        lastT = t
        rebuild(t)
      }
      if (!dragging) autoY += 0.006
      const damp = 1 - t
      graph.rotation.set((-0.35 + dragX) * damp, (autoY + dragY) * damp, 0)
      renderer.render(scene, camera)
      raf = requestAnimationFrame(animate)
    }
    raf = requestAnimationFrame(animate)

    return () => {
      cancelAnimationFrame(raf)
      ro.disconnect()
      mq.removeEventListener('change', readColors)
      canvas.removeEventListener('pointerdown', onDown)
      canvas.removeEventListener('pointermove', onMove)
      canvas.removeEventListener('pointerup', onUp)
      for (const c of edgeGroup.children) (c as THREE.Mesh).geometry.dispose()
      nodes.forEach((m) => {
        const lbl = m.children[0] as THREE.Sprite | undefined
        if (lbl) {
          lbl.material.map?.dispose()
          lbl.material.dispose()
        }
      })
      nodeGeo.dispose()
      nodeMat.dispose()
      edgeMat.dispose()
      renderer.dispose()
    }
  }, [])

  return <canvas ref={canvasRef} className="k5-canvas" />
}

// ── Public export ─────────────────────────────────────────────────────────────

export default function K5Canvas(props: Props) {
  return IS_XR ? <K5Reality3D {...props} /> : <K5ThreeGraph {...props} />
}
