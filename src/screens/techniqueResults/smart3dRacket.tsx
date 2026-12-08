import { useLayoutEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber/native'
import * as THREE from 'three'

type Props = {
  /** Striking-hand bone; racket is parented under this bone. */
  handBone: THREE.Bone | null
  /** Which hand the paddle is glued to — Mixamo outward axis. */
  side?: 'LEFT' | 'RIGHT'
  /** Soften Ideal silver vs player blue. */
  silver?: boolean
}

/**
 * Padel-racket proxy as a **child of the striking hand bone**.
 *
 * Important: do NOT copy `hand.matrixWorld` into a sibling under the figure
 * group. That group is yawed by FACE_CAM (π); writing world transforms into
 * local space applies the yaw twice (π·π = I) and mirrors the paddle onto the
 * opposite hand — which looked like a permanent left-hand racket on right-hand
 * shots (Ideal + Your Shot).
 */
export function Smart3DRacket({ handBone, side = 'RIGHT', silver = false }: Props) {
  const group = useRef<THREE.Group>(null)
  /** Mixamo: Left chain +X, Right chain −X — extend outward, not across the chest. */
  const sx = side === 'LEFT' ? 1 : -1
  const mat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: silver ? '#C8D0DC' : '#1B4DFF',
        metalness: silver ? 0.45 : 0.25,
        roughness: silver ? 0.45 : 0.55,
        transparent: silver,
        opacity: silver ? 0.85 : 1,
      }),
    [silver]
  )

  const parts = useMemo(() => {
    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.022, 0.14, 10), mat)
    grip.rotation.z = Math.PI / 2
    grip.position.set(sx * 0.07, 0, 0)

    const throat = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.016, 0.1, 8), mat)
    throat.rotation.z = Math.PI / 2
    throat.position.set(sx * 0.18, 0, 0)

    const head = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.014, 8, 20), mat)
    head.rotation.y = Math.PI / 2
    head.position.set(sx * 0.32, 0, 0)

    const face = new THREE.Mesh(
      new THREE.CircleGeometry(0.095, 20),
      new THREE.MeshStandardMaterial({
        color: silver ? '#E8EEF5' : '#5B8CFF',
        metalness: 0.1,
        roughness: 0.8,
        transparent: true,
        opacity: 0.35,
        side: THREE.DoubleSide,
      })
    )
    face.rotation.y = Math.PI / 2
    face.position.set(sx * 0.32, 0, 0)

    return { grip, throat, head, face }
  }, [mat, silver, sx])

  // Attach under the hand bone so FACE_CAM / figure yaw cannot mirror L/R.
  useLayoutEffect(() => {
    const g = group.current
    if (!g) return
    if (!handBone) {
      g.removeFromParent()
      g.visible = false
      return
    }
    if (g.parent !== handBone) {
      handBone.add(g)
    }
    g.position.set(sx * 0.04, -0.02, 0)
    g.quaternion.identity()
    g.scale.set(1, 1, 1)
    g.visible = true
    return () => {
      g.removeFromParent()
    }
  }, [handBone, sx])

  useLayoutEffect(() => {
    return () => {
      mat.dispose()
      for (const m of Object.values(parts)) {
        m.geometry.dispose()
        const material = m.material
        if (!Array.isArray(material) && material !== mat) material.dispose()
      }
    }
  }, [mat, parts])

  useFrame(() => {
    const g = group.current
    if (!g) return
    if (!handBone) {
      g.visible = false
      return
    }
    // Keep glued if something reparented the bone hierarchy during clone/IK.
    if (g.parent !== handBone) handBone.add(g)
    g.visible = true
    g.position.set(sx * 0.04, -0.02, 0)
    g.quaternion.identity()
  })

  return (
    <group ref={group} visible={false}>
      <primitive object={parts.grip} />
      <primitive object={parts.throat} />
      <primitive object={parts.head} />
      <primitive object={parts.face} />
    </group>
  )
}
