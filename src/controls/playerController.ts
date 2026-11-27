import * as THREE from 'three';
import { PLAYER_RADIUS, WORLD_HALF } from '../config';
import { type BoxCollider, insideBox, pushOutOfBox } from '../world/colliders';

const WALK = 3.1;
const RUN = 5.9;
const JUMP_V = 5.4;
const GRAVITY = 17;
const STEP = 0.22; // 이 높이까지는 걸어서 올라감

export interface MoveInput {
  forward: number; // -1..1
  strafe: number;  // -1..1
  run: boolean;
  jump: boolean;   // 이번 프레임에 눌림
}

export class PlayerController {
  readonly pos = new THREE.Vector3();
  readonly vel = new THREE.Vector3();
  facing = 0; // 캐릭터가 바라보는 방향 (y 회전)
  grounded = true;
  private coyote = 0;
  private jumpBuffer = 0;

  constructor(private colliders: BoxCollider[]) {}

  teleport(x: number, z: number, facing: number) {
    this.pos.set(x, 0, z);
    this.vel.set(0, 0, 0);
    this.facing = facing;
    this.grounded = true;
  }

  get horizontalSpeed() {
    return Math.hypot(this.vel.x, this.vel.z);
  }

  update(dt: number, input: MoveInput, cameraYaw: number) {
    // 카메라 기준 앞/오른쪽
    const fx = -Math.sin(cameraYaw);
    const fz = -Math.cos(cameraYaw);
    const rx = Math.cos(cameraYaw);
    const rz = -Math.sin(cameraYaw);
    let wx = fx * input.forward + rx * input.strafe;
    let wz = fz * input.forward + rz * input.strafe;
    const len = Math.hypot(wx, wz);
    if (len > 1) {
      wx /= len;
      wz /= len;
    }
    const maxSpeed = input.run ? RUN : WALK;
    const accel = this.grounded ? 16 : 5;
    const k = 1 - Math.exp(-accel * dt);
    this.vel.x += (wx * maxSpeed - this.vel.x) * k;
    this.vel.z += (wz * maxSpeed - this.vel.z) * k;

    if (len > 0.01) {
      const target = Math.atan2(wx, wz);
      let diff = target - this.facing;
      diff = Math.atan2(Math.sin(diff), Math.cos(diff));
      this.facing += diff * (1 - Math.exp(-14 * dt));
    }

    // 점프 (땅에서 떨어진 직후 0.1초, 착지 직전 0.12초 입력도 허용)
    this.coyote = this.grounded ? 0.1 : Math.max(0, this.coyote - dt);
    this.jumpBuffer = input.jump ? 0.12 : Math.max(0, this.jumpBuffer - dt);
    if (this.jumpBuffer > 0 && this.coyote > 0) {
      this.vel.y = JUMP_V;
      this.grounded = false;
      this.coyote = 0;
      this.jumpBuffer = 0;
    }

    this.vel.y -= GRAVITY * dt;

    // 수평 이동 + 충돌
    this.pos.x += this.vel.x * dt;
    this.pos.z += this.vel.z * dt;
    for (let iter = 0; iter < 2; iter++) {
      for (const c of this.colliders) {
        if (this.pos.y >= c.top - 0.02) continue; // 위에 올라가 있으면 옆 충돌 없음
        if (c.top - this.pos.y <= STEP && this.grounded) continue; // 낮은 턱은 올라감
        const bx = this.pos.x;
        const bz = this.pos.z;
        if (pushOutOfBox(this.pos, PLAYER_RADIUS, c)) {
          // 벽 쪽으로 향하는 속도는 없앤다 (벽에 붙어 미끄러지기)
          const nx = this.pos.x - bx;
          const nz = this.pos.z - bz;
          const nl = Math.hypot(nx, nz);
          if (nl > 1e-6) {
            const dot = (this.vel.x * nx + this.vel.z * nz) / nl;
            if (dot < 0) {
              this.vel.x -= (dot * nx) / nl;
              this.vel.z -= (dot * nz) / nl;
            }
          }
        }
      }
    }
    const lim = WORLD_HALF - PLAYER_RADIUS;
    this.pos.x = Math.max(-lim, Math.min(lim, this.pos.x));
    this.pos.z = Math.max(-lim, Math.min(lim, this.pos.z));

    // 수직 이동 + 바닥 높이
    this.pos.y += this.vel.y * dt;
    let floor = 0;
    for (const c of this.colliders) {
      if (c.top > 50) continue;
      if (!insideBox(this.pos.x, this.pos.z, PLAYER_RADIUS * 0.4, c)) continue;
      if (this.pos.y + STEP + 0.01 >= c.top) floor = Math.max(floor, c.top);
    }
    if (this.pos.y <= floor) {
      this.pos.y = floor;
      if (this.vel.y < 0) this.vel.y = 0;
      this.grounded = true;
    } else if (this.grounded && this.pos.y - floor < STEP && this.vel.y <= 0) {
      // 내리막 턱: 붙어서 내려감
      this.pos.y = floor;
      this.vel.y = 0;
    } else {
      this.grounded = false;
    }
  }
}
