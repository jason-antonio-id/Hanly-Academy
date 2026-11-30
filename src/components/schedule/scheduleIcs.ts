import { AgendaEntity } from '../../store/db';
import { SCHEDULE_MONTH_NAMES } from './scheduleConstants';

export function exportAgendasToICS(
  list: AgendaEntity[],
  month: number,
  year: number
): boolean {
  if (list.length === 0) return false;

  const pad = (n: number) => String(n).padStart(2, '0');
  const escapeICS = (str: string) =>
    (str || '').replace(/[\\;,\n]/g, (match) => (match === '\n' ? '\\n' : `\\${match}`));

  const now = new Date();
  const nowICS = `${now.getUTCFullYear()}${pad(now.getUTCMonth() + 1)}${pad(
    now.getUTCDate()
  )}T${pad(now.getUTCHours())}${pad(now.getUTCMinutes())}${pad(now.getUTCSeconds())}Z`;

  const ics = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Hanly Academy//Jadwal Perkuliahan//ID',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'X-WR-CALNAME:Jadwal Hanly Academy',
  ];

  list.forEach((a) => {
    const [startH, startM] = (a.start || '09:00').split(':').map(Number);
    const [endH, endM] = (a.end || '11:00').split(':').map(Number);
    const dParts = a.date.split('-').map(Number);

    const startDateStr = `${dParts[0]}${pad(dParts[1])}${pad(dParts[2])}T${pad(startH)}${pad(
      startM
    )}00`;
    const endDateStr = `${dParts[0]}${pad(dParts[1])}${pad(dParts[2])}T${pad(endH)}${pad(
      endM
    )}00`;

    ics.push(
      'BEGIN:VEVENT',
      `UID:${a.id}@hanly.ac.id`,
      `DTSTAMP:${nowICS}`,
      `DTSTART:${startDateStr}`,
      `DTEND:${endDateStr}`,
      `SUMMARY:${escapeICS(a.title)}`,
      `DESCRIPTION:${escapeICS(`${a.topic || ''}\n${a.notes || ''}`)}`,
      `LOCATION:${escapeICS(a.meetingLink || 'Online Classroom')}`,
      'STATUS:CONFIRMED',
      'END:VEVENT'
    );
  });

  ics.push('END:VCALENDAR');
  const blob = new Blob([ics.join('\r\n')], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `Hanly_Jadwal_${SCHEDULE_MONTH_NAMES[month]}_${year}.ics`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
  return true;
}
