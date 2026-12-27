export interface TimeParts12 {
  hour12: number; // 1..12
  minute: number; // 0..59
  period: 'AM' | 'PM';
}

export function parse24Hour(value: string): TimeParts12 {
  const match = /^(\d{1,2}):(\d{2})$/.exec((value || '').trim());
  if (!match) return { hour12: 9, minute: 0, period: 'AM' };
  const h24 = Math.max(0, Math.min(23, Number(match[1])));
  const minute = Math.max(0, Math.min(59, Number(match[2])));
  const period: 'AM' | 'PM' = h24 >= 12 ? 'PM' : 'AM';
  const hour12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return { hour12, minute, period };
}

export function to24Hour(parts: TimeParts12): string {
  let h24 = parts.hour12 % 12;
  if (parts.period === 'PM') h24 += 12;
  return `${String(h24).padStart(2, '0')}:${String(parts.minute).padStart(2, '0')}`;
}

export function format12HourLabel(value: string, emptyLabel = 'Set time'): string {
  if (!value || !/^(\d{1,2}):(\d{2})$/.test(value.trim())) return emptyLabel;
  const { hour12, minute, period } = parse24Hour(value);
  return `${hour12}:${String(minute).padStart(2, '0')} ${period}`;
}
