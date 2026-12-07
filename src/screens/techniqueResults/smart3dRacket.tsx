import { useLayoutEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber/native'
import * as THREE from 'three'

type Props = {
  /** Striking-hand bone; racket follows this after each IK solve. */
  handBone: THREE.Bone | null
  /** Which hand the paddle is glued to — mirrors layout for LeftHand. */
  side?: 'LEFT' | 'RIGHT'
  /** Soften Ideal silver vs player blue. */
  silver?: boolean
}

/**
 * Lightweight padel-racket proxy parented in world to the striking hand.
 * Grip sits at the hand; shaft + head extend along the hand rest (+X Right / −X Left).
 */
export function Smart3DRacket({ handBone, side = 'RIGHT', silver = false }: Props) {
  const group = useRef<THREE.Group>(null)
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
    const sx = side === 'LEFT' ? -1 : 1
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
  }, [mat, silver, side])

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
    const hand = handBone
    if (!g || !hand) {
      if (g) g.visible = false
      return
    }
    g.visible = true
    hand.updateWorldMatrix(true, false)
    hand.matrixWorld.decompose(g.position, g.quaternion, _scale)
    // Slight grip offset in hand local → world (mirrored for left hand)
    const sx = side === 'LEFT' ? -1 : 1
    _off.set(sx * 0.04, -0.02, 0).applyQuaternion(g.quaternion)
    g.position.add(_off)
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

const _scale = new THREE.Vector3()
const _off = new THREE.Vector3()
