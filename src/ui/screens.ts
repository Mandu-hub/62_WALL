import { APP_KICKER, APP_NAME } from '../config';
import { NICK_RE } from '../auth/session';
import { settings, type Quality } from '../settings/settings';
import { h } from './dom';

export type ConnView = { label: string; tone: 'ok' | 'warn' | 'bad' | 'idle' };

/* ---------------- 타이틀 ---------------- */

export interface TitleOpts {
  enterLabel: string;
  enterDisabled: boolean;
  onEnter(): void;
  onHelp(): void;
  onSettings(): void;
  onRetry?: () => void;
}

export function titleScreen(o: TitleOpts) {
  const status = h('div', { class: 'status' });
  const el = h(
    'div',
    { class: 'title' },
    h('p', { class: 'kicker' }, APP_KICKER),
    h('h1', { class: 'logo' }, APP_NAME),
    h(
      'nav',
      { class: 'menu live' },
      h('button', { onclick: o.onEnter, disabled: o.enterDisabled, autofocus: true }, o.enterLabel),
      h('button', { onclick: o.onHelp }, '조작법'),
      h('button', { onclick: o.onSettings }, '설정'),
      o.onRetry ? h('button', { class: 'sub', onclick: o.onRetry }, '서버 다시 연결') : null,
    ),
    status,
  );
  return { el, status };
}

export function renderStatus(target: HTMLElement, conn: ConnView, online: number | null) {
  const parts: Node[] = [h('span', {}, h('span', { class: `dot ${conn.tone === 'idle' ? '' : conn.tone}` }), conn.label)];
  if (online !== null) parts.push(h('span', {}, `접속 ${online}명`));
  target.replaceChildren(...parts);
}

/* ---------------- 공통 시트 ---------------- */

function sheet(title: string, lead: string | null, body: Node[], wide = false) {
  return h(
    'div',
    { class: 'scrim live' },
    h('div', { class: `sheet${wide ? ' wide' : ''}`, role: 'dialog', 'aria-label': title }, h('span', { class: 'tape' }), h('h2', {}, title), lead ? h('p', { class: 'lead' }, lead) : null, ...body),
  );
}

/* ---------------- 참여 코드 ---------------- */

export function codeScreen(onSubmit: (code: string) => Promise<string | null>, onCancel: () => void) {
  const input = h('input', { type: 'text', maxlength: 32, autocomplete: 'off', spellcheck: 'false', placeholder: '선생님이 알려준 코드' });
  const hint = h('div', { class: 'hint' });
  const ok = h('button', { class: 'btn primary' }, '들어가기');
  const submit = async () => {
    const v = input.value.trim();
    if (!v) return;
    ok.disabled = true;
    hint.className = 'hint';
    hint.textContent = '확인하는 중…';
    const err = await onSubmit(v);
    ok.disabled = false;
    if (err) {
      hint.className = 'hint err';
      hint.textContent = err;
      input.select();
    }
  };
  ok.addEventListener('click', submit);
  input.addEventListener('keydown', (e) => e.key === 'Enter' && submit());
  const el = sheet('참여 코드', '처음 한 번만 입력하면 돼요.', [
    h('div', { class: 'field' }, input, hint),
    h('div', { class: 'actions' }, h('button', { class: 'btn', onclick: onCancel }, '취소'), ok),
  ]);
  queueMicrotask(() => input.focus());
  return el;
}

/* ---------------- 닉네임 ---------------- */

