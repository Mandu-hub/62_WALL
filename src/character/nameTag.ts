import * as THREE from 'three';

const W = 512;
const H = 96;

/** 머리 위 닉네임. 배경 없이 외곽선 글씨로 그린다. */
export class NameTag {
  readonly sprite: THREE.Sprite;
  private canvas = document.createElement('canvas');
  private texture: THREE.CanvasTexture;
  private text = '';

  constructor(text: string) {
    this.canvas.width = W;
    this.canvas.height = H;
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.minFilter = THREE.LinearFilter;
    this.texture.generateMipmaps = false;
    const mat = new THREE.SpriteMaterial({ map: this.texture, transparent: true, depthWrite: false });
    this.sprite = new THREE.Sprite(mat);
    this.sprite.center.set(0.5, 0);
    this.sprite.renderOrder = 10;
    this.set(text);
  }

  set(text: string) {
    if (text === this.text) return;
    this.text = text;
    const g = this.canvas.getContext('2d')!;
    g.clearRect(0, 0, W, H);
    g.font = '700 54px "Pretendard Variable", Pretendard, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.lineJoin = 'round';
    g.lineWidth = 12;
    g.strokeStyle = 'rgba(20,20,20,0.85)';
    g.strokeText(text, W / 2, H / 2 + 2);
    g.fillStyle = '#f4f1ea';
    g.fillText(text, W / 2, H / 2 + 2);
    const h = 0.26; // 세로 0.26m
    this.sprite.scale.set((h * W) / H, h, 1);
    this.texture.needsUpdate = true;
  }

  dispose() {
    this.texture.dispose();
    this.sprite.material.dispose();
    this.sprite.removeFromParent();
  }
}
