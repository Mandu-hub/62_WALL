import { createClient, type SupabaseClient } from '@supabase/supabase-js';

// 공개용 값이라 코드에 넣어도 괜찮다 (보안은 데이터베이스 RLS 정책이 담당).
// Vercel 환경 변수나 .env에 값을 넣으면 그 값이 우선한다.
// 주의: sb_secret_ 키나 service_role 키는 절대 여기에 넣지 말 것.
const DEFAULT_URL = 'https://hfapgxivyhjzqgqqjive.supabase.co';
const DEFAULT_KEY = 'sb_publishable_Bk7SQd8WYkJ8MWBkT3DPHA_-tH77fLZ';

const url = import.meta.env.VITE_SUPABASE_URL?.trim() || DEFAULT_URL;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim() || DEFAULT_KEY;

/** 값이 없으면 null. 이때는 혼자 둘러보기만 가능. */
export const supabase: SupabaseClient | null =
  url && key
    ? createClient(url, key, {
        auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
        realtime: { params: { eventsPerSecond: 30 } },
      })
    : null;
