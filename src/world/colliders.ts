/** 바닥 위의 회전된 직사각형 기둥. top 높이 위로 올라가면 그 위에 설 수 있다. */
export interface BoxCollider {
  x: number;
  z: number;
  hw: number; // 반폭 (로컬 x)
  hd: number; // 반깊이 (로컬 z)
  rot: number; // y축 회전
  top: number;
}

/** 원 (x,z,r)을 상자 밖으로 밀어낸다. 밀었으면 true */
export function pushOutOfBox(p: { x: number; z: number }, r: number, b: BoxCollider): boolean {
  const c = Math.cos(b.rot);
  const s = Math.sin(b.rot);
  const dx = p.x - b.x;
  const dz = p.z - b.z;
  // 월드 → 로컬 (y축 회전의 역변환)
  const lx = c * dx - s * dz;
  const lz = s * dx + c * dz;
  const qx = Math.max(-b.hw, Math.min(b.hw, lx));
  const qz = Math.max(-b.hd, Math.min(b.hd, lz));
  const ox = lx - qx;
  const oz = lz - qz;
  const d2 = ox * ox + oz * oz;
  if (d2 >= r * r) return false;
  let nlx: number;
  let nlz: number;
  if (d2 > 1e-8) {
    const d = Math.sqrt(d2);
    nlx = qx + (ox / d) * r;
    nlz = qz + (oz / d) * r;
  } else {
    // 중심이 상자 안: 가장 가까운 면으로
    const px = b.hw - Math.abs(lx);
    const pz = b.hd - Math.abs(lz);
    if (px < pz) {
      nlx = Math.sign(lx || 1) * (b.hw + r);
      nlz = lz;
    } else {
      nlx = lx;
      nlz = Math.sign(lz || 1) * (b.hd + r);
    }
  }
  // 로컬 → 월드
  p.x = b.x + c * nlx + s * nlz;
  p.z = b.z - s * nlx + c * nlz;
  return true;
}

export function insideBox(x: number, z: number, margin: number, b: BoxCollider) {
  const c = Math.cos(b.rot);
  const s = Math.sin(b.rot);
  const dx = x - b.x;
  const dz = z - b.z;
  const lx = c * dx - s * dz;
  const lz = s * dx + c * dz;
  return Math.abs(lx) <= b.hw + margin && Math.abs(lz) <= b.hd + margin;
}
