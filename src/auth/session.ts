import { supabase } from '../net/supabase';

export interface Profile {
  id: string;
  nickname: string;
}

export const NICK_RE = /^[가-힣A-Za-z0-9]{1,12}$/;

function sb() {
  if (!supabase) throw new Error('Supabase 설정이 없습니다');
  return supabase;
}

/** 저장된 세션이 있으면 그대로, 없으면 익명 계정을 새로 만든다. */
export async function ensureSession(): Promise<string> {
  const { data, error } = await sb().auth.getSession();
  if (error) throw error;
  if (data.session?.user) return data.session.user.id;
  const res = await sb().auth.signInAnonymously();
  if (res.error || !res.data.user) throw res.error ?? new Error('익명 로그인 실패');
  return res.data.user.id;
}

export async function loadProfile(uid: string): Promise<Profile | null> {
  const { data, error } = await sb().from('profiles').select('id, nickname').eq('id', uid).maybeSingle();
  if (error) throw error;
  return data as Profile | null;
}

export type NickResult = { ok: true } | { ok: false; message: string };

export async function saveNickname(uid: string, nickname: string): Promise<NickResult> {
  if (!NICK_RE.test(nickname)) return { ok: false, message: '한글, 영어, 숫자로 12자까지 쓸 수 있어요.' };
  const { error } = await sb().from('profiles').upsert({ id: uid, nickname }, { onConflict: 'id' });
  if (!error) return { ok: true };
  if (error.code === '23505') return { ok: false, message: '누가 이미 쓰고 있는 닉네임이에요.' };
  if (error.code === '23514') return { ok: false, message: '한글, 영어, 숫자로 12자까지 쓸 수 있어요.' };
  return { ok: false, message: '저장하지 못했어요. 인터넷 연결을 확인해 주세요.' };
}

export async function loadMembership(uid: string): Promise<string | null> {
  const { data, error } = await sb()
    .from('room_members')
    .select('room_id')
    .eq('user_id', uid)
    .order('joined_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  return (data?.room_id as string | undefined) ?? null;
}

export type JoinResult = { ok: true; roomId: string } | { ok: false; message: string };

export async function joinRoom(code: string): Promise<JoinResult> {
  const { data, error } = await sb().rpc('join_room', { p_code: code });
  if (error) return { ok: false, message: '서버에 연결하지 못했어요.' };
  const r = data as { ok: boolean; room_id?: string; error?: string };
  if (r.ok && r.room_id) return { ok: true, roomId: r.room_id };
  if (r.error === 'too_many_attempts') return { ok: false, message: '너무 많이 틀렸어요. 10분 뒤에 다시 해 주세요.' };
  return { ok: false, message: '코드가 맞지 않아요.' };
}
