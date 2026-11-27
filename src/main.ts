import '@fontsource/black-han-sans';
import 'pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css';
import './ui/style.css';

import * as THREE from 'three';
import { APP_NAME, NET_HZ, SPAWN } from './config';
import { supabase } from './net/supabase';
import { ensureSession, joinRoom, loadMembership, loadProfile, saveNickname, type Profile } from './auth/session';
import { settings, type Settings } from './settings/settings';
import { buildPlaza, FOG_COLOR, type Plaza } from './world/plaza';
import { Mannequin } from './character/mannequin';
import { Input } from './controls/input';
import { PlayerController } from './controls/playerController';
import { FollowCamera } from './camera/followCamera';
import { RoomConnection, type ConnState, type StatePacket } from './multiplayer/room';
import { RemotePlayers } from './multiplayer/remotePlayers';
import { h } from './ui/dom';
import {
  codeScreen,
  helpScreen,
  hud,
  nicknameScreen,
  pauseScreen,
  renderStatus,
  settingsScreen,
  titleScreen,
  toast,
  type ConnView,
} from './ui/screens';

type Mode = 'title' | 'play';
type Overlay = null | 'pause' | 'settings' | 'help' | 'code' | 'nickname';
type ServerState = 'none' | 'connecting' | 'ready' | 'failed';

const r2 = (v: number) => Math.round(v * 100) / 100;

class App {
  private canvas = document.getElementById('scene') as HTMLCanvasElement;
  private uiRoot = document.getElementById('ui') as HTMLDivElement;
  private renderer!: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(62, 1, 0.1, 400);
  private plaza!: Plaza;
  private input = new Input(this.canvas);
  private follow!: FollowCamera;
  private player!: PlayerController;
  private me = new Mannequin();
  private timer = new THREE.Timer();

  private mode: Mode = 'title';
  private overlay: Overlay = null;
  private overlayEl: HTMLElement | null = null;
  private overlayCloser: (() => void) | null = null;
  private wasLocked = false;

  private server: ServerState = supabase ? 'connecting' : 'none';
  private uid: string | null = null;
  private profile: Profile | null = null;
  private roomId: string | null = null;
  private room: RoomConnection | null = null;
  private remotes: RemotePlayers | null = null;
  private conn: ConnState | null = null;
  private onlineCount = 0;
  private solo = false;

  private titleUi: ReturnType<typeof titleScreen> | null = null;
  private hudUi: ReturnType<typeof hud> | null = null;
  private hintTimer = 0;

  private netAccum = 0;
  private lastSent: StatePacket | null = null;
  private forceSend = false;

  private fpsAvg = 60;
  private fpsTimer = 0;
  private playTime = 0;
  private autoTuned = false;
  private userTouchedQuality = false;
  private titleAngle = 0.6;

