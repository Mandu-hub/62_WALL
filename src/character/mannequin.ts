import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/*
 * 흰색 마네킹 캐릭터.
 * 모델 파일 없이 코드로 만든다. 모든 부위를 하나의 SkinnedMesh로 합쳐서
 * 캐릭터 한 명당 그리기 호출이 1번(그림자 포함 2번)으로 끝나게 했다.
 * UV는 4x4 아틀라스로 나눠 두었다. 3차(캐릭터 꾸미기)에서 이 아틀라스에 그림을 그린다.
 */

type BoneName =
  | 'root' | 'hips' | 'spine' | 'chest' | 'neck' | 'head'
  | 'shoulderL' | 'elbowL' | 'shoulderR' | 'elbowR'
  | 'thighL' | 'kneeL' | 'ankleL' | 'thighR' | 'kneeR' | 'ankleR';

const HIP_Y = 0.79;

// [이름, 부모, 휴식 자세 위치]
const BONES: [BoneName, BoneName | null, [number, number, number]][] = [
  ['root', null, [0, 0, 0]],
  ['hips', 'root', [0, HIP_Y, 0]],
  ['spine', 'hips', [0, 0.06, 0]],
  ['chest', 'spine', [0, 0.2, 0]],
  ['neck', 'chest', [0, 0.25, 0]],
  ['head', 'neck', [0, 0.06, 0]],
  ['shoulderL', 'chest', [0.205, 0.15, 0]],
  ['elbowL', 'shoulderL', [0, -0.285, 0]],
  ['shoulderR', 'chest', [-0.205, 0.15, 0]],
  ['elbowR', 'shoulderR', [0, -0.285, 0]],
  ['thighL', 'hips', [0.092, -0.04, 0]],
  ['kneeL', 'thighL', [0, -0.37, 0]],
  ['ankleL', 'kneeL', [0, -0.355, 0]],
  ['thighR', 'hips', [-0.092, -0.04, 0]],
  ['kneeR', 'thighR', [0, -0.37, 0]],
  ['ankleR', 'kneeR', [0, -0.355, 0]],
];

interface Part {
  bone: BoneName;
  geo: () => THREE.BufferGeometry;
  pos: [number, number, number];
  scale?: [number, number, number];
}

const PARTS: Part[] = [
  { bone: 'head', geo: () => new THREE.SphereGeometry(0.215, 30, 22), pos: [0, 0.18, 0.005], scale: [1, 1.06, 0.98] },
  { bone: 'chest', geo: () => new THREE.CapsuleGeometry(0.16, 0.16, 8, 22), pos: [0, 0.03, 0], scale: [1.02, 1, 0.74] },
  { bone: 'hips', geo: () => new THREE.SphereGeometry(0.15, 22, 14), pos: [0, 0, 0], scale: [1.04, 0.74, 0.78] },
  { bone: 'neck', geo: () => new THREE.CylinderGeometry(0.048, 0.06, 0.13, 12), pos: [0, 0.02, 0] },
  { bone: 'shoulderL', geo: () => new THREE.CapsuleGeometry(0.056, 0.2, 6, 12), pos: [0, -0.14, 0] },
  { bone: 'shoulderR', geo: () => new THREE.CapsuleGeometry(0.056, 0.2, 6, 12), pos: [0, -0.14, 0] },
  { bone: 'elbowL', geo: () => new THREE.CapsuleGeometry(0.05, 0.18, 6, 12), pos: [0, -0.12, 0] },
  { bone: 'elbowR', geo: () => new THREE.CapsuleGeometry(0.05, 0.18, 6, 12), pos: [0, -0.12, 0] },
  { bone: 'elbowL', geo: () => new THREE.SphereGeometry(0.062, 14, 10), pos: [0, -0.27, 0.005], scale: [0.9, 1.1, 0.85] },
  { bone: 'elbowR', geo: () => new THREE.SphereGeometry(0.062, 14, 10), pos: [0, -0.27, 0.005], scale: [0.9, 1.1, 0.85] },
  { bone: 'thighL', geo: () => new THREE.CapsuleGeometry(0.08, 0.28, 6, 14), pos: [0, -0.18, 0] },
  { bone: 'thighR', geo: () => new THREE.CapsuleGeometry(0.08, 0.28, 6, 14), pos: [0, -0.18, 0] },
  { bone: 'kneeL', geo: () => new THREE.CapsuleGeometry(0.066, 0.28, 6, 14), pos: [0, -0.17, 0] },
  { bone: 'kneeR', geo: () => new THREE.CapsuleGeometry(0.066, 0.28, 6, 14), pos: [0, -0.17, 0] },
  { bone: 'ankleL', geo: () => new THREE.SphereGeometry(0.075, 16, 10), pos: [0, 0.012, 0.045], scale: [0.95, 0.55, 1.55] },
  { bone: 'ankleR', geo: () => new THREE.SphereGeometry(0.075, 16, 10), pos: [0, 0.012, 0.045], scale: [0.95, 0.55, 1.55] },
];

