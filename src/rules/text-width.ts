/** Chinese, Japanese and Korean signs, the wide forms of others, and small pictures. */
const WIDE_SIGN =
  /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Emoji_Presentation}\u3000-\u303f\uff01-\uff60]/u;

/** About how many digits side by side are as wide as this text. */
export const widthInDigits = (text: string): number =>
  [...text].reduce((width, sign) => width + (WIDE_SIGN.test(sign) ? 2 : 1), 0);
