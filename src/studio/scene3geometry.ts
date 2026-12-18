import * as T from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import type { Design, Part } from './model';
import { disposeScene, loadModel } from './scene3assets';

const dark = '#283c51',
  white = '#f9fcff',
  alloy = '#a2afbd';
const signs = [-1, 1];

function lettering(text: string, color: string, aspect: number, clear = false) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = Math.round(T.MathUtils.clamp(512 / aspect, 64, 768));
  const ctx = canvas.getContext('2d')!;
  if (!clear) {
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  ctx.fillStyle = clear ? color : 'white';
  ctx.font = 'bold ' + Math.min(canvas.height * 0.58, 96) + 'px "Microsoft YaHei", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 256, canvas.height / 2, 456);
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  return map;
}

function extruded(points: [number, number][]) {
  const shape = new T.Shape(points.map(([x, y]) => new T.Vector2(x - 0.5, 0.5 - y)));
  return new T.ExtrudeGeometry(shape, { depth: 1, bevelEnabled: false })
    .rotateX(-Math.PI / 2)
    .translate(0, -0.5, 0);
}

async function imageMap(url: string) {
  if (!/^data:image\/(?:png|jpeg|webp);base64,/.test(url)) throw Error('贴图格式不受支持');
  const img = await new T.TextureLoader().loadAsync(url);
  img.colorSpace = T.SRGBColorSpace;
  img.anisotropy = 4;
  return img;
}

