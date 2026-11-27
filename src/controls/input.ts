/** 키보드·마우스 입력. enabled가 false면 이동 입력을 모두 무시한다 (메뉴가 열렸을 때). */
export class Input {
  private keys = new Set<string>();
  private pressed = new Set<string>();
  lookX = 0;
  lookY = 0;
  wheel = 0;
  locked = false;
  private enabledFlag = false;
  private dragging = false;

  constructor(private canvas: HTMLCanvasElement) {
    window.addEventListener('keydown', (e) => {
      if (!this.enabledFlag) return;
      if ((e.target as HTMLElement)?.closest?.('input, textarea')) return;
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
      if (!this.keys.has(e.code)) this.pressed.add(e.code);
      this.keys.add(e.code);
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.clear());

    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === canvas;
      if (!this.locked) this.dragging = false;
    });
    document.addEventListener('mousemove', (e) => {
      if (!this.enabledFlag) return;
      if (this.locked || this.dragging) {
        this.lookX += e.movementX;
        this.lookY += e.movementY;
      }
    });
    // 포인터 잠금이 안 되는 경우를 위한 드래그 시점 회전
    canvas.addEventListener('pointerdown', (e) => {
      if (this.enabledFlag && !this.locked && e.button === 0) this.dragging = true;
    });
    window.addEventListener('pointerup', () => (this.dragging = false));
    canvas.addEventListener(
      'wheel',
      (e) => {
        if (!this.enabledFlag) return;
        e.preventDefault();
        this.wheel += Math.sign(e.deltaY) * Math.min(3, Math.abs(e.deltaY) / 60);
      },
      { passive: false },
    );
  }

  get enabled() {
    return this.enabledFlag;
  }

  set enabled(v: boolean) {
    this.enabledFlag = v;
    if (!v) this.clear();
  }

  clear() {
    this.keys.clear();
    this.pressed.clear();
    this.lookX = this.lookY = this.wheel = 0;
    this.dragging = false;
  }

  down(code: string) {
    return this.keys.has(code);
  }

  /** 이번 프레임에 새로 눌렸는지 (한 번만 true) */
  consume(code: string) {
    const had = this.pressed.has(code);
    this.pressed.delete(code);
    return had;
  }

  endFrame() {
    this.lookX = this.lookY = this.wheel = 0;
    this.pressed.clear();
  }

  async lock(): Promise<boolean> {
    if (this.locked) return true;
    try {
      // Chrome: unadjustedMovement로 터치패드 가속 문제 완화. 지원 안 하면 일반 잠금
      await (this.canvas.requestPointerLock as (o?: object) => Promise<void>).call(this.canvas, { unadjustedMovement: true });
      return true;
    } catch {
      try {
        await (this.canvas.requestPointerLock as () => Promise<void>).call(this.canvas);
        return true;
      } catch {
        return false;
      }
    }
  }

  unlock() {
    if (document.pointerLockElement) document.exitPointerLock();
  }
}
