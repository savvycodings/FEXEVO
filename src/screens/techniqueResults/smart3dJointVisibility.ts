import { Box3, Matrix4, Ray, SkinnedMesh, Triangle, Vector3 } from 'three';

type Branch = { box: Box3; faces?: number[]; children?: Branch[] };

/** Find the skinned surface that the viewer actually sees in front of a rig pivot. */
function makeJointVisibility(mesh: SkinnedMesh) {
  const geometry = mesh.geometry;
  const positions = geometry.getAttribute('position');
  const weights = geometry.getAttribute('skinWeight');
  const boneIndices = geometry.getAttribute('skinIndex');
  const index = geometry.getIndex();
  const vertexAt = (corner: number) => index ? index.getX(corner) : corner;
  const numFaces = Math.floor((index?.count ?? positions.count) / 3);
  const rest = Array.from({length: positions.count}, (_, i) => new Vector3().fromBufferAttribute(positions, i));
  const posed = rest.map(v => v.clone());
  const centers = Array.from({length: numFaces}, (_, face) => new Vector3()
    .add(rest[vertexAt(face * 3)]!).add(rest[vertexAt(face * 3 + 1)]!).add(rest[vertexAt(face * 3 + 2)]!)
    .multiplyScalar(1 / 3));

  function split(faces: number[]): Branch {
    const box = new Box3();
    if (faces.length <= 18) return {box, faces};
    for (const face of faces) box.expandByPoint(centers[face]!);
    const size = box.getSize(new Vector3());
    const axis = size.x > size.y && size.x > size.z ? 'x' : size.y > size.z ? 'y' : 'z';
    faces.sort((a, b) => centers[a]![axis] - centers[b]![axis]);
    const half = faces.length >>> 1;
    return {box, children: [split(faces.slice(0, half)), split(faces.slice(half))]};
  }
  const root = split(Array.from({length: numFaces}, (_, i) => i));
  const matrices = mesh.skeleton.bones.map(() => new Matrix4());
  const boneByName = new Map(mesh.skeleton.bones.map((bone, i) => [bone.name, i]));
  const worldInverse = new Matrix4();
  const cameraLocal = new Vector3(), jointLocal = new Vector3(), tmp = new Vector3();
  const ray = new Ray(), hit = new Vector3(), nearest = new Vector3(), bary = new Vector3();
  let poseTime = NaN;

  function refit(node: Branch) {
    node.box.makeEmpty();
    if (node.children) {
      for (const child of node.children) { refit(child); node.box.union(child.box); }
    } else {
      for (const face of node.faces!) {
        for (let k = 0; k < 3; k++) node.box.expandByPoint(posed[vertexAt(face * 3 + k)]!);
      }
    }
  }

  function update(progress: number, cameraWorld: Vector3) {
    worldInverse.copy(mesh.matrixWorld).invert();
    cameraLocal.copy(cameraWorld).applyMatrix4(worldInverse);
    if (progress === poseTime) return;
    poseTime = progress;
    mesh.skeleton.bones.forEach((bone, i) => matrices[i]!
      .multiplyMatrices(mesh.bindMatrixInverse, bone.matrixWorld)
      .multiply(mesh.skeleton.boneInverses[i]!).multiply(mesh.bindMatrix));
    for (let i = 0; i < positions.count; i++) {
      const v = posed[i]!.set(0, 0, 0);
      for (let k = 0; k < 4; k++) {
        const w = weights.getComponent(i, k);
        if (w) v.addScaledVector(tmp.copy(rest[i]!).applyMatrix4(matrices[boneIndices.getComponent(i, k)]!), w);
      }
    }
    refit(root);
  }

  function surface(boneName: string, world: Vector3, out: Vector3): boolean | null {
    const target = boneByName.get(boneName);
    const parent = target === undefined ? null : mesh.skeleton.bones[target]!.parent;
    const parentIndex = parent ? boneByName.get(parent.name) : undefined;
    jointLocal.copy(world).applyMatrix4(worldInverse);
    ray.origin.copy(cameraLocal);
    ray.direction.subVectors(jointLocal, cameraLocal).normalize();
    let best = cameraLocal.distanceToSquared(jointLocal) + 1e-8, first = -1;
    function visit(node: Branch) {
      if (!ray.intersectBox(node.box, hit)) return;
      if (!node.box.containsPoint(cameraLocal) && hit.distanceToSquared(cameraLocal) > best) return;
      if (node.children) { for (const child of node.children) visit(child); return; }
      for (const face of node.faces!) {
        const i = face * 3;
        if (!ray.intersectTriangle(posed[vertexAt(i)]!, posed[vertexAt(i+1)]!, posed[vertexAt(i+2)]!, false, hit)) continue;
        const distance = cameraLocal.distanceToSquared(hit);
        if (distance < best) { best = distance; first = face; nearest.copy(hit); }
      }
    }
    visit(root);
    if (first < 0) return null;
    out.copy(nearest).applyMatrix4(mesh.matrixWorld);
    if (target === undefined) return false;
    const start = first * 3;
    if (!Triangle.getBarycoord(nearest, posed[vertexAt(start)]!, posed[vertexAt(start+1)]!, posed[vertexAt(start+2)]!, bary)) return false;
    // A joint sits between two segments. Their combined skin weight identifies
    // its own covering surface, including the wristband and the shoe at the ankle.
    let localWeight = 0;
    for (let k = 0; k < 3; k++) {
      const v = vertexAt(start + k);
      for (let j = 0; j < 4; j++) {
        const bone = boneIndices.getComponent(v, j);
        if (bone === target || bone === parentIndex) localWeight += bary.getComponent(k) * weights.getComponent(v, j);
      }
    }
    return localWeight >= .20;
  }
  return {update, surface};
}

