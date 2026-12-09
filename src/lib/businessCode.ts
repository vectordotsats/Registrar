// Business codes: lowercase letters and numbers only, max 30 chars.
// Mirrors public.business_code_base() in the database (accents removed,
// everything else dropped), e.g. "Ọ̀jà Èkó Stores" -> "ojaekostores".
export const BUSINESS_CODE_MIN = 3;
export const BUSINESS_CODE_MAX = 30;

export function normaliseBusinessCode(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "")
    .slice(0, BUSINESS_CODE_MAX);
}