  async boot() {
    document.title = APP_NAME;
    const loading = h('div', { class: 'loading' }, APP_NAME);
    this.uiRoot.append(loading);

    // 글꼴이 준비된 뒤에 텍스처(바닥 글씨, 닉네임)를 그려야 깨지지 않는다
    await Promise.race([
      Promise.all([
        document.fonts.load('96px "Black Han Sans"', '단체사진'),
        document.fonts.load('700 54px "Pretendard Variable"', '가A1'),
      ]),
      new Promise((r) => setTimeout(r, 2500)),
    ]);

    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: settings.value.quality !== 'low',
      powerPreference: 'high-performance',
    });
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;

    this.scene.background = FOG_COLOR.clone();
    this.scene.fog = new THREE.Fog(FOG_COLOR, 50, 150);
    this.plaza = buildPlaza();
    this.scene.add(this.plaza.root);

    this.player = new PlayerController(this.plaza.colliders);
    this.follow = new FollowCamera(this.camera, this.plaza.cameraBlockers);
    this.me.root.visible = false;
    this.scene.add(this.me.root);

    this.applyGraphics(settings.value);
    let lastQuality = settings.value.quality;
    settings.onChange((s) => {
      if (s.quality !== lastQuality) this.userTouchedQuality = true;
      lastQuality = s.quality;
      this.applyGraphics(s);
    });

    window.addEventListener('resize', () => this.resize());
    this.resize();
    this.bindGlobalKeys();

    this.showTitle();
    this.renderer.setAnimationLoop(() => this.frame());
    loading.classList.add('gone');
    setTimeout(() => loading.remove(), 350);

    window.addEventListener('online', () => {
      if (this.server === 'failed') void this.connectServer();
      this.refreshStatus();
    });
    window.addEventListener('offline', () => this.refreshStatus());

    await this.connectServer();
  }

  // ------------------------------------------------------------ 서버

  private async connectServer() {
    if (!supabase) {
      this.server = 'none';
      this.refreshTitle();
      return;
    }
    this.server = 'connecting';
    this.refreshTitle();
    try {
      this.uid = await ensureSession();
      const [profile, roomId] = await Promise.all([loadProfile(this.uid), loadMembership(this.uid)]);
      this.profile = profile;
      void settings.attachUser(this.uid);
      this.server = 'ready';
      if (roomId) await this.openRoom(roomId);
    } catch (e) {
      console.warn('[server]', e);
      this.server = 'failed';
    }
    this.refreshTitle();
  }

  private async openRoom(roomId: string) {
    if (!this.uid) return;
    if (this.room) await this.room.destroy();
    this.remotes?.clear();
    this.roomId = roomId;
    this.remotes = new RemotePlayers(this.scene, this.uid, NET_HZ);
    this.room = new RoomConnection(roomId, this.uid, {
      onConn: (s) => {
        this.conn = s;
        if (s === 'denied') toast(this.uiRoot, '이 방에 들어갈 권한이 없어요. 선생님께 말씀해 주세요.', 4000);
        if (s === 'online' && this.mode === 'play') this.forceSend = true;
        this.refreshStatus();
      },
      onPeers: (peers) => {
        this.onlineCount = peers.length;
        this.remotes?.setPeers(peers);
        this.refreshStatus();
      },
      onState: (uid, p) => this.remotes?.push(uid, p),
      onHello: () => (this.forceSend = true),
      onNick: (uid, nick) => this.remotes?.rename(uid, nick),
    });
    await this.room.connect();
  }

  private connView(): ConnView {
    if (!navigator.onLine) return { label: '인터넷 끊김', tone: 'bad' };
    if (this.solo || this.server === 'none') return { label: this.server === 'none' ? '서버 설정 없음' : '혼자 모드', tone: 'idle' };
    if (this.server === 'connecting') return { label: '연결 중', tone: 'warn' };
    if (this.server === 'failed') return { label: '서버 연결 안 됨', tone: 'bad' };
    if (!this.room) return { label: '로그인됨', tone: 'ok' };
    switch (this.conn) {
      case 'online': return { label: '연결됨', tone: 'ok' };
      case 'denied': return { label: '방 권한 없음', tone: 'bad' };
      case 'offline': return { label: '다시 연결 중', tone: 'warn' };
      default: return { label: '연결 중', tone: 'warn' };
    }
  }

  private refreshStatus() {
    const v = this.connView();
    const count = this.room && this.conn === 'online' ? this.onlineCount : null;
    if (this.titleUi) renderStatus(this.titleUi.status, v, count);
    if (this.hudUi) renderStatus(this.hudUi.top, v, count);
  }

  // ------------------------------------------------------------ 화면 흐름

  private showTitle() {
    this.titleUi?.el.remove();
    const s = this.server;
    const soloOnly = s === 'none' || s === 'failed';
    this.titleUi = titleScreen({
      enterLabel: s === 'connecting' ? '연결 중…' : soloOnly ? '혼자 둘러보기' : '입장하기',
      enterDisabled: s === 'connecting',
      onEnter: () => void this.startEnter(),
      onHelp: () => this.openOverlay('help', helpScreen(() => this.closeOverlay())),
      onSettings: () => this.openSettings(),
      onRetry: s === 'failed' ? () => void this.connectServer() : undefined,
    });
    this.uiRoot.prepend(this.titleUi.el);
    this.refreshStatus();
  }

  private refreshTitle() {
    if (this.mode === 'title') this.showTitle();
    else this.refreshStatus();
  }

  private async startEnter() {
    if (this.server === 'none' || this.server === 'failed') {
      this.solo = true;
      this.enterWorld();
      return;
    }
    if (this.server !== 'ready' || !this.uid) return;
    this.solo = false;
    if (!this.roomId) {
      this.openOverlay(
        'code',
        codeScreen(async (code) => {
          const res = await joinRoom(code);
          if (!res.ok) return res.message;
          this.closeOverlay();
          await this.openRoom(res.roomId);
          void this.startEnter();
          return null;
        }, () => this.closeOverlay()),
      );
      return;
    }
    if (!this.profile) {
      this.openOverlay(
        'nickname',
        nicknameScreen('', async (nick) => {
          const res = await saveNickname(this.uid!, nick);
          if (!res.ok) return res.message;
          this.profile = { id: this.uid!, nickname: nick };
          this.closeOverlay();
          this.enterWorld();
          return null;
        }, () => this.closeOverlay()),
      );
      return;
    }
    this.enterWorld();
  }

  private enterWorld() {
    this.mode = 'play';
    this.titleUi?.el.remove();
    this.titleUi = null;

    this.hudUi = hud();
    this.uiRoot.prepend(this.hudUi.el);
    this.hudUi.click.style.display = 'none';
    clearTimeout(this.hintTimer);
    this.hintTimer = window.setTimeout(() => this.hudUi?.hints.classList.add('fade'), 15000);

    const a = Math.random() * Math.PI * 2;
    const d = Math.random() * 1.6;
    this.player.teleport(SPAWN.x + Math.cos(a) * d, SPAWN.z + Math.sin(a) * d, SPAWN.yaw);
    this.follow.yaw = 0;
    this.follow.pitch = 0.28;
    this.follow.snap();
    this.me.root.visible = true;
    this.playTime = 0;

    if (this.room && this.profile) void this.room.enter(this.profile.nickname);
    this.forceSend = true;
    this.lastSent = null;

    this.input.enabled = true;
    void this.tryLock();
    this.refreshStatus();
  }

  private exitToTitle() {
    this.closeOverlay(true);
    void this.room?.leave();
    this.input.enabled = false;
    this.input.unlock();
    this.mode = 'title';
    this.me.root.visible = false;
    this.hudUi?.el.remove();
    this.hudUi = null;
    this.solo = false;
    this.showTitle();
  }

  private async tryLock() {
    const ok = await this.input.lock();
    if (this.hudUi) this.hudUi.click.style.display = ok || this.overlay ? 'none' : '';
  }

  // ------------------------------------------------------------ 오버레이

  private openOverlay(kind: Exclude<Overlay, null>, el: HTMLElement, closer: (() => void) | null = null) {
    this.overlayCloser?.();
    this.overlayEl?.remove();
    this.overlay = kind;
    this.overlayEl = el;
    this.overlayCloser = closer;
    this.uiRoot.append(el);
    if (this.mode === 'play') {
      this.input.enabled = false;
      if (this.hudUi) this.hudUi.click.style.display = 'none';
      this.input.unlock();
    }
  }

  /** silent: 플레이로 돌아가지 않고 닫기만 */
  private closeOverlay(silent = false) {
    this.overlayCloser?.();
    this.overlayCloser = null;
    this.overlayEl?.remove();
    this.overlayEl = null;
    this.overlay = null;
    if (!silent && this.mode === 'play') {
      this.input.enabled = true;
      void this.tryLock();
    }
  }

  private openPause() {
    this.openOverlay(
      'pause',
      pauseScreen({
        onResume: () => this.closeOverlay(),
        onSettings: () => this.openSettings(true),
        onHelp: () => this.openOverlay('help', helpScreen(() => this.openPause())),
        onExit: () => this.exitToTitle(),
      }),
    );
  }

  private openSettings(fromPause = false) {
    const back = () => (fromPause ? this.openPause() : this.closeOverlay());
    const canRename = !!(this.profile && this.uid && this.server === 'ready');
    const scr = settingsScreen({
      nickname: this.profile?.nickname ?? null,
      onChangeNickname: canRename
        ? () =>
            this.openOverlay(
              'nickname',
              nicknameScreen(this.profile!.nickname, async (nick) => {
                if (nick === this.profile!.nickname) {
                  this.openSettings(fromPause);
                  return null;
                }
                const res = await saveNickname(this.uid!, nick);
                if (!res.ok) return res.message;
                this.profile = { id: this.uid!, nickname: nick };
                void this.room?.rename(nick);
                toast(this.uiRoot, '닉네임을 바꿨어요.');
                this.openSettings(fromPause);
                return null;
              }, () => this.openSettings(fromPause)),
            )
        : null,
      accountLine: this.uid ? `익명 · ${this.uid.slice(0, 8)}` : '없음',
      connLine: () => this.connView().label,
      onClose: back,
    });
    this.openOverlay('settings', scr.el);
  }

  private bindGlobalKeys() {
    window.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      if (this.overlay === 'pause') this.closeOverlay();
      else if (this.overlay && this.mode === 'play') this.openPause();
      else if (this.overlay) this.closeOverlay();
      else if (this.mode === 'play') this.openPause();
    });
    this.canvas.addEventListener('click', () => {
      if (this.mode === 'play' && !this.overlay && !this.input.locked) void this.tryLock();
    });
    document.addEventListener('pointerlockchange', () => {
      const locked = document.pointerLockElement === this.canvas;
      // 플레이 중 Esc로 마우스가 풀리면 일시정지 메뉴
      if (this.wasLocked && !locked && this.mode === 'play' && !this.overlay) this.openPause();
      if (locked && this.hudUi) this.hudUi.click.style.display = 'none';
      this.wasLocked = locked;
    });
  }

  // ------------------------------------------------------------ 그래픽

  private applyGraphics(s: Settings) {
    const cap = s.quality === 'low' ? 1 : s.quality === 'medium' ? 1.25 : 2;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, cap) * s.renderScale);
    const shadows = s.shadows;
    const size = s.quality === 'high' ? 2048 : 1024;
    const sun = this.plaza.sun;
    if (sun.shadow.mapSize.x !== size) {
      sun.shadow.mapSize.set(size, size);
      sun.shadow.map?.dispose();
      sun.shadow.map = null;
    }
    if (this.renderer.shadowMap.enabled !== shadows) {
      this.renderer.shadowMap.enabled = shadows;
      sun.castShadow = shadows;
      this.scene.traverse((o) => {
        const m = (o as THREE.Mesh).material;
        if (Array.isArray(m)) m.forEach((x) => (x.needsUpdate = true));
        else if (m) (m as THREE.Material).needsUpdate = true;
      });
    }
    this.resize();
  }

  private resize() {
    const w = window.innerWidth;
    const hgt = window.innerHeight;
    this.renderer.setSize(w, hgt, false);
    this.camera.aspect = w / hgt;
    this.camera.updateProjectionMatrix();
  }

  /** 처음 몇 초 동안 프레임이 너무 낮으면 그래픽을 한 단계 낮춘다 (사용자가 직접 바꿨으면 건드리지 않음) */
  private autoTune(dt: number) {
    if (this.autoTuned || this.userTouchedQuality || this.mode !== 'play') return;
    this.playTime += dt;
    if (this.playTime < 6) return;
    this.autoTuned = true;
    const q = settings.value.quality;
    if (this.fpsAvg < 26 && q !== 'low') {
      settings.set({ quality: q === 'high' ? 'medium' : 'low', shadows: q === 'high' });
      this.userTouchedQuality = false;
      toast(this.uiRoot, '화면이 끊겨서 그래픽 품질을 낮췄어요. 설정에서 바꿀 수 있어요.', 4000);
    }
  }

  // ------------------------------------------------------------ 매 프레임

  private frame() {
    this.timer.update();
    const dt = Math.min(0.05, this.timer.getDelta());
    this.fpsAvg += (1 / Math.max(dt, 1e-3) - this.fpsAvg) * 0.05;
    this.fpsTimer += dt;
    if (this.fpsTimer > 0.5) {
      this.fpsTimer = 0;
      if (this.hudUi) this.hudUi.fps.textContent = settings.value.showFps ? `${Math.round(this.fpsAvg)} fps` : '';
    }

    if (this.mode === 'play') this.updatePlay(dt);
    else this.updateTitle(dt);

    this.remotes?.update(dt, this.camera.position);
    this.plaza.sky.position.copy(this.camera.position);
    this.renderer.render(this.scene, this.camera);
    this.input.endFrame();
  }

  private updateTitle(dt: number) {
    this.titleAngle += dt * 0.035;
    const r = 25;
    this.camera.position.set(Math.sin(this.titleAngle) * r, 9.5, Math.cos(this.titleAngle) * r);
    this.camera.lookAt(0, 1.6, 0);
  }

  private updatePlay(dt: number) {
    const inp = this.input;
    const s = settings.value;
    if (inp.enabled) {
      this.follow.look(inp.lookX, inp.lookY, s.mouseSens, s.invertY);
      if (inp.wheel) this.follow.zoom(inp.wheel);
    }
    const f = (inp.down('KeyW') || inp.down('ArrowUp') ? 1 : 0) - (inp.down('KeyS') || inp.down('ArrowDown') ? 1 : 0);
    const st = (inp.down('KeyD') || inp.down('ArrowRight') ? 1 : 0) - (inp.down('KeyA') || inp.down('ArrowLeft') ? 1 : 0);
    this.player.update(
      dt,
      { forward: f, strafe: st, run: inp.down('ShiftLeft') || inp.down('ShiftRight'), jump: inp.consume('Space') },
      this.follow.yaw,
    );

    const p = this.player;
    this.me.root.position.copy(p.pos);
    this.me.root.rotation.y = p.facing;
    this.me.update(dt, { speed: p.horizontalSpeed, grounded: p.grounded, vy: p.vel.y });
    this.follow.update(dt, p.pos, s.cameraFollow);

    this.sendNet(dt);
    this.autoTune(dt);
  }

  private sendNet(dt: number) {
    if (!this.room || this.conn !== 'online') return;
    this.netAccum += dt;
    if (this.netAccum < 1 / NET_HZ) return;
    this.netAccum = 0;
    const p = this.player;
    const st: StatePacket = {
      x: r2(p.pos.x),
      y: r2(p.pos.y),
      z: r2(p.pos.z),
      r: r2(Math.atan2(Math.sin(p.facing), Math.cos(p.facing))),
      s: Math.round(p.horizontalSpeed * 10) / 10,
      g: p.grounded ? 1 : 0,
      vy: Math.round(p.vel.y * 10) / 10,
    };
    const l = this.lastSent;
    const changed =
      !l ||
      Math.hypot(st.x - l.x, st.y - l.y, st.z - l.z) > 0.02 ||
      Math.abs(Math.atan2(Math.sin(st.r - l.r), Math.cos(st.r - l.r))) > 0.03 ||
      st.g !== l.g ||
      Math.abs(st.s - l.s) > 0.15;
    if (changed || this.forceSend) {
      this.room.sendState(st);
      this.lastSent = st;
      this.forceSend = false;
    }
  }
}

void new App().boot().catch((e) => {
  console.error(e);
  const ui = document.getElementById('ui')!;
  ui.replaceChildren(
    h(
      'div',
      { class: 'scrim live' },
      h(
        'div',
        { class: 'sheet' },
        h('h2', {}, '실행하지 못했어요'),
        h('p', { class: 'lead' }, '이 크롬북에서 3D 그래픽(WebGL)을 켤 수 없거나 오류가 났어요. 크롬을 최신으로 업데이트하고 새로고침해 주세요.'),
        h('div', { class: 'actions' }, h('button', { class: 'btn primary', onclick: () => location.reload() }, '새로고침')),
      ),
    ),
  );
});
