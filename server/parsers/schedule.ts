import type { LessonType, ScheduleEvent, TeachingWeek } from '../../shared/types.js';
import {
  cellAt,
  loadHtml,
  norm,
  paramFromUrl,
  parseCzechDate,
  parseDotTime,
  readTables,
} from './html.js';

function classifyAction(action: string): LessonType {
  const a = action.toLowerCase();
  if (a.includes('přednášk') || a.includes('prednask')) return 'lecture';
  if (a.includes('cvičen') || a.includes('cvicen') || a.includes('semin')) return 'seminar';
  if (a.includes('zkouš') || a.includes('zkous') || a.includes('zápočet') || a.includes('test')) {
    return 'exam';
  }
  return 'other';
}

function dayOfWeekFromIso(iso: string): number {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const jsDay = dt.getUTCDay(); // 0=Sun..6=Sat
  return jsDay === 0 ? 7 : jsDay;
}

/**
 * Parses `/auth/katalog/rozvrhy_view.pl?...;format=list;typ_vypisu=konani;lang=cz`
 */
export function parseScheduleList(html: string): {
  validRange: string;
  lastModified: string;
  events: ScheduleEvent[];
} {
  const $ = loadHtml(html);
  const pageText = norm($.root().text());
  const validMatch = pageText.match(/Platnost:\s*([0-9.\s]+-\s*[0-9.\s]+)/i);
  const modMatch = pageText.match(/Poslední změna:\s*([0-9.\s:]+)/i);

  const tables = readTables($);
  const tbl = tables.find(
    (t) => t.col('Den') >= 0 && t.col('Od') >= 0 && t.col('Do') >= 0 && t.col('Předmět') >= 0
  );

  const events: ScheduleEvent[] = [];
  if (!tbl) {
    return {
      validRange: validMatch ? norm(validMatch[1]) : '',
      lastModified: modMatch ? norm(modMatch[1]) : '',
      events,
    };
  }

  const colDen = tbl.col('Den');
  const colOd = tbl.col('Od');
  const colDo = tbl.col('Do');
  const colPredmet = tbl.col('Předmět');
  const colKod = tbl.col('Kód');
  const colFak = tbl.colMatching(/^Fak/i);
  const colAkce = tbl.col('Akce');
  const colMistnost = tbl.col('Místnost');
  const colVyuc = tbl.col('Vyučující');
  const colOmezeni = tbl.col('Omezení');
  const colKapacita = tbl.col('Kapacita');

  let idx = 0;
  for (const row of tbl.rows) {
    const denText = norm(cellAt(row, colDen)?.text());
    const date = parseCzechDate(denText);
    if (!date) continue;

    const startTime = parseDotTime(cellAt(row, colOd)?.text());
    const endTime = parseDotTime(cellAt(row, colDo)?.text());
    if (!startTime || !endTime) continue;

    const subjectCell = cellAt(row, colPredmet);
    const subjectLink = subjectCell?.find('a[href*="syllabus.pl"]').first();
    const subjectId = paramFromUrl(subjectLink?.attr('href'), 'predmet');
    const subjectName = norm(subjectLink?.text()) || norm(subjectCell?.clone().find('sup').remove().end().text());
    const subjectCode = norm(cellAt(row, colKod)?.text());
    const faculty = norm(cellAt(row, colFak)?.text());
    const actionLabel = norm(cellAt(row, colAkce)?.text()) || 'Výuka';

    const roomCell = cellAt(row, colMistnost);
    const roomLink = roomCell?.find('a').first();
    const room = norm(roomCell?.text());
    const roomId = paramFromUrl(roomLink?.attr('href'), 'zobrazit_mistnost');

    const teacherCell = cellAt(row, colVyuc);
    const teacherLink = teacherCell?.find('a').first();
    const teacher = norm(teacherCell?.text());
    const teacherId = paramFromUrl(teacherLink?.attr('href'), 'id');

    const restriction = norm(cellAt(row, colOmezeni)?.text());
    const capacity = norm(cellAt(row, colKapacita)?.text());

    events.push({
      id: `${date}_${startTime}_${subjectCode || subjectName}_${idx++}`,
      date,
      dayOfWeek: dayOfWeekFromIso(date),
      startTime,
      endTime,
      subjectId,
      subjectCode,
      subjectName,
      faculty,
      actionLabel,
      type: classifyAction(actionLabel),
      room,
      roomId,
      teacher,
      teacherId,
      restriction,
      capacity,
      notes: [],
    });
  }

  events.sort((a, b) =>
    a.date !== b.date ? a.date.localeCompare(b.date) : a.startTime.localeCompare(b.startTime)
  );

  return {
    validRange: validMatch ? norm(validMatch[1]) : '',
    lastModified: modMatch ? norm(modMatch[1]) : '',
    events,
  };
}