/** Lazily bind the selected subject's actual geometry. No overlay is emitted on unsupported models. */
export function makeNativeJointProbe(meshes: SkinnedMesh[]) {
  if (!meshes.length || meshes.some(mesh => {
    const g=mesh.geometry;
    const positions=g.getAttribute('position'), weights=g.getAttribute('skinWeight'), indices=g.getAttribute('skinIndex');
    const bones=mesh.skeleton?.bones?.length;
    if (!positions?.count || !weights || !indices || !bones || mesh.skeleton.boneInverses.length!==bones ||
      weights.count!==positions.count || indices.count!==positions.count || weights.itemSize!==4 || indices.itemSize!==4 ||
      g.morphAttributes.position?.length) return true;
    const faces=g.getIndex();
    if ((faces?.count ?? positions.count)%3 !== 0) return true;
    for (let i=0;faces && i<faces.count;i++) {
      const vertex=faces.getX(i);
      if (!Number.isInteger(vertex) || vertex<0 || vertex>=positions.count) return true;
    }
    for (let i=0;i<indices.count;i++) for(let k=0;k<4;k++) {
      if (!weights.getComponent(i,k)) continue;
      const j=indices.getComponent(i,k);
      if (!Number.isInteger(j) || j<0 || j>=bones) return true;
    }
    return false;
  })) return null;
  const sources=meshes.map(mesh=>({mesh,visibility:makeJointVisibility(mesh)}));
  const surfaceWorld=new Vector3();
  return (name:string, world:Vector3, camera:Vector3, progress:number, out:Vector3) => {
    let closest=Infinity, visible=false;
    for (const {mesh,visibility} of sources) {
      // Refresh the skinned mesh's inverse bind for its current group transform.
      mesh.updateMatrixWorld(true);
      visibility.update(progress, camera);
      const belongs=visibility.surface(name, world, surfaceWorld);
      if (belongs===null) continue;
      const distance=surfaceWorld.distanceToSquared(camera);
      if (distance<closest) {
        closest=distance;
        visible=belongs;
        out.copy(surfaceWorld);
      }
    }
    return visible;
  };
}
