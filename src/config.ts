// 프로젝트 이름이 정해지면 여기만 바꾸면 됩니다.
export const APP_NAME = '6-2 WALL';
export const APP_KICKER = '6학년 2반 졸업 낙서 광장';

const rawHz = Number(import.meta.env.VITE_NET_HZ ?? 4);
/** 내 위치를 초당 몇 번까지 보낼지. 움직이지 않으면 보내지 않음. */
export const NET_HZ = Number.isFinite(rawHz) ? Math.min(10, Math.max(1, rawHz)) : 4;

/** 광장 경계(중심에서 바깥 벽 안쪽 면까지) */
export const WORLD_HALF = 28.4;
export const PLAYER_RADIUS = 0.3;

export const SPAWN = { x: 0, z: 9, yaw: Math.PI };
