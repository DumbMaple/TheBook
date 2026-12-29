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

/** Normalizes "17:30", "17:30:00", "5:30 PM", "5pm", or "9:05 am" to 24-hour "HH:MM" (or ""). */
export function normalizeDueTime(raw?: string): string {
  const s = (raw || '').trim();
  if (!s) return '';

  // Match 12-hour formats like "7pm", "7:30 pm", "12:00AM"
  const m12 = /^(\d{1,2})(?::(\d{2}))?\s*(am|pm)$/i.exec(s);
  if (m12) {
    const h = Number(m12[1]);
    const min = m12[2] !== undefined ? Number(m12[2]) : 0;
    if (h < 1 || h > 12 || min < 0 || min > 59) return '';
    const period = m12[3].toUpperCase() as 'AM' | 'PM';
    return to24Hour({ hour12: h, minute: min, period });
  }

  // Match 24-hour formats like "7:30", "19:00", "19:00:00"
  const m24 = /^(\d{1,2}):(\d{2})(?::\d{2})?$/.exec(s);
  if (m24) {
    const h = Number(m24[1]);
    const min = Number(m24[2]);
    if (h < 0 || h > 23 || min < 0 || min > 59) return '';
    return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
  }

  return '';
}
