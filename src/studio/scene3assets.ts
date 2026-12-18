import { Box3, LoadingManager, Mesh, Vector3, type Object3D } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';

const modelLimit = 8 * 1024 * 1024;
const invalid = '模型数据损坏或不支持，请使用标准 GLB 2.0 或 OBJ';
const tooLarge = '模型过于复杂，请先精简网格或压缩贴图';
const standalone = '请嵌入所有模型资源，移除外部贴图或材质引用';

function validateGlb(bytes: ArrayBuffer) {
  const view = new DataView(bytes);
  if (
    bytes.byteLength < 24 ||
    view.getUint32(0, true) !== 0x46546c67 ||
    view.getUint32(4, true) !== 2 ||
    view.getUint32(8, true) !== bytes.byteLength ||
    view.getUint32(16, true) !== 0x4e4f534a
  )
    throw Error(invalid);
  const length = view.getUint32(12, true);
  if (length > bytes.byteLength - 20) throw Error(invalid);
  const json = JSON.parse(
    new TextDecoder().decode(new Uint8Array(bytes, 20, length)),
    (key, value) => {
      if (key === 'uri') throw Error(standalone);
      if (key === '__proto__' || key === 'constructor' || key === 'prototype') throw Error(invalid);
      return value;
    },
  );
  if (
    json.asset?.version !== '2.0' ||
    json.buffers?.length !== 1 ||
    json.buffers[0].byteLength > bytes.byteLength ||
    !json.meshes?.length
  )
    throw Error(invalid);
  if (
    json.nodes?.length > 6000 ||
    json.images?.length > 64 ||
    json.accessors?.length > 30000 ||
    json.extensionsUsed?.includes('EXT_mesh_gpu_instancing')
  )
    throw Error(tooLarge);
  let entries = 0;
  for (const acc of json.accessors ?? []) {
    entries += acc.count;
    if (!Number.isSafeInteger(acc.count) || acc.count < 1 || entries > 5e6) throw Error(tooLarge);
  }
  let slices = 0;
  for (const buffer of json.bufferViews ?? []) {
    slices += buffer.byteLength;
    if (
      !Number.isSafeInteger(buffer.byteLength) ||
      buffer.byteLength < 1 ||
      slices > modelLimit * 4
    )
      throw Error(tooLarge);
  }
  // Eliminate cyclic and exponentially branching graphs before handing data to the loader.
  const seen = new Set<number>();
  function checkNode(index: number, depth: number) {
    if (seen.has(index) || depth > 80 || !Number.isInteger(index) || !json.nodes?.[index])
      throw Error(invalid);
    seen.add(index);
    for (const child of json.nodes[index].children ?? []) checkNode(child, depth + 1);
  }
  for (const scene of json.scenes ?? []) {
    for (const root of scene.nodes ?? []) checkNode(root, 0);
  }
}

export function disposeScene(group: Object3D) {
  const closed = new Set<unknown>();
  group.traverse((object) => {
    if (!('geometry' in object && 'material' in object)) return;
    const mesh = object as Mesh;
    if (!closed.has(mesh.geometry)) {
      mesh.geometry.dispose();
      closed.add(mesh.geometry);
    }
    for (const mat of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
      if (closed.has(mat)) continue;
      for (const map of Object.values(mat)) {
        if (map?.isTexture && !closed.has(map)) {
          map.dispose();
          map.image?.close?.();
          closed.add(map);
        }
      }
      mat.dispose();
      closed.add(mat);
    }
  });
}

export async function loadModel(data: string) {
  const match = /^data:model\/(gltf-binary|obj);base64,/.exec(data);
  if (!match || data.length > modelLimit * 1.34) throw Error(invalid);
  const raw = atob(data.slice(match[0].length));
  const bytes = Uint8Array.from(raw, (c) => c.charCodeAt(0));
  let result: Object3D;
  if (match[1] === 'obj') {
    const text = new TextDecoder().decode(bytes);
    if (/^\s*(?:mtllib|maplib|call|shadow_obj|trace_obj|usemap)\s/im.test(text))
      throw Error(standalone);
    if (!/^\s*f\s/m.test(text)) throw Error('OBJ 文件中没有可展示的面');
    if (
      (text.match(/^\s*(?:v|f)\s/gm)?.length ?? 0) > 360000 ||
      (text.match(/^\s*(?:g|o|usemtl)\s/gm)?.length ?? 0) > 6000
    )
      throw Error(tooLarge);
    result = new OBJLoader().parse(text);
  } else {
    validateGlb(bytes.buffer);
    const manager = new LoadingManager();
    manager.setURLModifier((url) => {
      if (!url.startsWith('blob:')) throw Error(standalone);
      return url;
    });
    const model = await new GLTFLoader(manager).parseAsync(bytes.buffer, '');
    result = model.scene;
  }
  try {
    let triangles = 0;
    const excluded: Object3D[] = [];
    result.traverse((obj) => {
      if ('isLight' in obj || 'isCamera' in obj) excluded.push(obj);
      if (!(obj instanceof Mesh)) return;
      const { geometry } = obj;
      triangles += (geometry.index ?? geometry.attributes.position).count / 3;
      if (triangles > 2000000) throw Error(tooLarge);
      if (!geometry.attributes.normal) geometry.computeVertexNormals();
      obj.castShadow = obj.receiveShadow = true;
    });
    for (const child of excluded) child.removeFromParent();
    const extent = new Box3().setFromObject(result).getSize(new Vector3()).length();
    if (!triangles || !(extent > 0) || !Number.isFinite(extent)) throw Error(invalid);
    return result;
  } catch (error) {
    disposeScene(result);
    throw error;
  }
}

export async function readModel(file: File): Promise<string> {
  if (file.size > modelLimit) throw Error('单个模型文件不能超过 8 MB');
  if (!/\.(obj|glb)$/i.test(file.name)) throw Error('支持 GLB、OBJ 格式');
  const mime = /\.glb$/i.test(file.name) ? 'model/gltf-binary' : 'model/obj';
  const data = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(Error('读取文件失败'));
    reader.onload = () => resolve(String(reader.result));
    reader.readAsDataURL(file.slice(0, file.size, mime));
  });
  try {
    disposeScene(await loadModel(data));
  } catch (error) {
    if (
      error instanceof Error &&
      [standalone, tooLarge, 'OBJ 文件中没有可展示的面'].includes(error.message)
    )
      throw error;
    throw Error(invalid, { cause: error });
  }
  return data;
}
