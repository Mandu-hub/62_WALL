import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { WORLD_HALF } from '../config';
import type { BoxCollider } from './colliders';
import {
  concreteTexture,
  groundTexture,
  pavingTexture,
  photoZoneTexture,
  rng,
  wallPaintTexture,
  windowsTexture,
} from './textures';

export interface GraffitiWall {
  id: string;
  group: THREE.Group;
  mesh: THREE.Mesh;
  width: number;
  height: number;
  paintMaterial: THREE.MeshStandardMaterial;
}

export interface Plaza {
  root: THREE.Group;
  colliders: BoxCollider[];
  cameraBlockers: THREE.Object3D[];
  walls: GraffitiWall[];
  sun: THREE.DirectionalLight;
  sky: THREE.Mesh;
}

const SKY_TOP = new THREE.Color('#7fa6cf');
const SKY_HORIZON = new THREE.Color('#e9dccb');
const SKY_GROUND = new THREE.Color('#b8b0a3');
export const FOG_COLOR = new THREE.Color('#ddd3c4');

/* 같은 재질끼리 형상을 합쳐서 그리기 호출을 줄인다 */
class Batch {
  private items = new Map<THREE.Material, THREE.BufferGeometry[]>();
  add(geo: THREE.BufferGeometry, mat: THREE.Material, pos: THREE.Vector3Like, rotY = 0, rot?: THREE.Euler) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(pos.x, pos.y, pos.z),
      new THREE.Quaternion().setFromEuler(rot ?? new THREE.Euler(0, rotY, 0)),
      new THREE.Vector3(1, 1, 1),
    );
    g.applyMatrix4(m);
    let list = this.items.get(mat);
    if (!list) this.items.set(mat, (list = []));
    list.push(g);
  }
  build(castShadow: boolean, receiveShadow = true) {
    const group = new THREE.Group();
    for (const [mat, list] of this.items) {
      const merged = mergeGeometries(list, false);
      if (!merged) continue;
      const mesh = new THREE.Mesh(merged, mat);
      mesh.castShadow = castShadow;
      mesh.receiveShadow = receiveShadow;
      mesh.matrixAutoUpdate = false;
      group.add(mesh);
      list.forEach((g) => g.dispose());
    }
    return group;
  }
}

/** 상자 UV를 실제 크기에 맞춰 늘려서 텍스처가 찌그러지지 않게 */
function boxWithWorldUV(w: number, h: number, d: number, tile: number) {
  const g = new THREE.BoxGeometry(w, h, d);
  const uv = g.attributes.uv as THREE.BufferAttribute;
  const sizes: [number, number][] = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let f = 0; f < 6; f++) {
    const [su, sv] = sizes[f];
    for (let v = 0; v < 4; v++) {
      const i = f * 4 + v;
      uv.setXY(i, (uv.getX(i) * su) / tile, (uv.getY(i) * sv) / tile);
    }
  }
  return g;
}

function withColor(geo: THREE.BufferGeometry, color: THREE.Color) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  const n = g.attributes.position.count;
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    arr[i * 3] = color.r;
    arr[i * 3 + 1] = color.g;
    arr[i * 3 + 2] = color.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return g;
}

function makeSky(sunDir: THREE.Vector3) {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      top: { value: SKY_TOP },
      horizon: { value: SKY_HORIZON },
      bottom: { value: SKY_GROUND },
      sunDir: { value: sunDir.clone().normalize() },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 top; uniform vec3 horizon; uniform vec3 bottom; uniform vec3 sunDir;
      varying vec3 vDir;
      void main() {
        float h = vDir.y;
        vec3 col = h > 0.0 ? mix(horizon, top, pow(h, 0.5)) : mix(horizon, bottom, min(1.0, -h * 6.0));
        float s = max(dot(normalize(vDir), sunDir), 0.0);
        col += vec3(1.0, 0.82, 0.6) * (pow(s, 600.0) * 1.2 + pow(s, 12.0) * 0.18);
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(300, 32, 16), mat);
  sky.frustumCulled = false;
  sky.renderOrder = -1;
  return sky;
}