export const ATLAS_GRID = 4; // 16칸, 부위마다 1칸

let sharedGeometry: THREE.BufferGeometry | null = null;
let sharedMaterial: THREE.MeshStandardMaterial | null = null;

function buildBones(): Record<BoneName, THREE.Bone> {
  const map = {} as Record<BoneName, THREE.Bone>;
  for (const [name, parent, p] of BONES) {
    const b = new THREE.Bone();
    b.name = name;
    b.position.set(p[0], p[1], p[2]);
    map[name] = b;
    if (parent) map[parent].add(b);
  }
  return map;
}

function boneIndex(name: BoneName) {
  return BONES.findIndex((b) => b[0] === name);
}

function getGeometry(): THREE.BufferGeometry {
  if (sharedGeometry) return sharedGeometry;
  const bones = buildBones();
  bones.root.updateMatrixWorld(true);

  const pieces: THREE.BufferGeometry[] = [];
  PARTS.forEach((part, i) => {
    let g = part.geo();
    if (g.index) g = g.toNonIndexed();
    const local = new THREE.Matrix4().compose(
      new THREE.Vector3(...part.pos),
      new THREE.Quaternion(),
      new THREE.Vector3(...(part.scale ?? [1, 1, 1])),
    );
    g.applyMatrix4(local);
    g.applyMatrix4(bones[part.bone].matrixWorld);

    // UV를 아틀라스의 한 칸으로 옮긴다 (칸 가장자리 2% 여백)
    const uv = g.attributes.uv as THREE.BufferAttribute;
    const cx = i % ATLAS_GRID;
    const cy = Math.floor(i / ATLAS_GRID);
    const pad = 0.02;
    const cell = 1 / ATLAS_GRID;
    for (let v = 0; v < uv.count; v++) {
      uv.setXY(v, (cx + pad + uv.getX(v) * (1 - 2 * pad)) * cell, (cy + pad + uv.getY(v) * (1 - 2 * pad)) * cell);
    }

    const n = g.attributes.position.count;
    const idx = new Uint16Array(n * 4);
    const w = new Float32Array(n * 4);
    const bi = boneIndex(part.bone);
    for (let v = 0; v < n; v++) {
      idx[v * 4] = bi;
      w[v * 4] = 1;
    }
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(idx, 4));
    g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(w, 4));
    pieces.push(g);
  });

  const merged = mergeGeometries(pieces, false);
  if (!merged) throw new Error('캐릭터 형상 합치기 실패');
  merged.computeBoundingSphere();
  merged.boundingSphere!.radius += 0.4; // 팔다리를 크게 움직여도 잘리지 않게
  sharedGeometry = merged;
  return merged;
}

export function getBodyMaterial(): THREE.MeshStandardMaterial {
  if (!sharedMaterial) {
    sharedMaterial = new THREE.MeshStandardMaterial({ color: 0xf3f1ec, roughness: 0.58, metalness: 0 });
  }
  return sharedMaterial;
}

export interface MotionState {
  speed: number;     // 수평 속도 m/s
  grounded: boolean;
  vy: number;
}

const damp = (cur: number, target: number, rate: number, dt: number) =>
  cur + (target - cur) * (1 - Math.exp(-rate * dt));

export class Mannequin {
  readonly root = new THREE.Group();
  readonly mesh: THREE.SkinnedMesh;
  private b: Record<BoneName, THREE.Bone>;
  private phase = 0;
  private walkW = 0;
  private runW = 0;
  private airW = 0;
  private t = Math.random() * 100;

  constructor() {
    this.b = buildBones();
    this.mesh = new THREE.SkinnedMesh(getGeometry(), getBodyMaterial());
    this.mesh.add(this.b.root);
    this.mesh.updateMatrixWorld(true);
    this.mesh.bind(new THREE.Skeleton(BONES.map(([n]) => this.b[n])));
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
    this.root.add(this.mesh);
  }

