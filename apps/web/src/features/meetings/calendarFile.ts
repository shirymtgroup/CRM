// A meeting for the person's own calendar: a file any calendar opens (iCalendar, RFC 5545), or a link that opens
// Google Calendar with the fields filled in. Nothing is sent by the CRM; the person saves it there.

import { endOf, type MeetingItem } from './api.ts';

const LINE_BYTES = 75;

export type CalendarMeeting = Pick<MeetingItem, 'id' | 'title' | 'scheduled_at' | 'duration_minutes' | 'location' | 'attendees' | 'status'> & {
  company: { name: string } | null;
  lead: { business_need: string } | null;
};

/** 20261214T090000Z */
function utcStamp(at: Date): string {
  return `${at.toISOString().slice(0, 19).replace(/[-:]/g, '')}Z`;
}

function escapeText(text: string): string {
  return text.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
}

/** Lines longer than 75 bytes go on in the next line after a space, never in the middle of a letter. */
function fold(line: string): string {
  const encoder = new TextEncoder();
  const parts: string[] = [];
  let part = '';
  let bytes = 0;
  for (const letter of line) {
    const size = encoder.encode(letter).length;
    // The space at the start of a continuation counts too.
    if (bytes + size > LINE_BYTES - (parts.length > 0 ? 1 : 0)) {
      parts.push(part);
      part = '';
      bytes = 0;
    }
    part += letter;
    bytes += size;
  }
  return [...parts, part].join('\r\n ');
}

/** The name in the calendar: the purpose, and the company it is with. */
function eventName(meeting: CalendarMeeting): string {
  return meeting.company ? `${meeting.title} – ${meeting.company.name}` : meeting.title;
}

function eventNotes(meeting: CalendarMeeting, link: string): string {
  return [meeting.lead?.business_need, meeting.attendees, link].filter(Boolean).join('\n');
}

/** The meeting as an .ics file. `link` is its address in the CRM. Its id is stable, so opening it again updates the event. */
export function calendarFile(meeting: CalendarMeeting, link: string, now: Date = new Date()): string {
  const lines = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//YMT CRM//Meetings//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:meeting-${meeting.id}@ymt-crm`,
    `DTSTAMP:${utcStamp(now)}`,
    `DTSTART:${utcStamp(new Date(meeting.scheduled_at))}`,
    `DTEND:${utcStamp(endOf(meeting))}`,
    `SUMMARY:${escapeText(eventName(meeting))}`,
    ...(meeting.location ? [`LOCATION:${escapeText(meeting.location)}`] : []),
    `DESCRIPTION:${escapeText(eventNotes(meeting, link))}`,
    `URL:${link}`,
    `STATUS:${meeting.status === 'cancelled' ? 'CANCELLED' : 'CONFIRMED'}`,
    'END:VEVENT', 'END:VCALENDAR',
  ];
  return `${lines.map(fold).join('\r\n')}\r\n`;
}

/** Google Calendar's "new event" page with the meeting filled in. */
export function googleCalendarLink(meeting: CalendarMeeting, link: string): string {
  const url = new URL('https://calendar.google.com/calendar/render');
  url.search = new URLSearchParams({
    action: 'TEMPLATE',
    text: eventName(meeting),
    dates: `${utcStamp(new Date(meeting.scheduled_at))}/${utcStamp(endOf(meeting))}`,
    details: eventNotes(meeting, link),
    ...(meeting.location ? { location: meeting.location } : {}),
  }).toString();
  return url.toString();
}
