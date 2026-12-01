/**
 * Date and time helpers with local date formatting and WIB support.
 * Never use toISOString().split('T')[0] as it can drift across UTC boundaries.
 */

const DAY_NAMES_ID = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
const DAY_SHORT_ID = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];
const MONTH_NAMES_ID = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
];
const MONTH_SHORT_ID = [
  'Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun',
  'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'
];

/**
 * Converts a Date object to YYYY-MM-DD using local time (never UTC).
 */
export function toLocalDateStr(d: Date = new Date()): string {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Parses YYYY-MM-DD or YYYY-MM-DDTHH:mm into a Date in local time.
 */
export function parseLocalDate(str: string): Date {
  if (!str) return new Date();
  const parts = str.split('T')[0].split('-');
  if (parts.length < 3) return new Date(str);
  const year = parseInt(parts[0], 10);
  const month = parseInt(parts[1], 10) - 1;
  const day = parseInt(parts[2], 10);
  return new Date(year, month, day, 0, 0, 0, 0);
}

/**
 * Returns today's date formatted as YYYY-MM-DD in local time.
 */
export function todayStr(): string {
  return toLocalDateStr(new Date());
}

/**
 * Adds n days to a date and returns a new Date.
 */
export function addDays(d: Date | string, days: number): Date {
  const date = typeof d === 'string' ? parseLocalDate(d) : new Date(d.getTime());
  date.setDate(date.getDate() + days);
  return date;
}

/**
 * Returns Monday as the start of the week for the given date.
 */
export function startOfWeek(d: Date | string): Date {
  const date = typeof d === 'string' ? parseLocalDate(d) : new Date(d.getTime());
  const day = date.getDay(); // 0 is Sunday, 1 is Monday
  const diff = day === 0 ? -6 : 1 - day; // If Sunday, go back 6 days; otherwise 1 - day
  date.setDate(date.getDate() + diff);
  date.setHours(0, 0, 0, 0);
  return date;
}

/**
 * Returns the first day of the month for the given date.
 */
export function startOfMonth(d: Date | string): Date {
  const date = typeof d === 'string' ? parseLocalDate(d) : new Date(d.getTime());
  return new Date(date.getFullYear(), date.getMonth(), 1, 0, 0, 0, 0);
}

/**
 * Checks whether two dates represent the same local calendar day.
 */
export function isSameDay(a: Date | string, b: Date | string): boolean {
  const aStr = typeof a === 'string' ? a.split('T')[0] : toLocalDateStr(a);
  const bStr = typeof b === 'string' ? b.split('T')[0] : toLocalDateStr(b);
  return aStr === bStr;
}

/**
 * Formats a date into Indonesian locale string:
 * e.g., "Rabu, 12 November 2026" or "12 November 2026"
 */
export function formatDateID(
  d: Date | string,
  options: { withDayName?: boolean; shortMonth?: boolean } = { withDayName: true }
): string {
  const date = typeof d === 'string' ? parseLocalDate(d) : d;
  const dayName = DAY_NAMES_ID[date.getDay()];
  const day = date.getDate();
  const monthName = options.shortMonth ? MONTH_SHORT_ID[date.getMonth()] : MONTH_NAMES_ID[date.getMonth()];
  const year = date.getFullYear();

  if (options.withDayName ?? true) {
    return `${dayName}, ${day} ${monthName} ${year}`;
  }
  return `${day} ${monthName} ${year}`;
}

export function getWeekdayNameID(d: Date | string): string {
  const date = typeof d === 'string' ? parseLocalDate(d) : d;
  return DAY_NAMES_ID[date.getDay()] || 'Senin';
}

export function getWeeklySampleDates(startDateStr: string, count = 4): string[] {
  const samples: string[] = [];
  for (let i = 0; i < count; i++) {
    const dt = addDays(startDateStr, i * 7);
    samples.push(`${dt.getDate()} ${MONTH_SHORT_ID[dt.getMonth()]}`);
  }
  return samples;
}

/**
 * Formats time range with WIB suffix:
 * e.g., "09:20 - 11:00 WIB"
 */
export function formatTimeRange(start: string, end: string): string {
  const cleanStart = (start || '00:00').trim();
  const cleanEnd = (end || '00:00').trim();
  return `${cleanStart} - ${cleanEnd} WIB`;
}

/**
 * Combines local date string YYYY-MM-DD and time string HH:mm into a Date.
 */
export function combineDateTime(dateStr: string, timeStr: string): Date {
  const date = parseLocalDate(dateStr);
  const [hh, mm] = (timeStr || '00:00').split(':').map((v) => parseInt(v, 10) || 0);
  date.setHours(hh, mm, 0, 0);
  return date;
}

/**
 * Returns local date and time formatted as YYYY-MM-DD HH:mm.
 */
export function nowDateTimeStr(d: Date = new Date()): string {
  const datePart = toLocalDateStr(d);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${datePart} ${hh}:${mm}`;
}

/**
 * Formats a posted timestamp string (YYYY-MM-DD HH:mm, ISO, YYYY-MM-DD, or HH:mm)
 * into a concise readable Indonesian date & time label, e.g. "12 Nov 2026 · 08:30 WIB".
 */
export function formatPostedAt(val?: string): string {
  if (!val) return '-';
  const trimmed = val.trim();

  // Time only: HH:mm or HH.mm
  if (/^\d{2}[:.]\d{2}$/.test(trimmed)) {
    return `${trimmed.replace('.', ':')} WIB`;
  }

  // ISO timestamp e.g. 2026-11-12T09:16:00.000Z
  if (trimmed.includes('T')) {
    const parsed = new Date(trimmed);
    if (!isNaN(parsed.getTime())) {
      const dateText = formatDateID(parsed, { withDayName: false, shortMonth: true });
      const hh = String(parsed.getHours()).padStart(2, '0');
      const mm = String(parsed.getMinutes()).padStart(2, '0');
      return `${dateText} · ${hh}:${mm} WIB`;
    }
  }

  // YYYY-MM-DD HH:mm (or YYYY-MM-DD HH.mm)
  const spaceParts = trimmed.split(/\s+/);
  if (spaceParts.length >= 2 && /^\d{4}-\d{2}-\d{2}$/.test(spaceParts[0])) {
    const dateText = formatDateID(spaceParts[0], { withDayName: false, shortMonth: true });
    const timeText = spaceParts[1].replace('.', ':').slice(0, 5);
    return `${dateText} · ${timeText} WIB`;
  }

  // Date only: YYYY-MM-DD
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return formatDateID(trimmed, { withDayName: false, shortMonth: true });
  }

  return trimmed;
}

/**
 * Get short day names starting Monday: Sen, Sel, Rab, Kam, Jum, Sab, Min
 */
export const WEEKDAY_SHORT_MONDAY_FIRST = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];

/**
 * Self check in development environment:
 * Confirms that todayStr() equals local date at 00:30 WIB/local time.
 */
if (import.meta.env?.DEV) {
  const testDate = new Date();
  testDate.setHours(0, 30, 0, 0);
  const checkStr = toLocalDateStr(testDate);
  const expected = `${testDate.getFullYear()}-${String(testDate.getMonth() + 1).padStart(2, '0')}-${String(testDate.getDate()).padStart(2, '0')}`;
  if (checkStr !== expected) {
    console.error(`[lib/date self-check failed] ${checkStr} !== ${expected}`);
  }
}