export function buildPlaza(): Plaza {
  const root = new THREE.Group();
  const colliders: BoxCollider[] = [];
  const cameraBlockers: THREE.Object3D[] = [];
  const walls: GraffitiWall[] = [];
  const r = rng(62);

  // ---------- 빛 ----------
  const sunDir = new THREE.Vector3(0.55, 0.78, 0.35).normalize();
  const hemi = new THREE.HemisphereLight(0xd6e3f0, 0x8d8475, 1.15);
  root.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff0dc, 2.4);
  sun.position.copy(sunDir).multiplyScalar(40);
  sun.shadow.camera.left = -34;
  sun.shadow.camera.right = 34;
  sun.shadow.camera.top = 34;
  sun.shadow.camera.bottom = -34;
  sun.shadow.camera.near = 5;
  sun.shadow.camera.far = 90;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.03;
  root.add(sun);
  root.add(sun.target);

  const sky = makeSky(sunDir);
  root.add(sky);

  // ---------- 재질 ----------
  const concreteTex = concreteTexture();
  const mConcrete = new THREE.MeshStandardMaterial({ map: concreteTex, roughness: 0.92 });
  const mConcreteDark = new THREE.MeshStandardMaterial({ color: 0x8a857c, roughness: 0.9 });
  const mCap = new THREE.MeshStandardMaterial({ color: 0x77726a, roughness: 0.85 });
  const mWood = new THREE.MeshStandardMaterial({ color: 0x9b6a43, roughness: 0.78 });
  const mMetal = new THREE.MeshStandardMaterial({ color: 0x2a2a2a, roughness: 0.5, metalness: 0.35 });
  const mLampHead = new THREE.MeshStandardMaterial({ color: 0xfff1d6, emissive: 0xffe0b0, emissiveIntensity: 0.6 });
  const mCone = new THREE.MeshStandardMaterial({ color: 0xff5a1f, roughness: 0.55 });
  const mAccent = new THREE.MeshStandardMaterial({ color: 0xff4d1f, roughness: 0.6 });
  const mTrunk = new THREE.MeshStandardMaterial({ color: 0x5b4636, roughness: 0.9 });
  const mLeaf = new THREE.MeshStandardMaterial({ color: 0x71894f, roughness: 0.85, flatShading: true });
  const mLeaf2 = new THREE.MeshStandardMaterial({ color: 0x5f7a45, roughness: 0.85, flatShading: true });
  const mBuilding = new THREE.MeshLambertMaterial({ map: windowsTexture(), vertexColors: true });
  const mSoil = new THREE.MeshStandardMaterial({ color: 0x4a3b2e, roughness: 1 });

  // ---------- 바닥 ----------
  const gTex = groundTexture();
  gTex.repeat.set(40, 40);
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(160, 160),
    new THREE.MeshStandardMaterial({ map: gTex, roughness: 0.95 }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  root.add(ground);

  const paving = new THREE.Mesh(
    new THREE.CircleGeometry(7, 72),
    new THREE.MeshStandardMaterial({ map: pavingTexture(), roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -1 }),
  );
  paving.rotation.x = -Math.PI / 2;
  paving.position.y = 0.004;
  paving.receiveShadow = true;
  root.add(paving);

  const rim = new THREE.Mesh(
    new THREE.RingGeometry(7, 7.32, 72),
    new THREE.MeshStandardMaterial({ color: 0x5f5a53, roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -2 }),
  );
  rim.rotation.x = -Math.PI / 2;
  rim.position.y = 0.006;
  rim.receiveShadow = true;
  root.add(rim);

  const photo = new THREE.Mesh(
    new THREE.PlaneGeometry(12, 4.5),
    new THREE.MeshStandardMaterial({
      map: photoZoneTexture(),
      transparent: true,
      roughness: 0.9,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    }),
  );
  photo.rotation.x = -Math.PI / 2;
  photo.position.set(0, 0.008, -15.4);
  photo.receiveShadow = true;
  root.add(photo);

  // ---------- 낙서 벽 ----------
  const paintTex = wallPaintTexture();
  const wallDefs = [
    { id: 'w1', x: 0, z: -19.4, w: 14, h: 4.2 }, // 단체사진 배경 벽
    { id: 'w2', x: -15.5, z: -9, w: 8, h: 3.3 },
    { id: 'w3', x: 15.5, z: -9, w: 8, h: 3.3 },
    { id: 'w4', x: -17.5, z: 7, w: 8, h: 3.3 },
    { id: 'w5', x: 17.5, z: 7, w: 8, h: 3.3 },
    { id: 'w6', x: 0, z: 21.5, w: 10, h: 3.3 },
  ];
  const DEPTH = 0.4;
  for (const d of wallDefs) {
    const rot = Math.atan2(-d.x, -d.z); // 광장 중앙을 바라보게
    const group = new THREE.Group();
    group.position.set(d.x, 0, d.z);
    group.rotation.y = rot;
    const paintMaterial = new THREE.MeshStandardMaterial({ map: paintTex, roughness: 0.88 });
    const sideMat = mConcreteDark;
    const body = new THREE.Mesh(new THREE.BoxGeometry(d.w, d.h, DEPTH), [
      sideMat, sideMat, sideMat, sideMat, paintMaterial, paintMaterial,
    ]);
    body.position.y = d.h / 2 + 0.22;
    body.castShadow = true;
    body.receiveShadow = true;
    body.name = `wall:${d.id}`;
    group.add(body);
    const cap = new THREE.Mesh(new THREE.BoxGeometry(d.w + 0.16, 0.14, DEPTH + 0.16), mCap);
    cap.position.y = d.h + 0.22 + 0.07;
    cap.castShadow = true;
    group.add(cap);
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(d.w + 0.1, 0.22, DEPTH + 0.14), mCap);
    plinth.position.y = 0.11;
    plinth.receiveShadow = true;
    group.add(plinth);
    root.add(group);
    walls.push({ id: d.id, group, mesh: body, width: d.w, height: d.h, paintMaterial });
    cameraBlockers.push(body);
    colliders.push({ x: d.x, z: d.z, hw: d.w / 2 + 0.08, hd: DEPTH / 2 + 0.08, rot, top: 99 });
  }

  // ---------- 바깥 담장 ----------
  const fence = new Batch();
  const H = WORLD_HALF + 0.3;
  const BH = 2.6;
  const sides: [number, number, number, number][] = [
    [0, -H, H * 2 + 0.6, 0.6],
    [0, H, H * 2 + 0.6, 0.6],
    [-H, 0, 0.6, H * 2 + 0.6],
    [H, 0, 0.6, H * 2 + 0.6],
  ];
  for (const [x, z, w, d] of sides) {
    fence.add(boxWithWorldUV(w, BH, d, 3), mConcrete, { x, y: BH / 2, z });
    fence.add(new THREE.BoxGeometry(w + 0.1, 0.12, d + 0.1), mCap, { x, y: BH + 0.06, z });
  }
  const fenceGroup = fence.build(true);
  root.add(fenceGroup);
  fenceGroup.children.forEach((c) => cameraBlockers.push(c));

  // ---------- 소품 ----------
  const props = new Batch();

  // 벤치 4개: 광장 원 둘레를 따라
  for (let i = 0; i < 4; i++) {
    const a = Math.PI / 4 + (i * Math.PI) / 2;
    const x = Math.sin(a) * 10;
    const z = Math.cos(a) * 10;
    const rot = a;
    const c = Math.cos(rot);
    const s = Math.sin(rot);
    const off = (lx: number) => ({ x: x + c * lx, z: z - s * lx });
    for (const lx of [-0.85, 0.85]) {
      const p = off(lx);
      props.add(new THREE.BoxGeometry(0.16, 0.4, 0.5), mConcreteDark, { x: p.x, y: 0.2, z: p.z }, rot);
    }
    for (const lz of [-0.15, 0, 0.15]) {
      props.add(new THREE.BoxGeometry(2.2, 0.06, 0.13), mWood, { x: x + s * lz, y: 0.43, z: z + c * lz }, rot);
    }
    colliders.push({ x, z, hw: 1.1, hd: 0.27, rot, top: 0.46 });
  }

  // 가로등
  for (const [x, z] of [[-10, -13], [10, -13], [-11, 14], [11, 14]]) {
    props.add(new THREE.CylinderGeometry(0.06, 0.08, 4.2, 10), mMetal, { x, y: 2.1, z });
    props.add(new THREE.BoxGeometry(0.9, 0.08, 0.14), mMetal, { x: x + 0.38, y: 4.15, z });
    props.add(new THREE.BoxGeometry(0.34, 0.1, 0.22), mLampHead, { x: x + 0.72, y: 4.07, z });
    colliders.push({ x, z, hw: 0.12, hd: 0.12, rot: 0, top: 99 });
  }

  // 화단 + 나무 (네 모서리)
  const tree = (x: number, z: number, scale: number, inside: boolean) => {
    props.add(new THREE.CylinderGeometry(0.1 * scale, 0.14 * scale, 2.2 * scale, 8), mTrunk, { x, y: 1.1 * scale + (inside ? 0.6 : 0), z });
    const leaf = new THREE.IcosahedronGeometry(1.25 * scale, 1);
    props.add(leaf, r() > 0.5 ? mLeaf : mLeaf2, { x, y: 2.6 * scale + (inside ? 0.6 : 0), z }, r() * 6);
    props.add(new THREE.IcosahedronGeometry(0.85 * scale, 1), mLeaf2, { x: x + 0.5 * scale, y: 3.3 * scale + (inside ? 0.6 : 0), z: z - 0.3 * scale }, r() * 6);
  };
  for (const [x, z] of [[-23, -23], [23, -23], [-23, 23], [23, 23]]) {
    props.add(boxWithWorldUV(3, 0.6, 3, 3), mConcrete, { x, y: 0.3, z });
    props.add(new THREE.BoxGeometry(2.7, 0.04, 2.7), mSoil, { x, y: 0.6, z });
    tree(x, z, 1, true);
    colliders.push({ x, z, hw: 1.5, hd: 1.5, rot: 0, top: 0.6 });
    colliders.push({ x, z, hw: 0.2, hd: 0.2, rot: 0, top: 99 });
  }

  // 중앙 조형물: 비틀어 쌓은 콘크리트 블록
  props.add(boxWithWorldUV(1.9, 0.5, 1.9, 2), mConcrete, { x: 0, y: 0.25, z: 0 });
  props.add(boxWithWorldUV(1.15, 1.15, 1.15, 2), mConcrete, { x: 0, y: 0.5 + 0.575, z: 0 }, 0.25);
  props.add(boxWithWorldUV(0.85, 0.85, 0.85, 2), mConcrete, { x: 0.05, y: 1.65 + 0.425, z: 0 }, 0.95);
  props.add(new THREE.BoxGeometry(0.58, 0.58, 0.58), mAccent, { x: -0.04, y: 2.5 + 0.29, z: 0.02 }, 1.62);
  colliders.push({ x: 0, z: 0, hw: 0.95, hd: 0.95, rot: 0, top: 0.5 });
  colliders.push({ x: 0, z: 0, hw: 0.68, hd: 0.68, rot: 0.25, top: 99 });

  // 라바콘
  for (const [x, z] of [[-12.6, -6.2], [-12.1, -6.9], [13.2, 9.8], [3.4, 19.4]]) {
    props.add(new THREE.ConeGeometry(0.16, 0.52, 12), mCone, { x, y: 0.3, z });
    props.add(new THREE.BoxGeometry(0.36, 0.04, 0.36), mMetal, { x, y: 0.02, z });
    colliders.push({ x, z, hw: 0.17, hd: 0.17, rot: 0, top: 0.55 });
  }

  const propGroup = props.build(true);
  root.add(propGroup);

  // ---------- 담장 밖: 나무와 건물 ----------
  const outside = new Batch();
  for (let i = 0; i < 26; i++) {
    const side = i % 4;
    const t = (r() - 0.5) * 2 * (WORLD_HALF + 2);
    const o = WORLD_HALF + 3 + r() * 3;
    const [x, z] = side === 0 ? [t, -o] : side === 1 ? [t, o] : side === 2 ? [-o, t] : [o, t];
    const s = 1.1 + r() * 0.7;
    outside.add(new THREE.CylinderGeometry(0.12 * s, 0.16 * s, 2.4 * s, 6), mTrunk, { x, y: 1.2 * s, z });
    outside.add(new THREE.IcosahedronGeometry(1.5 * s, 1), r() > 0.5 ? mLeaf : mLeaf2, { x, y: 3 * s, z }, r() * 6);
  }
  const outsideGroup = outside.build(false);
  root.add(outsideGroup);

  const city = new Batch();
  const palette = ['#c9c1b4', '#b6b9b8', '#d4c8b6', '#a9aeb2', '#c4b8a6', '#bfb2a2'].map((c) => new THREE.Color(c));
  for (let i = 0; i < 22; i++) {
    const a = (i / 22) * Math.PI * 2 + r() * 0.2;
    const dist = 48 + r() * 22;
    const w = 8 + r() * 10;
    const d = 8 + r() * 8;
    const h = 9 + r() * 24;
    const geo = withColor(boxWithWorldUV(w, h, d, 3), palette[i % palette.length]);
    city.add(geo, mBuilding, { x: Math.sin(a) * dist, y: h / 2, z: Math.cos(a) * dist }, a + (r() - 0.5) * 0.3);
  }
  const cityGroup = city.build(false, false);
  root.add(cityGroup);

  return { root, colliders, cameraBlockers, walls, sun, sky };
}
