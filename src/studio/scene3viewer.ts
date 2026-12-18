import * as T from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { SVGRenderer } from 'three/addons/renderers/SVGRenderer.js';
import type { Design, Part } from './model';
import { disposeScene } from './scene3assets';
import { buildScene, centerFor } from './scene3geometry';

function makeRenderer() {
  try {
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('webgl2', {
      antialias: true,
      alpha: true,
      preserveDrawingBuffer: true,
    });
    if (context) {
      const gl = new T.WebGLRenderer({ canvas, context, antialias: true, alpha: true });
      gl.setPixelRatio(Math.min(2, window.devicePixelRatio));
      gl.shadowMap.enabled = true;
      gl.shadowMap.type = T.PCFShadowMap;
      gl.shadowMap.autoUpdate = false;
      return gl;
    }
  } catch {
    // WebGL can be blocked by the host browser even when a context is advertised.
  }
  const svg = new SVGRenderer();
  svg.setPrecision(2);
  svg.overdraw = 0.42;
  return svg;
}

function floorGuides(plan: Design) {
  const coords: number[] = [];
  const x = plan.width / 2,
    z = plan.depth / 2;
  const step = Math.max(1, Math.ceil(Math.max(x, z) / 50));
  for (let i = step; i < plan.width; i += step) coords.push(i - x, 0, -z, i - x, 0, z);
  for (let i = step; i < plan.depth; i += step) coords.push(-x, 0, i - z, x, 0, i - z);
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(coords, 3));
  const grid = new T.LineSegments(
    geo,
    new T.LineBasicMaterial({
      color: '#5b8792',
      transparent: true,
      opacity: 0.16,
      depthWrite: false,
    }),
  );
  grid.position.y = 0.001;
  grid.renderOrder = -2;
  return grid;
}

type Label = { part: Part; element: HTMLButtonElement; pt: T.Vector3; weight: number };
type Callbacks = {
  pick: (id: string) => void;
  walk: (active: boolean) => void;
  message: (text: string) => void;
};

