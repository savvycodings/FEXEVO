import { useMemo, useRef, type MutableRefObject } from 'react'
import { useFrame } from '@react-three/fiber/native'
import * as THREE from 'three'
import { MEDIAPIPE_POSE_CONNECTIONS } from '../../lib/techniquePose'
import type { AlignedPose } from './smart3dPoseAlign'
import { ALIGN_JOINT_NAMES } from './smart3dPoseAlign'

const LEG = /HIP|KNEE|ANKLE|HEEL|FOOT/

type Props = {
  /** Updated each frame by the parent Figure (hip-aligned, figure-local). */
  poseRef: MutableRefObject<AlignedPose | null>
}

/**
 * MediaPipe joint dots + bone lines, parented under the figure group (shares yaw).
 * Stick lives in +Z-facing space beside the Ry(π) meshFlip so landmarks sit on the character.
 */
export function Smart3DDebugStick({ poseRef }: Props) {
  const group = useRef<THREE.Group>(null)
  const jointsRef = useRef<Map<string, THREE.Mesh>>(new Map())
  const bonesRef = useRef<THREE.LineSegments | null>(null)

  const { jointMeshes, boneLines } = useMemo(() => {
    const map = new Map<string, THREE.Mesh>()
    const meshes: THREE.Mesh[] = []
    for (const name of ALIGN_JOINT_NAMES) {
      const geo = new THREE.SphereGeometry(0.018, 10, 10)
      const mat = new THREE.MeshBasicMaterial({
        color: LEG.test(name) ? '#FF4D8D' : '#3DDC97',
        depthTest: true,
        depthWrite: false,
        transparent: true,
        opacity: 0.92,
      })
      const m = new THREE.Mesh(geo, mat)
      m.visible = false
      map.set(name, m)
      meshes.push(m)
    }
    jointsRef.current = map

    const pos = new Float32Array(MEDIAPIPE_POSE_CONNECTIONS.length * 6)
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    const colors = new Float32Array(MEDIAPIPE_POSE_CONNECTIONS.length * 6)
    for (let i = 0; i < MEDIAPIPE_POSE_CONNECTIONS.length; i++) {
      const [a] = MEDIAPIPE_POSE_CONNECTIONS[i]!
      const leg = LEG.test(a)
      const r = leg ? 1 : 0.24
      const g = leg ? 0.3 : 0.86
      const b = leg ? 0.55 : 0.59
      colors[i * 6] = r
      colors[i * 6 + 1] = g
      colors[i * 6 + 2] = b
      colors[i * 6 + 3] = r
      colors[i * 6 + 4] = g
      colors[i * 6 + 5] = b
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3))
    const lineMat = new THREE.LineBasicMaterial({ vertexColors: true })
    const lines = new THREE.LineSegments(geo, lineMat)
    bonesRef.current = lines
    return { jointMeshes: meshes, boneLines: lines }
  }, [])

  useFrame(() => {
    const g = group.current
    const pose = poseRef.current
    if (!g) return
    if (!pose) {
      g.visible = false
      return
    }
    g.visible = true
    for (const name of ALIGN_JOINT_NAMES) {
      const mesh = jointsRef.current.get(name)
      const p = pose.joints.get(name)
      if (!mesh) continue
      if (!p) {
        mesh.visible = false
        continue
      }
      mesh.visible = true
      mesh.position.copy(p)
    }
    const attr = bonesRef.current?.geometry.getAttribute('position') as THREE.BufferAttribute | undefined
    if (attr) {
      for (let i = 0; i < MEDIAPIPE_POSE_CONNECTIONS.length; i++) {
        const [a, b] = MEDIAPIPE_POSE_CONNECTIONS[i]!
        const pa = jointsRef.current.get(a)
        const pb = jointsRef.current.get(b)
        const o = i * 6
        if (!pa?.visible || !pb?.visible) {
          attr.array[o] = attr.array[o + 3] = 0
          attr.array[o + 1] = attr.array[o + 4] = 0
          attr.array[o + 2] = attr.array[o + 5] = 0
          continue
        }
        attr.array[o] = pa.position.x
        attr.array[o + 1] = pa.position.y
        attr.array[o + 2] = pa.position.z
        attr.array[o + 3] = pb.position.x
        attr.array[o + 4] = pb.position.y
        attr.array[o + 5] = pb.position.z
      }
      attr.needsUpdate = true
    }
  })

  return (
    <group ref={group} renderOrder={8}>
      {jointMeshes.map((m, i) => (
        <primitive key={ALIGN_JOINT_NAMES[i]} object={m} />
      ))}
      <primitive object={boneLines} />
    </group>
  )
}
