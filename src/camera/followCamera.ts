import * as THREE from 'three';

const PIVOT_HEIGHT = 1.45;
const SHOULDER = 0.35; // 캐릭터가 화면 가운데를 살짝 비켜서게

/** 3인칭 카메라. 벽에 막히면 앞으로 당겨서 벽을 통과하지 않게 한다. */
export class FollowCamera {
  yaw = 0;
  pitch = 0.28;
  distance = 4.6;
  private targetDistance = 4.6;
  private currentDistance = 4.6;
  private pivot = new THREE.Vector3();
  private ray = new THREE.Raycaster();
  private tmp = new THREE.Vector3();
  private dir = new THREE.Vector3();
  private first = true;

  constructor(private camera: THREE.PerspectiveCamera, private blockers: THREE.Object3D[]) {}

  look(dx: number, dy: number, sens: number, invertY: boolean) {
    const s = 0.0022 * sens;
    this.yaw -= dx * s;
    this.pitch += (invertY ? -dy : dy) * s;
    this.pitch = Math.max(-0.45, Math.min(1.25, this.pitch));
  }

  zoom(steps: number) {
    this.targetDistance = Math.max(1.8, Math.min(8, this.targetDistance + steps * 0.45));
  }

  snap() {
    this.first = true;
  }

  update(dt: number, target: THREE.Vector3, follow: number) {
    const k = this.first ? 1 : 1 - Math.exp(-(6 + follow * 20) * dt);
    this.tmp.set(target.x, target.y + PIVOT_HEIGHT, target.z);
    if (this.first) this.pivot.copy(this.tmp);
    else this.pivot.lerp(this.tmp, k);

    const cp = Math.cos(this.pitch);
    this.dir.set(Math.sin(this.yaw) * cp, Math.sin(this.pitch), Math.cos(this.yaw) * cp);
    // 어깨 너머 오프셋 (카메라 오른쪽)
    const side = this.tmp.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw)).multiplyScalar(SHOULDER);
    const origin = this.pivot.clone().add(side);

    this.distance = this.targetDistance;
    let allowed = this.distance;
    this.ray.set(origin, this.dir);
    this.ray.far = this.distance + 0.3;
    const hits = this.ray.intersectObjects(this.blockers, false);
    if (hits.length) allowed = Math.max(0.6, hits[0].distance - 0.3);
    // 가까워질 때는 즉시, 멀어질 때는 천천히
    if (allowed < this.currentDistance) this.currentDistance = allowed;
    else this.currentDistance += (allowed - this.currentDistance) * (1 - Math.exp(-4 * dt));
    if (this.first) this.currentDistance = allowed;

    this.camera.position.copy(origin).addScaledVector(this.dir, this.currentDistance);
    // 땅 밑으로 내려가지 않게
    if (this.camera.position.y < 0.25) this.camera.position.y = 0.25;
    this.camera.lookAt(origin.x - this.dir.x, origin.y - this.dir.y * 0.6, origin.z - this.dir.z);
    this.first = false;
  }
}
