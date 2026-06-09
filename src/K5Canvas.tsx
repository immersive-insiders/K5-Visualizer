import { useEffect, useRef } from 'react'
import * as THREE from 'three'

type Props = { depth: number }

// K5 vertex layouts.
// P3: tetrahedron + center vertex — the crossing-free 3D embedding.
const P3: [number, number, number][] = [
  [1, 1, 1],
  [1, -1, -1],
  [-1, 1, -1],
  [-1, -1, 1],
  [0, 0, 0],
]
// P2: flat regular pentagon (z = 0) — the classic 2D drawing where edges must cross.
const P2: [number, number, number][] = Array.from({ length: 5 }, (_, i) => {
  const a = -Math.PI / 2 + (i * 2 * Math.PI) / 5
  return [Math.cos(a) * 1.4, Math.sin(a) * 1.4, 0]
})
// all 10 edges of the complete graph on 5 vertices
const EDGES: [number, number][] = []
for (let i = 0; i < 5; i++) for (let j = i + 1; j < 5; j++) EDGES.push([i, j])

const NODE_R = 0.14
const EDGE_R = 0.03

// Number sprite (1..5) that always faces the camera, sitting just above a node.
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

export default function K5Canvas({ depth }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  // latest slider value, readable from inside the animation loop without restarting it
  const depthRef = useRef(depth)
  depthRef.current = depth

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return

    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true })
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    renderer.setClearAlpha(0) // transparent — the card background shows through

    const scene = new THREE.Scene()
    const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 100)
    camera.position.set(0, 0, 4.6)
    camera.lookAt(0, 0, 0)

    // Lighting gives the spheres/edges real shading so depth reads clearly.
    scene.add(new THREE.AmbientLight(0xffffff, 0.8))
    const key = new THREE.DirectionalLight(0xffffff, 0.7)
    key.position.set(2, 3, 4)
    scene.add(key)
    const fill = new THREE.DirectionalLight(0xffffff, 0.3)
    fill.position.set(-3, -2, -2)
    scene.add(fill)

    // Materials, colours pulled from the same CSS variables the rest of the app uses.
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

    // Everything that spins lives under one group.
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

    // Rebuild node positions + edge cylinders for a given morph amount t (0 = 3D, 1 = flat).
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
        mesh.position.copy(va).add(vb).multiplyScalar(0.5) // midpoint
        // CylinderGeometry runs along +Y; rotate that axis onto the edge direction.
        // setFromUnitVectors is the robust quaternion orientation (no Euler angles).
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

    // Drag to spin, auto-rotate when idle — same feel as the original canvas.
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
      const damp = 1 - t // settle face-on (flat pentagon toward the viewer) at the 2D end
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