export function nicknameScreen(
  current: string,
  onSubmit: (nick: string) => Promise<string | null>,
  onCancel: (() => void) | null,
) {
  const input = h('input', { type: 'text', maxlength: 12, autocomplete: 'off', spellcheck: 'false', value: current, placeholder: '닉네임' });
  const hint = h('div', { class: 'hint' }, '한글, 영어, 숫자 12자까지. 실명이 아니어도 돼요.');
  const ok = h('button', { class: 'btn primary' }, '정하기');
  const validate = () => {
    const v = input.value.trim();
    const good = NICK_RE.test(v);
    ok.disabled = !good;
    if (v && !good) {
      hint.className = 'hint err';
      hint.textContent = '띄어쓰기나 특수문자는 쓸 수 없어요.';
    } else {
      hint.className = 'hint';
      hint.textContent = '한글, 영어, 숫자 12자까지. 실명이 아니어도 돼요.';
    }
    return good;
  };
  const submit = async () => {
    if (!validate()) return;
    ok.disabled = true;
    const err = await onSubmit(input.value.trim());
    ok.disabled = false;
    if (err) {
      hint.className = 'hint err';
      hint.textContent = err;
    }
  };
  input.addEventListener('input', validate);
  input.addEventListener('keydown', (e) => {
    // 한글 입력 조합 중 Enter는 무시
    if (e.key === 'Enter' && !e.isComposing) submit();
  });
  ok.addEventListener('click', submit);
  validate();
  const el = sheet('닉네임', '머리 위에 보이는 이름이에요.', [
    h('div', { class: 'field' }, input, hint),
    h('div', { class: 'actions' }, onCancel ? h('button', { class: 'btn', onclick: onCancel }, '취소') : null, ok),
  ]);
  queueMicrotask(() => {
    input.focus();
    input.select();
  });
  return el;
}

/* ---------------- 조작법 ---------------- */

export function helpScreen(onClose: () => void) {
  const row = (keys: string[], label: string) => [h('div', { class: 'k' }, ...keys.map((k) => h('kbd', {}, k))), h('div', {}, label)];
  return sheet(
    '조작법',
    null,
    [
      h(
        'div',
        { class: 'keys' },
        ...row(['W', 'A', 'S', 'D'], '이동'),
        ...row(['마우스'], '둘러보기'),
        ...row(['휠'], '카메라 가까이 / 멀리'),
        ...row(['Shift'], '달리기 (누르고 있기)'),
        ...row(['Space'], '점프'),
        ...row(['Esc'], '메뉴 열기, 마우스 풀기'),
      ),
      h(
        'p',
        { class: 'lead', style: 'margin:18px 0 0' },
        '화면을 클릭하면 마우스가 고정돼요. 터치패드는 한 손가락으로 움직이면 시점이 돌아가요.',
      ),
      h('div', { class: 'actions' }, h('button', { class: 'btn primary', onclick: onClose }, '닫기')),
    ],
  );
}

/* ---------------- 일시정지 ---------------- */

export function pauseScreen(o: { onResume(): void; onSettings(): void; onHelp(): void; onExit(): void }) {
  return h(
    'div',
    { class: 'scrim live', style: 'justify-content:flex-start;padding-left:clamp(24px,6vw,88px)' },
    h(
      'nav',
      { class: 'menu' },
      h('p', { class: 'kicker', style: 'margin:0 0 10px 4px' }, '일시정지'),
      h('button', { onclick: o.onResume }, '계속하기'),
      h('button', { onclick: o.onSettings }, '설정'),
      h('button', { onclick: o.onHelp }, '조작법'),
      h('button', { onclick: o.onExit }, '처음 화면으로'),
    ),
  );
}

/* ---------------- 설정 ---------------- */

export interface SettingsCtx {
  nickname: string | null;
  onChangeNickname: (() => void) | null;
  accountLine: string;
  connLine: () => string;
  onClose(): void;
}

