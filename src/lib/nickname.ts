export const NICKNAME_MIN = 2;
export const NICKNAME_MAX = 10;

const ALLOWED = /^[가-힣a-zA-Z0-9]+$/;

export type NicknameResult = { valid: true; value: string } | { valid: false; message: string };

/** 2~10자, 한글(완성형)·영문·숫자만 허용. 앞뒤 공백은 잘라 낸 뒤 검사한다. (F-2) */
export function validateNickname(input: string): NicknameResult {
  const value = input.trim();
  if (value.length === 0) {
    return { valid: false, message: '닉네임을 입력해 주세요.' };
  }
  if (!ALLOWED.test(value)) {
    return { valid: false, message: '한글, 영문, 숫자만 쓸 수 있어요. (공백·특수문자 불가)' };
  }
  if (value.length < NICKNAME_MIN || value.length > NICKNAME_MAX) {
    return { valid: false, message: `닉네임은 ${NICKNAME_MIN}~${NICKNAME_MAX}자로 입력해 주세요.` };
  }
  return { valid: true, value };
}
