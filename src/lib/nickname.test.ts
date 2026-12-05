import { describe, expect, it } from 'vitest';
import { validateNickname } from './nickname';

describe('validateNickname', () => {
  it.each(['홍길동', 'abc', 'Player1', '퀴즈왕2026', 'ab', '가나다라마바사아자차'])('"%s"는 허용', (name) => {
    expect(validateNickname(name).valid).toBe(true);
  });

  it.each([
    ['', '입력'],
    ['a', '2~10자'],
    ['가나다라마바사아자차카', '2~10자'],
    ['홍 길동', '한글, 영문, 숫자'],
    ['abc!', '한글, 영문, 숫자'],
    ['ㅋㅋㅋ', '한글, 영문, 숫자'],
    ['名前です', '한글, 영문, 숫자'],
  ])('"%s"는 거부하고 안내 문구를 준다', (name, hint) => {
    const r = validateNickname(name);
    expect(r.valid).toBe(false);
    if (!r.valid) expect(r.message).toContain(hint);
  });

  it('앞뒤 공백은 잘라 내고 검사한다', () => {
    expect(validateNickname('  홍길동 ')).toEqual({ valid: true, value: '홍길동' });
  });
});
