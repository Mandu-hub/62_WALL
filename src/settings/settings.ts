import { supabase } from '../net/supabase';

export type Quality = 'low' | 'medium' | 'high';

export interface Settings {
  mouseSens: number;     // 0.2 ~ 2
  cameraFollow: number;  // 0.2 ~ 1  (카메라가 따라오는 빠르기)
  invertY: boolean;
  quality: Quality;
  shadows: boolean;
  renderScale: number;   // 0.5 ~ 1
  showFps: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  mouseSens: 1,
  cameraFollow: 0.6,
  invertY: false,
  quality: 'medium',
  shadows: true,
  renderScale: 1,
  showFps: false,
};

const LS_KEY = 'g62.settings.v1';

function sanitize(raw: unknown): Partial<Settings> {
  if (!raw || typeof raw !== 'object') return {};
  const r = raw as Record<string, unknown>;
  const out: Partial<Settings> = {};
  const num = (v: unknown, lo: number, hi: number) =>
    typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : undefined;
  const ms = num(r.mouseSens, 0.2, 2); if (ms !== undefined) out.mouseSens = ms;
  const cf = num(r.cameraFollow, 0.2, 1); if (cf !== undefined) out.cameraFollow = cf;
  const rs = num(r.renderScale, 0.5, 1); if (rs !== undefined) out.renderScale = rs;
  if (typeof r.invertY === 'boolean') out.invertY = r.invertY;
  if (typeof r.shadows === 'boolean') out.shadows = r.shadows;
  if (typeof r.showFps === 'boolean') out.showFps = r.showFps;
  if (r.quality === 'low' || r.quality === 'medium' || r.quality === 'high') out.quality = r.quality;
  return out;
}

type Listener = (s: Settings) => void;

class SettingsStore {
  value: Settings;
  private listeners: Listener[] = [];
  private uid: string | null = null;
  private timer = 0;
  remoteState: 'none' | 'saving' | 'saved' | 'failed' = 'none';

  constructor() {
    let local: Partial<Settings> = {};
    try {
      local = sanitize(JSON.parse(localStorage.getItem(LS_KEY) ?? 'null'));
    } catch {
      /* 저장소를 못 쓰는 환경 */
    }
    this.value = { ...DEFAULT_SETTINGS, ...local };
  }

  onChange(fn: Listener) {
    this.listeners.push(fn);
  }

  /** 로그인 후 서버에 저장된 개인 설정을 불러온다. 서버 값이 우선. */
  async attachUser(uid: string) {
    this.uid = uid;
    if (!supabase) return;
    const { data, error } = await supabase.from('user_settings').select('data').eq('user_id', uid).maybeSingle();
    if (error || !data) return;
    this.value = { ...this.value, ...sanitize(data.data) };
    this.saveLocal();
    this.emit();
  }

  set(patch: Partial<Settings>) {
    this.value = { ...this.value, ...sanitize(patch) };
    this.saveLocal();
    this.emit();
    this.scheduleRemote();
  }

  private emit() {
    for (const fn of this.listeners) fn(this.value);
  }

  private saveLocal() {
    try {
      localStorage.setItem(LS_KEY, JSON.stringify(this.value));
    } catch {
      /* 무시 */
    }
  }

  private scheduleRemote() {
    if (!supabase || !this.uid) return;
    clearTimeout(this.timer);
    this.remoteState = 'saving';
    this.timer = window.setTimeout(async () => {
      const { error } = await supabase!
        .from('user_settings')
        .upsert({ user_id: this.uid, data: this.value }, { onConflict: 'user_id' });
      this.remoteState = error ? 'failed' : 'saved';
    }, 800);
  }
}

export const settings = new SettingsStore();
