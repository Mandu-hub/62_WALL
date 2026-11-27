import type { RealtimeChannel } from '@supabase/supabase-js';
import { supabase } from '../net/supabase';

/** 위치 패킷: 짧은 키로 데이터 양을 줄인다 */
export interface StatePacket {
  x: number;
  y: number;
  z: number;
  r: number;  // 바라보는 방향
  s: number;  // 수평 속도
  g: 0 | 1;   // 땅에 붙어 있는지
  vy: number; // 수직 속도
}

export interface PeerInfo {
  uid: string;
  nick: string;
}

export type ConnState = 'connecting' | 'online' | 'offline' | 'denied';

export interface RoomEvents {
  onConn(state: ConnState): void;
  onPeers(peers: PeerInfo[]): void;
  onState(uid: string, p: StatePacket): void;
  /** 새로 들어온 사람이 현재 위치를 요청함 */
  onHello(): void;
  onNick(uid: string, nick: string): void;
}

/**
 * 방 하나 = Supabase Realtime 비공개 채널 하나 ('room:<방ID>').
 * 채널 권한은 SQL의 realtime.messages 정책이 서버에서 확인한다.
 * - Presence: 누가 접속해 있는지 (사용자 ID를 키로 써서 같은 사람이 탭을 두 개 열어도 한 명으로 보임)
 * - Broadcast: 위치, 닉네임 변경
 */
export class RoomConnection {
  private channel: RealtimeChannel | null = null;
  private tracked: { nick: string } | null = null;
  private lastHelloReply = 0;
  state: ConnState = 'connecting';
  peers: PeerInfo[] = [];

  constructor(private roomId: string, private uid: string, private ev: RoomEvents) {}

  async connect() {
    if (!supabase) return;
    this.setState('connecting');
    await supabase.realtime.setAuth();
    const ch = supabase.channel(`room:${this.roomId}`, {
      config: {
        private: true,
        broadcast: { self: false, ack: false },
        presence: { key: this.uid },
      },
    });
    this.channel = ch;

    ch.on('presence', { event: 'sync' }, () => {
      const st = ch.presenceState<{ nick: string }>();
      this.peers = Object.entries(st).map(([uid, metas]) => ({ uid, nick: metas[0]?.nick ?? '' }));
      this.ev.onPeers(this.peers);
    });
    ch.on('broadcast', { event: 's' }, ({ payload }) => {
      const p = payload as { u: string; d: StatePacket };
      if (p?.u && p.u !== this.uid && p.d) this.ev.onState(p.u, p.d);
    });
    ch.on('broadcast', { event: 'hi' }, ({ payload }) => {
      if ((payload as { u?: string })?.u === this.uid) return;
      // 동시에 여러 명이 들어와도 1초에 한 번만 답함
      const now = performance.now();
      if (this.tracked && now - this.lastHelloReply > 1000) {
        this.lastHelloReply = now;
        this.ev.onHello();
      }
    });
    ch.on('broadcast', { event: 'n' }, ({ payload }) => {
      const p = payload as { u: string; n: string };
      if (p?.u && typeof p.n === 'string') this.ev.onNick(p.u, p.n.slice(0, 12));
    });

    ch.subscribe(async (status, err) => {
      if (status === 'SUBSCRIBED') {
        this.setState('online');
        if (this.tracked) await ch.track(this.tracked);
        this.send('hi', { u: this.uid });
      } else if (status === 'CHANNEL_ERROR') {
        // 권한 거부도 여기로 옴
        const msg = String(err?.message ?? '');
        this.setState(/unauthorized|denied|permission|403/i.test(msg) ? 'denied' : 'offline');
      } else if (status === 'TIMED_OUT' || status === 'CLOSED') {
        this.setState('offline');
      }
    });
  }

  /** 광장에 들어갈 때: 접속자 목록에 내 이름을 올린다 */
  async enter(nick: string) {
    this.tracked = { nick };
    if (this.channel && this.state === 'online') {
      await this.channel.track(this.tracked);
      this.send('hi', { u: this.uid });
    }
  }

  async leave() {
    this.tracked = null;
    if (this.channel && this.state === 'online') await this.channel.untrack();
  }

  async rename(nick: string) {
    if (!this.tracked) return;
    this.tracked = { nick };
    this.send('n', { u: this.uid, n: nick });
    if (this.channel && this.state === 'online') await this.channel.track(this.tracked);
  }

  sendState(d: StatePacket) {
    this.send('s', { u: this.uid, d });
  }

  private send(event: string, payload: object) {
    if (!this.channel || this.state !== 'online') return;
    void this.channel.send({ type: 'broadcast', event, payload });
  }

  private setState(s: ConnState) {
    if (this.state === s) return;
    this.state = s;
    this.ev.onConn(s);
  }

  async destroy() {
    if (this.channel && supabase) await supabase.removeChannel(this.channel);
    this.channel = null;
  }
}