/**
 * Parses `/auth/ca/prehled_tydnu.pl?lang=cz`
 */
export function parseTeachingWeeks(html: string): { periodLabel: string; weeks: TeachingWeek[] } {
  const $ = loadHtml(html);
  const cleanRoot = ($('#stranka').length ? $('#stranka') : $('body')).clone();
  cleanRoot.find('script, style, table, nav').remove();
  const text = norm(cleanRoot.text());
  const obdobiMatch = text.match(/Období:\s*([^<\n]{3,80}?)(?:\s+(?:Zobrazit|Tisk|Nápověda)|$)/i);
  const periodLabel = obdobiMatch ? norm(obdobiMatch[1]) : '';

  const tables = readTables($);
  const tbl = tables.find(
    (t) => t.colMatching(/Číslo týdne/i) >= 0 && t.col('Od') >= 0 && t.col('Do') >= 0
  );

  const weeks: TeachingWeek[] = [];
  if (!tbl) return { periodLabel, weeks };

  const colNum = tbl.colMatching(/Číslo týdne/i);
  const colOd = tbl.col('Od');
  const colDo = tbl.col('Do');
  const colCal = tbl.colMatching(/Kalendářní/i);

  for (const row of tbl.rows) {
    const label = norm(cellAt(row, colNum)?.text());
    const numMatch = label.match(/(\d+)/);
    const from = parseCzechDate(cellAt(row, colOd)?.text());
    const to = parseCzechDate(cellAt(row, colDo)?.text());
    const calText = norm(cellAt(row, colCal)?.text()).toLowerCase();

    if (!numMatch || !from || !to) continue;
    const parity = calText.includes('lich') ? 'odd' : calText.includes('sud') ? 'even' : 'unknown';

    weeks.push({
      weekNumber: Number(numMatch[1]),
      from,
      to,
      parity,
      label,
    });
  }

  return { periodLabel, weeks };
}

/**
 * Generates an RFC 5545 .ics calendar file from schedule events.
 */
export function generateScheduleIcs(events: ScheduleEvent[], calendarName = 'Rozvrh MENDELU'): string {
  const esc = (s: string) =>
    s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//mendelu-reis//IS MENDELU Wrapper//CS',
    'CALSCALE:GREGORIAN',
    `X-WR-CALNAME:${esc(calendarName)}`,
    'X-WR-TIMEZONE:Europe/Prague',
  ];

  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
  for (const ev of events) {
    const ymd = ev.date.replace(/-/g, '');
    const st = ev.startTime.replace(':', '') + '00';
    const et = ev.endTime.replace(':', '') + '00';
    const summary = `${ev.subjectCode ? `[${ev.subjectCode}] ` : ''}${ev.subjectName} (${ev.actionLabel})`;
    const descParts = [
      ev.teacher ? `Vyučující: ${ev.teacher}` : '',
      ev.restriction ? `Skupina: ${ev.restriction}` : '',
      ...ev.notes,
    ].filter(Boolean);

    lines.push(
      'BEGIN:VEVENT',
      `UID:${ev.id.replace(/[^a-zA-Z0-9_.-]/g, '_')}@mendelu-reis`,
      `DTSTAMP:${stamp}`,
      `DTSTART;TZID=Europe/Prague:${ymd}T${st}`,
      `DTEND;TZID=Europe/Prague:${ymd}T${et}`,
      `SUMMARY:${esc(summary)}`,
      ...(ev.room ? [`LOCATION:${esc(ev.room)}`] : []),
      ...(descParts.length ? [`DESCRIPTION:${esc(descParts.join('\n'))}`] : []),
      'END:VEVENT'
    );
  }
  lines.push('END:VCALENDAR');
  return lines.join('\r\n') + '\r\n';
}