export function settingsScreen(ctx: SettingsCtx) {
  const s = settings.value;
  const slider = (label: string, min: number, max: number, step: number, val: number, fmt: (v: number) => string, on: (v: number) => void) => {
    const out = h('span', { class: 'val' }, fmt(val));
    const input = h('input', { type: 'range', min, max, step, value: val });
    input.addEventListener('input', () => {
      const v = Number(input.value);
      out.textContent = fmt(v);
      on(v);
    });
    return h('div', { class: 'row' }, h('span', {}, label), h('span', { class: 'right' }, input, out));
  };
  const toggle = (label: string, val: boolean, on: (v: boolean) => void, disabled = false) => {
    const b = h('button', { class: `toggle${val ? ' on' : ''}`, role: 'switch', 'aria-checked': String(val), 'aria-label': label, disabled });
    b.addEventListener('click', () => {
      const v = !b.classList.contains('on');
      b.classList.toggle('on', v);
      b.setAttribute('aria-checked', String(v));
      on(v);
    });
    return h('div', { class: 'row' }, h('span', {}, label), b);
  };

  const qualities: [Quality, string][] = [['low', '낮음'], ['medium', '보통'], ['high', '높음']];
  const seg = h('div', { class: 'seg' });
  const shadowRow = toggle('그림자', s.shadows, (v) => settings.set({ shadows: v }));
  const renderQuality = () => {
    seg.replaceChildren(
      ...qualities.map(([q, label]) =>
        h('button', {
          class: settings.value.quality === q ? 'on' : '',
          onclick: () => {
            settings.set({ quality: q, shadows: q !== 'low' });
            renderQuality();
            const tg = shadowRow.querySelector('.toggle')!;
            tg.classList.toggle('on', settings.value.shadows);
          },
        }, label),
      ),
    );
  };
  renderQuality();

  const conn = h('span', { class: 'val', style: 'min-width:0' }, ctx.connLine());
  const timer = window.setInterval(() => (conn.textContent = ctx.connLine()), 1000);

  const fsBtn = h('button', { class: 'linkish' }, document.fullscreenElement ? '끄기' : '켜기');
  fsBtn.addEventListener('click', async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch {
      /* 허용 안 됨 */
    }
    fsBtn.textContent = document.fullscreenElement ? '끄기' : '켜기';
  });

  const close = () => {
    clearInterval(timer);
    ctx.onClose();
  };

  const el = sheet(
    '설정',
    null,
    [
      h(
        'div',
        { class: 'group' },
        h('h3', {}, '일반'),
        ctx.nickname !== null
          ? h('div', { class: 'row' }, h('span', {}, '닉네임'), h('span', { class: 'right' }, h('span', {}, ctx.nickname), ctx.onChangeNickname ? h('button', { class: 'linkish', onclick: ctx.onChangeNickname }, '바꾸기') : null))
          : null,
        slider('마우스 감도', 0.2, 2, 0.05, s.mouseSens, (v) => v.toFixed(2), (v) => settings.set({ mouseSens: v })),
        slider('카메라 반응', 0.2, 1, 0.05, s.cameraFollow, (v) => `${Math.round(v * 100)}%`, (v) => settings.set({ cameraFollow: v })),
        toggle('상하 반전', s.invertY, (v) => settings.set({ invertY: v })),
        h('div', { class: 'row' }, h('span', {}, '전체 화면'), fsBtn),
      ),
      h(
        'div',
        { class: 'group' },
        h('h3', {}, '그래픽'),
        h('div', { class: 'row' }, h('span', {}, '품질'), seg),
        shadowRow,
        slider('렌더링 해상도', 0.5, 1, 0.05, s.renderScale, (v) => `${Math.round(v * 100)}%`, (v) => settings.set({ renderScale: v })),
        toggle('프레임 표시', s.showFps, (v) => settings.set({ showFps: v })),
      ),
      h(
        'div',
        { class: 'group' },
        h('h3', {}, '계정과 연결'),
        h('div', { class: 'row' }, h('span', {}, '접속 상태'), conn),
        h('div', { class: 'row' }, h('span', {}, '계정'), h('span', { class: 'val', style: 'min-width:0' }, ctx.accountLine)),
        h('p', { class: 'lead', style: 'margin:6px 0 0;font-size:13px' }, '계정은 이 브라우저에 저장돼요. 브라우저 기록을 지우면 새 계정으로 시작해요.'),
      ),
      h('div', { class: 'actions' }, h('button', { class: 'btn primary', onclick: close }, '닫기')),
    ],
    true,
  );
  return { el, close };
}

/* ---------------- HUD ---------------- */

export function hud() {
  const top = h('div', { class: 'hud-top' });
  const fps = h('div', { class: 'hud-fps' });
  const hints = h(
    'div',
    { class: 'hud-hints' },
    h('span', {}, h('kbd', {}, 'WASD'), '이동'),
    h('span', {}, h('kbd', {}, 'Shift'), '달리기'),
    h('span', {}, h('kbd', {}, 'Space'), '점프'),
    h('span', {}, h('kbd', {}, 'Esc'), '메뉴'),
  );
  const click = h('div', { class: 'click-to-play' }, '클릭해서 계속');
  const el = h('div', {}, top, fps, hints, click);
  return { el, top, fps, hints, click };
}

export function toast(root: HTMLElement, text: string, ms = 2600) {
  const t = h('div', { class: 'toast', role: 'status' }, text);
  root.append(t);
  window.setTimeout(() => t.remove(), ms);
}
