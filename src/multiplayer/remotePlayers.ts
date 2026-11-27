import * as THREE from 'three';
import { Mannequin } from '../character/mannequin';
import { NameTag } from '../character/nameTag';
import type { PeerInfo, StatePacket } from './room';

interface Snap {
  t: number;
  x: number;
  y: number;
  z: number;
  r: number;
  s: number;
  g: boolean;
  vy: number;
}

class Remote {
  readonly body = new Mannequin();
  readonly tag: NameTag;
  snaps: Snap[] = [];
  visible = false;
  present = true;
  lastSeen = 0;

  constructor(public uid: string, nick: string, parent: THREE.Object3D) {
    this.tag = new NameTag(nick);
    this.tag.sprite.position.set(0, 1.86, 0);
    this.body.root.add(this.tag.sprite);
    this.body.root.visible = false;
    parent.add(this.body.root);
  }

  dispose() {
    this.tag.dispose();
    this.body.dispose();
  }
}

const lerpAngle = (a: number, b: number, t: number) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * t;

/** 다른 친구들. 받은 위치를 조금 늦춰서(버퍼) 두 지점 사이를 부드럽게 보간한다. */
export class RemotePlayers {
  private map = new Map<string, Remote>();
  /** 접속자 목록보다 위치가 먼저 도착한 경우 잠시 보관 */
  private pending = new Map<string, StatePacket>();
  private readonly delayMs: number;
  private readonly interval: number;

  constructor(private parent: THREE.Object3D, private selfUid: string, hz: number) {
    this.interval = 1000 / hz;
    this.delayMs = this.interval * 1.35 + 40;
  }

  get count() {
    return this.map.size;
  }

  setPeers(peers: PeerInfo[]) {
    const seen = new Set<string>();
    for (const p of peers) {
      if (p.uid === this.selfUid) continue;
      seen.add(p.uid);
      const r = this.map.get(p.uid);
      if (r) {
        r.present = true;
        r.tag.set(p.nick);
      } else {
        this.map.set(p.uid, new Remote(p.uid, p.nick, this.parent));
        const early = this.pending.get(p.uid);
        if (early) this.push(p.uid, early);
      }
    }
    for (const [uid, r] of this.map) {
      if (!seen.has(uid)) {
        r.dispose();
        this.map.delete(uid);
      }
    }
    this.pending.clear();
  }

  rename(uid: string, nick: string) {
    this.map.get(uid)?.tag.set(nick);
  }

  push(uid: string, p: StatePacket) {
    const r = this.map.get(uid);
    if (!r) {
      // 접속자 목록에 없는 사람은 그리지 않는다 (유령 캐릭터 방지). 목록이 곧 오면 그때 반영
      if (this.pending.size < 64) this.pending.set(uid, p);
      return;
    }
    if (![p.x, p.y, p.z, p.r, p.s, p.vy].every(Number.isFinite)) return;
    const now = performance.now();
    const snap: Snap = { t: now, x: p.x, y: p.y, z: p.z, r: p.r, s: p.s, g: p.g === 1, vy: p.vy };
    const last = r.snaps[r.snaps.length - 1];
    if (last && now - last.t > this.interval * 2.5) {
      // 한참 멈춰 있다가 다시 움직임: 이전 점을 방금 받은 것처럼 당겨서 느리게 미끄러지지 않게
      last.t = now - this.interval;
    }
    r.snaps.push(snap);
    if (r.snaps.length > 12) r.snaps.splice(0, r.snaps.length - 12);
    r.lastSeen = now;
    if (!r.visible) {
      r.visible = true;
      r.body.root.visible = true;
      r.body.root.position.set(p.x, p.y, p.z);
      r.body.root.rotation.y = p.r;
    }
  }

  update(dt: number, cameraPos: THREE.Vector3) {
    const renderT = performance.now() - this.delayMs;
    for (const r of this.map.values()) {
      if (!r.visible || r.snaps.length === 0) continue;
      const s = r.snaps;
      let a = s[0];
      let b = s[0];
      for (let i = s.length - 1; i >= 0; i--) {
        if (s[i].t <= renderT) {
          a = s[i];
          b = s[i + 1] ?? s[i];
          break;
        }
      }
      const span = b.t - a.t;
      const t = span > 0 ? Math.min(1, Math.max(0, (renderT - a.t) / span)) : 1;
      const root = r.body.root;
      root.position.set(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, a.z + (b.z - a.z) * t);
      root.rotation.y = lerpAngle(a.r, b.r, t);
      const latest = t >= 1 ? b : a;
      r.body.update(dt, { speed: a.s + (b.s - a.s) * t, grounded: latest.g, vy: latest.vy });

      const d = root.position.distanceTo(cameraPos);
      r.tag.sprite.visible = d < 22;
    }
  }

  clear() {
    for (const r of this.map.values()) r.dispose();
    this.map.clear();
    this.pending.clear();
  }
}
