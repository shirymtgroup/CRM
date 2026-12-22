import { describe, expect, it } from 'vitest';
import { calendarFile, googleCalendarLink, type CalendarMeeting } from './calendarFile.ts';

const LINK = 'https://crm.example/meetings?meeting=40';
const NOW = new Date('2026-12-10T09:00:00Z');
const MEETING: CalendarMeeting = {
  id: 40, title: 'First call; terms, prices', scheduled_at: '2026-12-11T10:00:00+02:00', duration_minutes: 45, location: 'Their office, Pune', attendees: 'Noa Levi, Shir',
  status: 'scheduled', company: { name: 'AquaPure Systems' }, lead: { business_need: 'A distributor in India' },
};
/** The file with its folded lines joined again, as a calendar reads it. */
const linesOf = (file: string) => file.replace(/\r\n /g, '').split('\r\n');

describe('calendarFile', () => {
  it('writes one event in UTC, with escaped text and a stable id', () => {
    const lines = linesOf(calendarFile(MEETING, LINK, NOW));
    expect(lines[0]).toBe('BEGIN:VCALENDAR');
    expect(lines.slice(-3)).toEqual(['END:VEVENT', 'END:VCALENDAR', '']);
    expect(lines).toEqual(expect.arrayContaining([
      'UID:meeting-40@ymt-crm', 'DTSTAMP:20261210T090000Z', 'DTSTART:20261211T080000Z', 'DTEND:20261211T084500Z',
      'SUMMARY:First call\\; terms\\, prices – AquaPure Systems', 'LOCATION:Their office\\, Pune',
      `DESCRIPTION:A distributor in India\\nNoa Levi\\, Shir\\n${LINK}`, 'STATUS:CONFIRMED',
    ]));
  });

  it('keeps every line within 75 bytes without cutting a Hebrew letter', () => {
    const title = 'פגישת היכרות עם הנהלת החברה בנושא הפצה בהודו ובדיקת התאמה לשוק המקומי 🤝 '.repeat(2).trim();
    const file = calendarFile({ ...MEETING, title }, LINK, NOW);
    for (const line of file.split('\r\n')) expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
    expect(file).not.toContain('\ufffd');
    expect(linesOf(file)).toContain(`SUMMARY:${title} – AquaPure Systems`);
  });

  it('leaves out what the meeting does not have, and marks a cancelled one', () => {
    const lines = linesOf(calendarFile({ ...MEETING, location: null, company: null, lead: null, attendees: null, status: 'cancelled' }, LINK, NOW));
    expect(lines.some((line) => line.startsWith('LOCATION'))).toBe(false);
    expect(lines).toEqual(expect.arrayContaining([`DESCRIPTION:${LINK}`, 'SUMMARY:First call\\; terms\\, prices', 'STATUS:CANCELLED']));
  });
});

describe('googleCalendarLink', () => {
  it('opens a new event with the fields filled in', () => {
    const url = new URL(googleCalendarLink(MEETING, LINK));
    expect(url.origin + url.pathname).toBe('https://calendar.google.com/calendar/render');
    expect(Object.fromEntries(url.searchParams)).toEqual({
      action: 'TEMPLATE', text: 'First call; terms, prices – AquaPure Systems', dates: '20261211T080000Z/20261211T084500Z',
      details: `A distributor in India\nNoa Levi, Shir\n${LINK}`, location: 'Their office, Pune',
    });
  });
});