  update(dt: number, s: MotionState) {
    this.t += dt;
    const b = this.b;

    this.walkW = damp(this.walkW, Math.min(1, s.speed / 2.6), 10, dt);
    this.runW = damp(this.runW, Math.min(1, Math.max(0, (s.speed - 3.6) / 1.8)), 8, dt);
    this.airW = damp(this.airW, s.grounded ? 0 : 1, s.grounded ? 18 : 9, dt);

    this.phase += dt * (s.speed * 2.35 + (s.speed > 0.1 ? 1.2 : 0));
    const sn = Math.sin(this.phase);
    const cs = Math.cos(this.phase);
    const walk = this.walkW;
    const run = this.runW;
    const idle = 1 - walk;
    const breath = Math.sin(this.t * 1.7);

    // 지상 자세
    const legAmp = 0.5 * walk + 0.32 * run;
    const armAmp = 0.38 * walk + 0.45 * run;
    const g = {
      hipsY: HIP_Y + Math.cos(this.phase * 2) * 0.022 * walk - 0.025 * run,
      hipsTwist: sn * 0.09 * walk,
      lean: 0.05 * walk + 0.2 * run + breath * 0.012 * idle,
      chestTwist: -sn * 0.13 * walk,
      head: -0.05 * walk - 0.12 * run + Math.sin(this.t * 0.6) * 0.03 * idle,
      thighL: -sn * legAmp,
      thighR: sn * legAmp,
      kneeL: Math.max(0, cs) * (0.95 * walk + 0.6 * run) + 0.04,
      kneeR: Math.max(0, -cs) * (0.95 * walk + 0.6 * run) + 0.04,
      shoulderLx: sn * armAmp + Math.sin(this.t * 1.1) * 0.025 * idle,
      shoulderRx: -sn * armAmp - Math.sin(this.t * 1.1 + 0.4) * 0.025 * idle,
      shoulderZ: 0.09 + 0.06 * run,
      elbow: -(0.12 + 0.35 * walk + 0.7 * run),
    };

    // 공중 자세 (올라갈 때 다리를 접고, 떨어질 때 펴짐)
    const fall = Math.min(1, Math.max(0, -s.vy / 6));
    const a = {
      hipsY: HIP_Y,
      thighL: -0.75 + fall * 0.35,
      thighR: -0.15 + fall * 0.1,
      kneeL: 1.1 - fall * 0.5,
      kneeR: 0.55 - fall * 0.3,
      shoulderLx: -0.3,
      shoulderRx: 0.25,
      shoulderZ: 0.55 + fall * 0.35,
      elbow: -0.35,
      lean: 0.08,
    };

    const m = this.airW;
    const mix = (x: number, y: number) => x + (y - x) * m;

    b.hips.position.y = mix(g.hipsY, a.hipsY);
    b.hips.rotation.y = g.hipsTwist * (1 - m);
    b.spine.rotation.x = mix(g.lean, a.lean);
    b.chest.rotation.y = g.chestTwist * (1 - m);
    b.head.rotation.x = g.head;
    b.thighL.rotation.x = mix(g.thighL, a.thighL);
    b.thighR.rotation.x = mix(g.thighR, a.thighR);
    b.kneeL.rotation.x = mix(g.kneeL, a.kneeL);
    b.kneeR.rotation.x = mix(g.kneeR, a.kneeR);
    b.ankleL.rotation.x = -b.thighL.rotation.x * 0.25 - b.kneeL.rotation.x * 0.3;
    b.ankleR.rotation.x = -b.thighR.rotation.x * 0.25 - b.kneeR.rotation.x * 0.3;
    b.shoulderL.rotation.x = mix(g.shoulderLx, a.shoulderLx);
    b.shoulderR.rotation.x = mix(g.shoulderRx, a.shoulderRx);
    b.shoulderL.rotation.z = mix(g.shoulderZ, a.shoulderZ);
    b.shoulderR.rotation.z = -mix(g.shoulderZ, a.shoulderZ);
    b.elbowL.rotation.x = mix(g.elbow, a.elbow);
    b.elbowR.rotation.x = mix(g.elbow, a.elbow);
  }

  dispose() {
    this.root.removeFromParent();
    // 형상과 재질은 공유하므로 지우지 않는다
  }
}