export function createViewer(host: HTMLDivElement, callbacks: Callbacks) {
  const renderer = makeRenderer();
  const webgl = renderer instanceof T.WebGLRenderer ? renderer : null;
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(32, 1, 0.03, 1000);
  const labelsLayer = document.createElement('div');
  labelsLayer.className = 's3-labels';
  renderer.domElement.style.display = 'block';
  host.append(renderer.domElement, labelsLayer);
  const controls = new OrbitControls(camera, host);
  controls.minPolarAngle = 0.03;
  controls.maxPolarAngle = Math.PI * 0.496;
  controls.rotateSpeed = 0.65;
  controls.zoomSpeed = 1.25;
  controls.screenSpacePanning = false;
  const light = new T.DirectionalLight('#fffaed', webgl ? 1.87 : 0.66);
  light.castShadow = true;
  light.shadow.mapSize.set(2048, 2048);
  light.shadow.radius = 2.5;
  light.shadow.bias = -0.00016;
  const fill = new T.DirectionalLight('#e0f2ff', webgl ? 0.53 : 0.18);
  fill.position.set(1, 0.6, -0.35);
  scene.add(
    light,
    fill,
    webgl ? new T.HemisphereLight('#f6feff', '#bed3ed', 1.66) : new T.AmbientLight('#aebacc'),
  );
  if (webgl) {
    const shadow = new T.Mesh(
      new T.PlaneGeometry(10000, 10000),
      new T.ShadowMaterial({ opacity: 0.15 }),
    );
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = -0.204;
    shadow.receiveShadow = true;
    scene.add(shadow);
  }
  const edge = new T.LineSegments(
    new T.EdgesGeometry(new T.BoxGeometry()),
    new T.LineBasicMaterial({ color: '#00846f', depthTest: false, transparent: true }),
  );
  edge.renderOrder = 100;
  edge.visible = false;
  scene.add(edge);

  let design: Design | undefined, root: T.Group | undefined;
  let version = 0,
    selected = '',
    labels: Label[] = [],
    showNames = true,
    walk = false;
  let width = 1,
    height = 1,
    atHome = true,
    frame = 0,
    previous = 0;
  const keys = new Set<string>();
  const aim = new T.Vector3();
  const bounds = new T.Box3();

  function renderLabels() {
    const occupied: { x: number; y: number; w: number }[] = [];
    const pt = new T.Vector3();
    for (const { part, element, pt: anchor, weight } of labels) {
      const active = selected === part.id;
      const mandatory = !webgl && (part.kind === 'text' || part.kind === 'measure');
      if (!active && !mandatory && (!showNames || weight < 0 || occupied.length >= 32)) {
        element.hidden = true;
        continue;
      }
      pt.copy(anchor).project(camera);
      const x = ((pt.x + 1) * width) / 2,
        y = ((1 - pt.y) * height) / 2 - 7;
      const w = Math.min(82, (element.textContent?.length ?? 0) * 6.25 + 10);
      element.hidden =
        pt.z > 1 ||
        pt.z < -1 ||
        x < 0 ||
        x > width ||
        y < 22 ||
        y > height ||
        (!active &&
          occupied.some((a) => Math.abs(x - a.x) < a.w + w + 5 && Math.abs(y - a.y) < 28));
      if (element.hidden) continue;
      occupied.push({ x, y, w });
      element.style.transform =
        'translate(' + Math.round(x) + 'px,' + Math.round(y) + 'px) translate(-50%,-100%)';
    }
  }
  function step(forward: number, side: number) {
    if (!design) return;
    const yaw = camera.rotation.y;
    const x = camera.position.x + Math.cos(yaw) * side - Math.sin(yaw) * forward;
    const z = camera.position.z - Math.sin(yaw) * side - Math.cos(yaw) * forward;
    camera.position.x = T.MathUtils.clamp(x, -design.width / 2, design.width / 2);
    camera.position.z = T.MathUtils.clamp(z, -design.depth / 2, design.depth / 2);
    draw();
  }
  function draw() {
    if (frame) return;
    frame = requestAnimationFrame((time) => {
      frame = 0;
      if (walk && keys.size) {
        const delta = previous ? Math.min(0.08, (time - previous) / 1000) : 0.016;
        previous = time;
        const held = (a: string, b: string) => Number(keys.has(a) || keys.has(b));
        const d = delta * 2.6;
        step(
          (held('w', 'arrowup') - held('s', 'arrowdown')) * d,
          (held('d', 'arrowright') - held('a', 'arrowleft')) * d,
        );
      } else previous = 0;
      renderer.render(scene, camera);
      if (!webgl) renderer.domElement.style.backgroundColor = 'transparent';
      renderLabels();
    });
  }

  // Fit the actual bounding corners in camera space, including perspective foreshortening.
  function fit() {
    if (!design) return;
    const target = bounds.getCenter(new T.Vector3());
    target.y *= 0.6;
    const dir = new T.Vector3(0.64, 1.02, 1.12).normalize();
    const right = new T.Vector3().crossVectors(camera.up, dir).normalize();
    const up = new T.Vector3().crossVectors(dir, right);
    const tan = Math.tan(T.MathUtils.degToRad(camera.fov / 2));
    let distance = 0;
    for (const x of [bounds.min.x, bounds.max.x])
      for (const y of [bounds.min.y, bounds.max.y])
        for (const z of [bounds.min.z, bounds.max.z]) {
          const v = new T.Vector3(x, y, z).sub(target);
          distance = Math.max(
            distance,
            v.dot(dir) +
              Math.max(
                Math.abs(right.dot(v)) / (camera.aspect * 0.91),
                Math.abs(up.dot(v)) / Math.max(0.52, 1 - 118 / height),
              ) /
                tan,
          );
        }
    controls.target.copy(target);
    controls.maxDistance = distance * 5;
    controls.minDistance = Math.max(0.35, distance * 0.012);
    camera.far = distance * 10 + 10;
    camera.position.copy(target).addScaledVector(dir, distance);
    camera.updateProjectionMatrix();
    controls.update();
    atHome = true;
    draw();
  }
  function resize() {
    width = Math.max(1, host.clientWidth);
    height = Math.max(1, host.clientHeight);
    renderer.setSize(width, height);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    if (!walk && atHome) fit();
    draw();
  }
  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(host);
  resize();
  controls.addEventListener('change', draw);
  controls.addEventListener('start', () => {
    atHome = false;
  });

  function select(id: string) {
    selected = id;
    const part = design?.items.find((item) => item.id === id && !item.hidden);
    edge.visible = !!part;
    if (part && design) {
      edge.position.copy(centerFor(design, part));
      edge.position.y = part.h / 2 + 0.006;
      edge.scale.set(part.w + 0.04, part.h + 0.04, part.d + 0.04);
      edge.rotation.y = -T.MathUtils.degToRad(part.angle);
    }
    for (const label of labels) label.element.classList.toggle('current', label.part.id === id);
    labels.sort(
      (a, b) => Number(b.part.id === id) - Number(a.part.id === id) || b.weight - a.weight,
    );
    draw();
  }
  async function setPlan(plan: Design) {
    const current = ++version;
    try {
      const next = await buildScene(plan, false, !webgl);
      if (version !== current) {
        disposeScene(next.root);
        return;
      }
      const changed = design?.width !== plan.width || design?.depth !== plan.depth;
      design = plan;
      if (root) {
        scene.remove(root);
        disposeScene(root);
      }
      root = next.root;
      if (!plan.floor || !webgl) root.add(floorGuides(plan));
      scene.add(root);
      bounds.setFromObject(root);
      const radius = bounds.getSize(new T.Vector3()).length() * 0.6;
      light.position.set(-0.84, 1.75, 0.69).multiplyScalar(radius);
      Object.assign(light.shadow.camera, {
        left: -radius,
        right: radius,
        bottom: -radius,
        top: radius,
        near: 0.05,
        far: 4 * radius,
      });
      light.shadow.camera.updateProjectionMatrix();
      light.shadow.normalBias = radius * 0.001;
      if (webgl) webgl.shadowMap.needsUpdate = true;

      labelsLayer.replaceChildren();
      labels = [];
      for (const part of plan.items) {
        if (part.hidden) continue;
        const element = document.createElement('button');
        element.type = 'button';
        element.hidden = true;
        element.textContent =
          part.kind === 'measure'
            ? part.w.toFixed(2) + ' m'
            : (part.point ? part.point.id + ' · ' : '') + part.name;
        element.title = element.textContent;
        element.style.setProperty('--tag', part.color);
        element.onpointerdown = (e) => e.stopPropagation();
        element.onclick = () => callbacks.pick(part.id);
        labelsLayer.append(element);
        const weight = part.point
          ? 1000
          : /^(plant|seat|column|light|speaker|rail|arrow|wall|measure|text)$/.test(part.kind)
            ? -1
            : part.w * part.d;
        labels.push({ part, element, pt: centerFor(plan, part), weight });
      }
      select(selected);
      if (changed && walk) toggleWalk(false);
      if (!walk && (changed || atHome)) fit();
      callbacks.message(next.errors ? next.errors + ' 个模型或贴图未载入' : '');
    } catch {
      if (version === current) callbacks.message('场景加载失败，请检查模型或贴图');
    }
  }
  function toggleWalk(active: boolean) {
    if (active === walk || !design) return;
    walk = active;
    keys.clear();
    controls.enabled = !walk;
    if (walk) {
      controls.saveState();
      camera.fov = 68;
      camera.position.set(0, 1.62, design.depth * 0.465);
      camera.rotation.set(-0.12, 0, 0, 'YXZ');
      host.focus({ preventScroll: true });
    } else {
      camera.fov = 32;
      controls.reset();
    }
    camera.updateProjectionMatrix();
    callbacks.walk(walk);
    draw();
  }
  function zoom(factor: number) {
    if (walk) return;
    aim.subVectors(camera.position, controls.target).multiplyScalar(factor);
    camera.position.copy(controls.target).add(aim);
    atHome = false;
    controls.update();
  }

  const raycaster = new T.Raycaster();
  let drag: { id: number; x: number; y: number; yaw: number; pitch: number } | undefined;
  const events = new AbortController();
  const opts = { signal: events.signal };
  host.addEventListener(
    'pointerdown',
    (e) => {
      host.focus({ preventScroll: true });
      if (!e.isPrimary || e.button !== 0) {
        drag = undefined;
        return;
      }
      drag = {
        id: e.pointerId,
        x: e.clientX,
        y: e.clientY,
        yaw: camera.rotation.y,
        pitch: camera.rotation.x,
      };
      if (walk) host.setPointerCapture(e.pointerId);
    },
    opts,
  );
  host.addEventListener(
    'pointermove',
    (e) => {
      if (!walk || drag?.id !== e.pointerId) return;
      camera.rotation.y = drag.yaw - (e.clientX - drag.x) * 0.006;
      camera.rotation.x = T.MathUtils.clamp(drag.pitch - (e.clientY - drag.y) * 0.006, -1.45, 1.45);
      draw();
    },
    opts,
  );
  host.addEventListener(
    'pointercancel',
    () => {
      drag = undefined;
    },
    opts,
  );
  host.addEventListener(
    'pointerup',
    (e) => {
      if (!drag || drag.id !== e.pointerId) return;
      const { x, y } = drag;
      drag = undefined;
      if (!root || Math.hypot(e.clientX - x, e.clientY - y) > 4) return;
      const rect = host.getBoundingClientRect();
      raycaster.setFromCamera(
        new T.Vector2(
          (2 * (e.clientX - rect.left)) / width - 1,
          1 - (2 * (e.clientY - rect.top)) / height,
        ),
        camera,
      );
      const hit = raycaster.intersectObject(root, true).find((i) => i.object instanceof T.Mesh);
      let node: T.Object3D | null = hit?.object ?? null;
      while (node && node.parent !== root) node = node.parent;
      callbacks.pick(node?.userData.partId ?? '');
    },
    opts,
  );
  host.addEventListener(
    'wheel',
    (e) => {
      if (walk) {
        e.preventDefault();
        step(-Math.sign(e.deltaY) * 0.45, 0);
      }
    },
    { ...opts, passive: false },
  );
  host.addEventListener(
    'keydown',
    (e) => {
      if (!walk || e.ctrlKey || e.altKey || e.metaKey) return;
      const key = e.key.toLowerCase();
      if (key === 'escape') toggleWalk(false);
      else if (/^(w|a|s|d|arrowup|arrowdown|arrowleft|arrowright)$/.test(key)) keys.add(key);
      else return;
      e.stopPropagation();
      e.preventDefault();
      draw();
    },
    opts,
  );
  host.addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()), opts);
  host.addEventListener('blur', () => keys.clear(), opts);

  return {
    setPlan,
    select,
    zoom,
    toggleWalk,
    vector: !webgl,
    reset() {
      toggleWalk(false);
      fit();
    },
    step(forward: number, side: number) {
      step(forward, side);
      host.focus({ preventScroll: true });
    },
    names(enabled: boolean) {
      showNames = enabled;
      draw();
    },
    shadows(enabled: boolean) {
      if (!webgl) return;
      light.castShadow = enabled;
      webgl.shadowMap.needsUpdate = true;
      draw();
    },
    dispose() {
      ++version;
      events.abort();
      resizeObserver.disconnect();
      controls.dispose();
      cancelAnimationFrame(frame);
      disposeScene(scene);
      light.shadow.dispose();
      webgl?.dispose();
      renderer.domElement.remove();
      labelsLayer.remove();
    },
  };
}
