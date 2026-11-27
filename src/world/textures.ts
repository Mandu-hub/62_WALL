import * as THREE from 'three';

/** 매번 같은 무늬가 나오도록 고정 시드 난수 */
export function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function makeCanvas(w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!] as const;
}

function toTexture(c: HTMLCanvasElement, repeat = true) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}

function speckle(g: CanvasRenderingContext2D, w: number, h: number, r: () => number, n: number, a: number) {
  for (let i = 0; i < n; i++) {
    const dark = r() < 0.55;
    g.fillStyle = dark ? `rgba(0,0,0,${a * r()})` : `rgba(255,255,255,${a * r()})`;
    const s = r() < 0.92 ? 1 : 2;
    g.fillRect((r() * w) | 0, (r() * h) | 0, s, s);
  }
}

function blotches(g: CanvasRenderingContext2D, w: number, h: number, r: () => number, n: number, a: number) {
  for (let i = 0; i < n; i++) {
    const x = r() * w;
    const y = r() * h;
    const rad = 20 + r() * 70;
    const grd = g.createRadialGradient(x, y, 0, x, y, rad);
    grd.addColorStop(0, `rgba(40,34,28,${a * (0.5 + r() * 0.5)})`);
    grd.addColorStop(1, 'rgba(40,34,28,0)');
    g.fillStyle = grd;
    g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
}

/** 바닥: 2m 콘크리트 판 2x2 (텍스처 한 장 = 4m) */
export function groundTexture() {
  const S = 512;
  const [c, g] = makeCanvas(S, S);
  const r = rng(11);
  g.fillStyle = '#b9b4aa';
  g.fillRect(0, 0, S, S);
  for (let y = 0; y < 2; y++)
    for (let x = 0; x < 2; x++) {
      const v = r();
      g.fillStyle = v > 0.5 ? `rgba(255,255,255,${(v - 0.5) * 0.1})` : `rgba(0,0,0,${(0.5 - v) * 0.1})`;
      g.fillRect((x * S) / 2, (y * S) / 2, S / 2, S / 2);
    }
  speckle(g, S, S, r, 14000, 0.09);
  blotches(g, S, S, r, 5, 0.07);
  g.strokeStyle = 'rgba(55,50,44,0.6)';
  g.lineWidth = 3;
  for (const p of [1.5, S / 2]) {
    g.beginPath(); g.moveTo(p, 0); g.lineTo(p, S); g.stroke();
    g.beginPath(); g.moveTo(0, p); g.lineTo(S, p); g.stroke();
  }
  // 가는 금
  g.strokeStyle = 'rgba(50,45,40,0.35)';
  g.lineWidth = 1;
  for (let i = 0; i < 3; i++) {
    let x = r() * S;
    let y = r() * S;
    g.beginPath();
    g.moveTo(x, y);
    for (let k = 0; k < 8; k++) {
      x += (r() - 0.5) * 30;
      y += (r() - 0.3) * 22;
      g.lineTo(x, y);
    }
    g.stroke();
  }
  return toTexture(c);
}

/** 중앙 원형 광장 바닥: 작은 판석을 동심원으로 */
export function pavingTexture() {
  const S = 1024;
  const [c, g] = makeCanvas(S, S);
  const r = rng(23);
  g.fillStyle = '#8d877e';
  g.fillRect(0, 0, S, S);
  const cx = S / 2;
  const rings = 11;
  for (let i = 0; i < rings; i++) {
    const r0 = (i / rings) * (S / 2);
    const r1 = ((i + 1) / rings) * (S / 2);
    const count = Math.max(6, Math.round(((r0 + r1) * Math.PI) / 46));
    for (let k = 0; k < count; k++) {
      const a0 = (k / count) * Math.PI * 2 + i * 0.37;
      const a1 = ((k + 1) / count) * Math.PI * 2 + i * 0.37;
      const shade = 148 + Math.floor(r() * 26);
      g.fillStyle = `rgb(${shade},${shade - 4},${shade - 10})`;
      g.beginPath();
      g.arc(cx, cx, r1 - 2, a0 + 0.012, a1 - 0.012);
      g.arc(cx, cx, r0 + 2, a1 - 0.012, a0 + 0.012, true);
      g.closePath();
      g.fill();
    }
  }
  speckle(g, S, S, r, 20000, 0.08);
  blotches(g, S, S, r, 6, 0.06);
  return toTexture(c, false);
}

/** 낙서 벽 표면: 흰 페인트 + 롤러 자국 + 아래쪽 때 */
export function wallPaintTexture() {
  const W = 1024;
  const H = 512;
  const [c, g] = makeCanvas(W, H);
  const r = rng(5);
  g.fillStyle = '#ebe7de';
  g.fillRect(0, 0, W, H);
  for (let x = 0; x < W; x += 2 + ((r() * 6) | 0)) {
    g.fillStyle = `rgba(90,80,70,${r() * 0.012})`;
    g.fillRect(x, 0, 6 + r() * 26, H);
  }
  speckle(g, W, H, r, 9000, 0.06);
  const grd = g.createLinearGradient(0, H, 0, H * 0.72);
  grd.addColorStop(0, 'rgba(70,60,50,0.22)');
  grd.addColorStop(1, 'rgba(70,60,50,0)');
  g.fillStyle = grd;
  g.fillRect(0, H * 0.72, W, H * 0.28);
  // 빗물 자국
  for (let i = 0; i < 14; i++) {
    const x = r() * W;
    const len = 30 + r() * 140;
    g.fillStyle = `rgba(80,70,60,${0.03 + r() * 0.04})`;
    g.fillRect(x, 0, 1 + r() * 2, len);
  }
  const t = toTexture(c, false);
  return t;
}

/** 거푸집 콘크리트: 바깥 담장용 */
export function concreteTexture() {
  const S = 512;
  const [c, g] = makeCanvas(S, S);
  const r = rng(31);
  g.fillStyle = '#a19c93';
  g.fillRect(0, 0, S, S);
  speckle(g, S, S, r, 16000, 0.1);
  blotches(g, S, S, r, 7, 0.08);
  g.strokeStyle = 'rgba(60,55,50,0.35)';
  g.lineWidth = 2;
  g.strokeRect(1, 1, S - 2, S - 2);
  g.fillStyle = 'rgba(40,36,32,0.55)';
  for (const [x, y] of [[S * 0.25, S * 0.25], [S * 0.75, S * 0.25], [S * 0.25, S * 0.75], [S * 0.75, S * 0.75]]) {
    g.beginPath();
    g.arc(x, y, 6, 0, Math.PI * 2);
    g.fill();
  }
  return toTexture(c);
}

/** 먼 건물 창문 */
export function windowsTexture() {
  const S = 128;
  const [c, g] = makeCanvas(S, S);
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, S, S);
  g.fillStyle = '#6a737c';
  g.fillRect(S * 0.18, S * 0.22, S * 0.64, S * 0.5);
  g.fillStyle = 'rgba(255,255,255,0.18)';
  g.fillRect(S * 0.18, S * 0.22, S * 0.64, S * 0.08);
  return toTexture(c);
}

/** 단체사진 구역 바닥 표시 */
export function photoZoneTexture() {
  const W = 1024;
  const H = 384;
  const [c, g] = makeCanvas(W, H);
  g.clearRect(0, 0, W, H);
  const accent = '#ff4d1f';
  g.fillStyle = accent;
  const L = 120;
  const T = 16;
  const m = 10;
  // 모서리 테이프
  g.fillRect(m, m, L, T); g.fillRect(m, m, T, L);
  g.fillRect(W - m - L, m, L, T); g.fillRect(W - m - T, m, T, L);
  g.fillRect(m, H - m - T, L, T); g.fillRect(m, H - m - L, T, L);
  g.fillRect(W - m - L, H - m - T, L, T); g.fillRect(W - m - T, H - m - L, T, L);
  // 스텐실 글씨
  g.globalAlpha = 0.85;
  g.font = '96px "Black Han Sans", sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('단체사진', W / 2, H / 2 - 10);
  g.font = '700 28px "Pretendard Variable", sans-serif';
  g.fillText('P H O T O   S P O T', W / 2, H / 2 + 62);
  const t = toTexture(c, false);
  return t;
}