// All children use the same local unit box: X across, Y up and Z towards the visitor.
export async function buildScene(plan: Design, exporting = false, vector = false) {
  const root = new T.Group();
  root.name = plan.name;
  const parts = plan.items.filter((p) => !p.hidden);
  const images = new Map<string, T.Texture>();
  const models = new Map<string, T.Object3D>();
  let errors = 0;
  const materials = new Map<string, T.MeshStandardMaterial>();
  const cube = new T.BoxGeometry(),
    round = new T.CylinderGeometry(0.5, 0.5, 1, vector ? 10 : 24);
  const ball = vector ? new T.OctahedronGeometry(0.5) : new T.SphereGeometry(0.5, 10, 8);
  const plane = new T.PlaneGeometry();
  function material(color: string, opacity = 1, map?: T.Texture) {
    const key = color + ':' + opacity + ':' + (map?.uuid ?? '');
    if (!materials.has(key)) {
      materials.set(
        key,
        new T.MeshStandardMaterial({
          color: map ? white : color,
          map: map ?? null,
          roughness: 0.72,
          metalness: color === alloy ? 0.22 : 0.02,
          opacity,
          transparent: opacity < 1 || !!map,
          depthWrite: opacity > 0.8,
        }),
      );
    }
    return materials.get(key)!;
  }
  try {
    for (const url of new Set([plan.floor, ...parts.map((p) => p.texture)])) {
      if (url && !vector) {
        try {
          images.set(url, await imageMap(url));
        } catch {
          if (exporting) throw Error('请先修复失效的贴图');
          errors++;
        }
      }
    }
    for (const url of new Set(parts.map((p) => p.model))) {
      if (url) {
        try {
          models.set(url, await loadModel(url));
        } catch {
          if (exporting) throw Error('请先修复失效的自定义模型');
          errors++;
        }
      }
    }
    const slab = new T.Mesh(cube, material('#c5ced7'));
    slab.name = '场地基座';
    slab.scale.set(plan.width, 0.19, plan.depth);
    slab.position.y = -0.105;
    slab.receiveShadow = true;
    slab.renderOrder = -4;
    const floor = new T.Mesh(plane, material('#eff2f5', 1, images.get(plan.floor ?? '')));
    floor.name = '场地地面';
    floor.scale.set(plan.width, plan.depth, 1);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    floor.renderOrder = -3;
    root.add(slab, floor);

    for (const p of parts) {
      const node = new T.Group();
      node.name = p.name;
      node.userData = { partId: p.id, kind: p.kind };
      node.position.set(p.x - plan.width / 2, 0.002, p.y - plan.depth / 2);
      node.rotation.y = -T.MathUtils.degToRad(p.angle);
      node.scale.set(p.w, Math.max(0.01, p.h), p.d);
      root.add(node);

      const { color, opacity } = p;
      const map = images.get(p.texture ?? '');
      const main = material(color, opacity, map);
      function mesh(
        geo: T.BufferGeometry,
        x: number,
        y: number,
        z: number,
        w: number,
        h: number,
        d: number,
        finish = main,
      ) {
        const obj = new T.Mesh(geo, finish);
        obj.scale.set(w, h, d);
        obj.position.set(x, y, z);
        obj.castShadow = finish.opacity > 0.55;
        obj.receiveShadow = true;
        if (vector && p.h <= 0.05) obj.renderOrder = -1;
        node.add(obj);
        return obj;
      }
      function box(
        x: number,
        y: number,
        z: number,
        w: number,
        h: number,
        d: number,
        paint?: string,
        geo: T.BufferGeometry = cube,
      ) {
        return mesh(geo, x, y, z, w, h, d, paint ? material(paint, opacity) : main);
      }
      function panel(y: number, z: number, w: number, h: number, text = p.name) {
        if (vector) return;
        const artwork = map ?? lettering(text, color, (p.w * w) / (p.h * h));
        mesh(plane, 0, y, z, w, h, 1, material(color, opacity, artwork)).castShadow = false;
      }
      function legs(height: number, width: number, paint = alloy) {
        for (const x of signs)
          for (const z of signs) box(x * 0.39, height / 2, z * 0.39, width, height, width, paint);
      }

      switch (p.kind) {
        case 'model': {
          const imported = models.get(p.model ?? '');
          if (!imported) {
            box(0, 0.5, 0, 1, 1, 1, '#bd6262');
            break;
          }
          const source = imported.clone(true);
          if (vector) {
            let tris = 0;
            source.traverse((obj) => {
              if (obj instanceof T.Mesh)
                tris += (obj.geometry.index ?? obj.geometry.attributes.position).count / 3;
            });
            if (tris > 6000) {
              box(0, 0.5, 0, 1, 1, 1);
              break;
            }
          }
          const bounds = new T.Box3().setFromObject(source);
          const size = bounds.getSize(new T.Vector3());
          const center = bounds.getCenter(new T.Vector3());
          const scaled = new T.Group();
          source.position.sub(new T.Vector3(center.x, bounds.min.y, center.z));
          scaled.scale.set(1 / (size.x || 1), 1 / (size.y || 1), 1 / (size.z || 1));
          scaled.add(source);
          node.add(scaled);
          source.traverse((child) => {
            if (!(child instanceof T.Mesh)) return;
            if (p.model?.startsWith('data:model/obj;')) {
              child.material = main;
              return;
            }
            const tint = (mat: T.Material) => {
              const copy = mat.clone();
              if ('color' in copy && map) {
                (copy.color as T.Color).set(white);
                if ('map' in copy) copy.map = map;
              }
              copy.opacity *= opacity;
              copy.transparent ||= copy.opacity < 1;
              return copy;
            };
            child.material = Array.isArray(child.material)
              ? child.material.map(tint)
              : tint(child.material);
          });
          break;
        }
        case 'seat':
          legs(0.43, 0.08, dark);
          box(0, 0.49, 0.025, 1, 0.14, 0.94);
          box(0, 0.77, -0.425, 0.99, 0.46, 0.135).rotation.x = -0.09;
          break;
        case 'table':
          box(0, 0.04, 0, 0.54, 0.08, 0.54, alloy, round);
          box(0, 0.49, 0, 0.12, 0.86, 0.12, dark, round);
          box(0, 0.95, 0, 1, 0.1, 1, undefined, round);
          break;
        case 'desk':
          box(0, 0.055, 0, 0.9, 0.11, 0.84, dark);
          box(0, 0.505, 0, 0.95, 0.79, 0.92);
          box(0, 0.95, 0, 1, 0.1, 1, white);
          box(0, 0.805, 0.462, 0.95, 0.038, 0.008, white);
          break;
        case 'booth':
          box(0, 0.012, 0, 1, 0.024, 1);
          box(0, 0.495, -0.48, 1, 0.96, 0.04, white);
          for (const s of signs) {
            box(0.482 * s, 0.49, -0.125, 0.036, 0.94, 0.73, white);
            box(0.48 * s, 0.49, 0.472, 0.04, 0.94, 0.04, alloy);
          }
          box(0, 0.932, 0.47, 1, 0.136, 0.06);
          panel(0.932, 0.502, 0.97, 0.123);
          box(-0.135, 0.185, 0.27, 0.54, 0.34, 0.19);
          box(-0.135, 0.367, 0.27, 0.56, 0.026, 0.215, white);
          break;
        case 'stage':
          box(0, 0.45, 0, 0.995, 0.9, 0.99, dark);
          box(0, 0.925, 0, 1, 0.15, 1);
          box(0, 0.738, 0.496, 0.984, 0.04, 0.005, white);
          break;
        case 'door':
        case 'window':
          for (const s of signs) box(0.465 * s, 0.5, 0, 0.07, 1, 1);
          box(0, 0.973, 0, 1, 0.054, 1);
          if (p.kind === 'window') {
            box(0, 0.027, 0, 1, 0.054, 1);
            box(0, 0.5, 0, 0.035, 1, 0.9);
            mesh(cube, 0, 0.5, 0, 0.855, 0.892, 0.25, material('#8dcce7', opacity * 0.46));
          } else {
            box(0, 0.018, 0, 0.89, 0.036, 1, alloy);
          }
          break;
        case 'column':
          box(0, 0.5, 0, 0.88, 1, 0.88, undefined, round);
          box(0, 0.05, 0, 1, 0.1, 1, alloy);
          box(0, 0.95, 0, 1, 0.1, 1, alloy);
          break;
        case 'stairs': {
          const steps = T.MathUtils.clamp(Math.round(p.h / 0.16), 3, 20);
          for (let n = 0; n < steps; n++) {
            const height = 1 - n / steps;
            box(0, height / 2, (n + 0.5) / steps - 0.5, 1, height, 1 / steps);
          }
          break;
        }
        case 'rail': {
          const count = T.MathUtils.clamp(Math.ceil(p.w), 2, 20);
          for (let i = 0; i <= count; i++) {
            const x = 0.96 * (i / count - 0.5);
            box(x, 0.49, 0, 0.036, 0.98, 0.4, alloy);
            box(x, 0.025, 0, 0.04, 0.05, 1, dark);
          }
          for (const y of [0.42, 0.958]) box(0, y, 0, 1, 0.084, 0.6);
          break;
        }
        case 'screen':
          box(0, 0.5, 0, 1, 1, 0.95, dark);
          panel(0.5, 0.481, 0.967, 0.948);
          break;
        case 'display':
        case 'sign':
        case 'exit':
          box(0, 0.03, 0, 0.93, 0.06, 1, dark);
          box(0, 0.38, 0, 0.082, 0.73, 0.43, alloy);
          box(0, 0.69, 0, 1, 0.62, 0.48);
          panel(0.69, 0.245, 0.96, 0.6);
          break;
        case 'speaker':
          box(0, 0.5, 0, 1, 1, 0.92);
          for (const y of [0.295, 0.716]) {
            box(0, y, 0.47, 0.8, 0.065, 0.38, dark, round).rotation.x = Math.PI / 2;
            box(0, y, 0.493, 0.35, 0.03, 0.168, '#111c28', round).rotation.x = Math.PI / 2;
          }
          break;
        case 'truss': {
          const thickness = Math.min(0.09, (p.d * 0.2) / p.w);
          for (const z of signs) {
            for (const y of [0.08, 0.92]) box(0, y, z * 0.4, 1, 0.16, 0.2);
            const count = T.MathUtils.clamp(Math.ceil(p.w / p.h), 2, 24);
            for (let i = 0; i < count; i++) {
              const width = 1 / count;
              box(
                (i + 0.5) * width - 0.5,
                0.5,
                z * 0.4,
                thickness,
                Math.hypot(width, 0.78),
                0.16,
                alloy,
              ).rotation.z = Math.atan2(width, 0.78) * (i % 2 ? 1 : -1);
            }
          }
          break;
        }
        case 'light':
          box(0, 0.1, 0, 0.94, 0.2, 0.94, dark, round);
          for (const s of signs) box(0.425 * s, 0.426, 0, 0.13, 0.604, 0.41, dark);
          box(0, 0.62, 0, 0.75, 0.82, 0.7, undefined, round).rotation.x = 1.09;
          box(0, 0.803, 0.361, 0.633, 0.04, 0.6, '#ffe6a5', round).rotation.x = 1.09;
          break;
        case 'plant':
          box(0, 0.152, 0, 0.58, 0.304, 0.58, white, round);
          box(0, 0.308, 0, 0.52, 0.02, 0.52, '#76503f', round);
          for (let i = 0; i < 8; i++) {
            const a = (i * Math.PI) / 4;
            const leaf = box(
              0.216 * Math.sin(a),
              0.575,
              0.216 * Math.cos(a),
              0.244,
              0.655,
              0.239,
              i % 2 ? '#428464' : undefined,
              ball,
            );
            leaf.rotation.order = 'YXZ';
            leaf.rotation.y = a;
            leaf.rotation.x = 0.596;
          }
          box(0, 0.65, 0, 0.254, 0.7, 0.247, undefined, ball);
          break;
        case 'fire':
          box(0, 0.414, 0, 0.87, 0.828, 0.87, undefined, round);
          box(0, 0.55, 0, 0.876, 0.196, 0.876, white, round);
          box(0, 0.875, 0, 0.32, 0.12, 0.32, dark, round);
          box(0.08, 0.962, 0, 0.82, 0.076, 0.22, dark);
          break;
        case 'polygon':
        case 'area':
          box(0, 0.5, 0, 1, 1, 1, undefined, p.vertices?.length ? extruded(p.vertices) : cube);
          break;
        case 'arrow':
          box(
            0,
            0.5,
            0,
            1,
            1,
            1,
            undefined,
            extruded([
              [0, 0.35],
              [0.6, 0.35],
              [0.6, 0],
              [1, 0.5],
              [0.6, 1],
              [0.6, 0.65],
              [0, 0.65],
            ]),
          );
          break;
        case 'measure':
        case 'text': {
          if (p.kind === 'measure') {
            box(0, 0.4, 0, 1, 0.3, 0.04);
            for (const x of signs) box(0.498 * x, 0.4, 0, 0.004, 0.3, 0.92);
          }
          if (vector) break;
          const texture = lettering(
            p.kind === 'measure' ? p.w.toFixed(2) + ' m' : p.name,
            color,
            p.w / p.d,
            true,
          );
          const text = mesh(plane, 0, 1, 0, 1, 1, 1, material(white, opacity, texture));
          text.rotation.x = -Math.PI / 2;
          text.castShadow = false;
          break;
        }
        default:
          box(0, 0.5, 0, 1, 1, 1);
      }
    }
    return { root, errors };
  } catch (error) {
    disposeScene(root);
    for (const img of images.values()) img.dispose();
    for (const model of models.values()) disposeScene(model);
    throw error;
  }
}

export function centerFor(plan: Design, p: Part) {
  return new T.Vector3(p.x - plan.width / 2, p.h, p.y - plan.depth / 2);
}

export async function exportGlb(plan: Design): Promise<Blob> {
  const { root } = await buildScene(plan, true);
  try {
    root.updateMatrixWorld();
    const binary = await new GLTFExporter().parseAsync(root, {
      binary: true,
      maxTextureSize: 2048,
    });
    if (!(binary instanceof ArrayBuffer)) throw Error('GLB 导出失败');
    return new Blob([binary], { type: 'model/gltf-binary' });
  } finally {
    disposeScene(root);
  }
}
