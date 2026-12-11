// Nigerian phone numbers, stored as +234 followed by 10 digits
// (e.g. +2348012345678). People type them many ways — 08012345678,
// 8012345678, 2348012345678, +234 801 234 5678 — all mean the same number.

// The 10 digits after +234 (drops a leading 0 or 234), or "" while typing
export function phoneDigits(input: string): string {
  let d = input.replace(/\D/g, "");
  if (d.startsWith("234") && d.length > 10) d = d.slice(3);
  if (d.startsWith("0")) d = d.slice(1);
  return d.slice(0, 10);
}

// Full number in +234 form, or null if it isn't a Nigerian mobile number
export function normaliseNgPhone(input: string): string | null {
  const d = phoneDigits(input);
  return /^[789][01]\d{8}$/.test(d) ? `+234${d}` : null;
}

// "+2348012345678" -> "+234 801 234 5678"
export function formatNgPhone(phone: string | null | undefined): string {
  const d = phone ? phoneDigits(phone) : "";
  if (d.length !== 10) return phone || "";
  return `+234 ${d.slice(0, 3)} ${d.slice(3, 6)} ${d.slice(6)}`;
}
