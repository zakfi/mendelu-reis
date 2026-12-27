import type {
  ExamClassmate,
  ExamDetail,
  ExamHistoryItem,
  ExamSection,
  ExamTerm,
  ExamTermType,
  OneClickLink,
  SubjectWithoutTerm,
} from '../../shared/types.js';
import { IS_ORIGIN } from '../isClient.js';
import {
  cellAt,
  iconSysIds,
  loadHtml,
  multilineText,
  norm,
  paramFromUrl,
  parseCzechDateTime,
  readTables,
  resolveIsUrl,
} from './html.js';

const BASE = '/auth/student/terminy_seznam.pl';

export function validateOneClickUrl(rawHref: string | null | undefined, expectedTermId: string): OneClickLink | null {
  const full = resolveIsUrl(rawHref, BASE);
  if (!full) return null;
  if (!full.startsWith(`${IS_ORIGIN}${BASE}`)) return null;
  const termParam = paramFromUrl(full, 'termin');
  if (!termParam || termParam !== expectedTermId) return null;

  if (/[?;&]prihlasit_ihned=1(?:[;&]|$)/.test(full)) {
    return { action: 'register', url: full };
  }
  if (/[?;&]odhlasit_ihned=1(?:[;&]|$)/.test(full)) {
    return { action: 'unregister', url: full };
  }
  return null;
}

function parseTermType(sysIds: string[]): { type: ExamTermType; label: string } {
  if (sysIds.includes('termin-radny')) return { type: 'regular', label: 'Řádný' };
  if (sysIds.includes('termin-opravny-1')) return { type: 'resit1', label: '1. opravný' };
  if (sysIds.includes('termin-opravny-2')) return { type: 'resit2', label: '2. opravný' };
  if (sysIds.includes('termin-povinny')) return { type: 'mandatory', label: 'Povinný' };
  return { type: 'other', label: 'Termín' };
}

function parseCapacity(raw: string): { registered: number | null; capacity: number | null } {
  const m = norm(raw).match(/(\d+)\s*\/\s*(\d+)/);
  if (!m) return { registered: null, capacity: null };
  return { registered: Number(m[1]), capacity: Number(m[2]) };
}

function detectSectionHeading($: ReturnType<typeof loadHtml>, tableEl: ReturnType<typeof loadHtml>['prototype']): ExamSection | null {
  // Walk backwards through previous siblings (and parent's previous siblings) to find IS heading text
  let cur = tableEl.prev();
  let steps = 0;
  while (cur.length && steps < 8) {
    const t = norm(cur.text()).toLowerCase();
    if (t.includes('kde jsem přihlášen')) return 'registered';
    if (t.includes('kam se mohu přihlásit')) return 'available';
    if (t.includes('kam se přihlásit nemohu')) return 'blocked';
    cur = cur.prev();
    steps++;
  }
  // Fallback: check table's own columns
  return null;
}

/**
 * Parses `/auth/student/terminy_seznam.pl?zalozka=1;lang=cz`
 */
export function parseExamListTab1(
  html: string,
  studiumId: string,
  obdobiId: string
): { registered: ExamTerm[]; available: ExamTerm[]; blocked: ExamTerm[] } {
  const $ = loadHtml(html);
  const tables = readTables($);

  const registered: ExamTerm[] = [];
  const available: ExamTerm[] = [];
  const blocked: ExamTerm[] = [];

  for (const tbl of tables) {
    if (tbl.col('Předmět') < 0 || tbl.colMatching(/Datum/i) < 0) continue;

    let section = detectSectionHeading($, tbl.el);
    if (!section) {
      if (tbl.col('Odhlásit') >= 0) section = 'registered';
      else if (tbl.col('Přihlásit') >= 0) section = 'available';
      else section = 'blocked';
    }

    const colKod = tbl.col('Kód');
    const colPredmet = tbl.col('Předmět');
    const colObdobi = tbl.col('Období');
    const colDatum = tbl.colMatching(/Datum/i);
    const colKde = tbl.col('Kde');
    const colDruh = tbl.colMatching(/Druh/i);
    const colVypsal = tbl.col('Vypsal');
    const colPrihlaseno = tbl.colMatching(/Přihlášeno/i);
    const colTyp = tbl.colMatching(/Typ termínu/i);
    const colDates = tbl.colMatching(/Přihlašování/i);
    const colStav = tbl.col('Stav');

    for (const row of tbl.rows) {
      // Discover term ID from any link in the row
      let termId = '';
      row.find('a[href*="termin="]').each((_, a) => {
        const id = paramFromUrl($(a).attr('href'), 'termin');
        if (id && !termId) termId = id;
      });
      if (!termId) continue;

      const subjectCell = cellAt(row, colPredmet);
      const subjectLink = subjectCell?.find('a').first();
      const subjectId = paramFromUrl(subjectLink?.attr('href'), 'predmet');
      const subject = norm(subjectCell?.text());
      const code = norm(cellAt(row, colKod)?.text());
      const period = norm(cellAt(row, colObdobi)?.text());
      const dateRaw = norm(cellAt(row, colDatum)?.text());
      const startIso = parseCzechDateTime(dateRaw);

      const roomCell = cellAt(row, colKde);
      const room = norm(roomCell?.text());
      const roomId = paramFromUrl(roomCell?.find('a').attr('href'), 'zobrazit_mistnost');

      const kind = formatGluedParens(norm(cellAt(row, colDruh)?.text()));
      const teacherCell = cellAt(row, colVyucOrFallback(colVypsal));
      const teacher = norm(teacherCell?.text());
      const teacherId = paramFromUrl(teacherCell?.find('a').attr('href'), 'id');

      const capacityRaw = norm(cellAt(row, colPrihlaseno)?.text());
      const { registered: registeredCount, capacity } = parseCapacity(capacityRaw);

      const typeCell = cellAt(row, colTyp);
      const { type: termType, label: termTypeLabel } = parseTermType(
        typeCell ? iconSysIds(typeCell) : []
      );

      const datesCell = cellAt(row, colDates);
      const dateLines = datesCell ? multilineText($, datesCell).split('\n') : [];
      const regFrom = dateLines[0] ?? '';
      const regTo = dateLines[1] ?? '';
      const unregTo = dateLines[2] ?? '';

      const rowSysIds = iconSysIds(row);
      const stavSysIds = colStav >= 0 ? iconSysIds(cellAt(row, colStav)!) : rowSysIds;
      const clash = stavSysIds.includes('termin-nevhodny');
      const waitingAnchor = row.find('a[href*="aktivace=1"]').first();
      const waitingListUrl = resolveIsUrl(waitingAnchor.attr('href'), BASE);
      const waitingList = rowSysIds.includes('cekarna') || Boolean(waitingListUrl);
      const completed = rowSysIds.includes('termin-absolvovany');

      const hasInfo = row.find('a[href*="terminy_info.pl"]').length > 0;
      const hasReason = row.find('a[href*="zobraz_duvod=1"]').length > 0;

      // Find validated one-click link
      let oneClick: OneClickLink | null = null;
      row.find('a[href*="prihlasit_ihned=1"], a[href*="odhlasit_ihned=1"]').each((_, a) => {
        const validated = validateOneClickUrl($(a).attr('href'), termId);
        if (validated && !oneClick) oneClick = validated;
      });

      const queryParts = [`termin=${encodeURIComponent(termId)}`];
      if (studiumId) queryParts.push(`studium=${encodeURIComponent(studiumId)}`);
      if (obdobiId) queryParts.push(`obdobi=${encodeURIComponent(obdobiId)}`);
      queryParts.push('lang=cz');
      const isAppUrl = `${IS_ORIGIN}/auth/student/terminy_prihlaseni.pl?${queryParts.join(';')}`;

      const term: ExamTerm = {
        id: termId,
        section,
        code,
        subject,
        subjectId,
        period,
        dateRaw,
        startIso,
        room,
        roomId,
        kind,
        teacher,
        teacherId,
        registeredCount,
        capacity,
        capacityRaw,
        termType,
        termTypeLabel,
        regFrom,
        regTo,
        unregTo,
        clash,
        waitingList,
        waitingListUrl,
        completed,
        hasInfo,
        hasReason,
        oneClick,
        isAppUrl,
      };

      if (section === 'registered') registered.push(term);
      else if (section === 'available') available.push(term);
      else blocked.push(term);
    }
  }

  return { registered, available, blocked };
}

function colVyucOrFallback(colVypsal: number): number {
  return colVypsal;
}

/** Parses `/auth/student/terminy_seznam.pl?zalozka=2;lang=cz` (history) */
export function parseExamHistoryTab2(html: string): ExamHistoryItem[] {
  const $ = loadHtml(html);
  const tables = readTables($);
  const tbl = tables.find((t) => t.col('Předmět') >= 0 && t.colMatching(/Datum/i) >= 0);
  if (!tbl) return [];

  const colKod = tbl.col('Kód');
  const colPredmet = tbl.col('Předmět');
  const colDatum = tbl.colMatching(/Datum/i);
  const colDruh = tbl.colMatching(/Druh/i);
  const colVypsal = tbl.col('Vypsal');
  const colKde = tbl.col('Kde');
  const colVysledek = tbl.colMatching(/Výsledek|Hodnocení|Stav/i);
  const colZuc = tbl.colMatching(/^Zúč/i);

  const items: ExamHistoryItem[] = [];
  for (const row of tbl.rows) {
    const subject = norm(cellAt(row, colPredmet)?.text());
    if (!subject) continue;

    let result = norm(cellAt(row, colVysledek)?.text());
    if (!result && colZuc >= 0) {
      const zucCell = cellAt(row, colZuc);
      const iconEl = zucCell?.find('[aria-label], [title], [data-sysid]').first();
      result = norm(iconEl?.attr('aria-label') || iconEl?.attr('title') || zucCell?.text());
    }

    items.push({
      code: norm(cellAt(row, colKod)?.text()),
      subject,
      dateRaw: norm(cellAt(row, colDatum)?.text()),
      kind: formatGluedParens(norm(cellAt(row, colDruh)?.text())),
      teacher: norm(cellAt(row, colVypsal)?.text()),
      room: norm(cellAt(row, colKde)?.text()),
      result,
    });
  }
  return items;
}

/** Parses `/auth/student/terminy_seznam.pl?zalozka=3;lang=cz` (subjects without terms) */
export function parseSubjectsWithoutTermsTab3(html: string): SubjectWithoutTerm[] {
  const $ = loadHtml(html);
  const tables = readTables($);
  const tbl = tables.find((t) => t.col('Předmět') >= 0);
  if (!tbl) return [];

  const colKod = tbl.col('Kód');
  const colPredmet = tbl.col('Předmět');
  const colUkonceni = tbl.colMatching(/Ukončení|Způsob|Garant/i);

  const items: SubjectWithoutTerm[] = [];
  for (const row of tbl.rows) {
    const cell = cellAt(row, colPredmet);
    const subject = norm(cell?.text());
    if (!subject) continue;
    items.push({
      code: norm(cellAt(row, colKod)?.text()),
      subject,
      subjectId: paramFromUrl(cell?.find('a').attr('href'), 'predmet'),
      completion: norm(cellAt(row, colUkonceni)?.text()),
    });
  }
  return items;
}

function formatGluedParens(s: string): string {
  return s.replace(/([^\s(])\(/g, '$1 (');
}

function cleanIsPlaceholder(val: string): string {
  const trimmed = val.trim();
  if (
    !trimmed ||
    /^--\s*(?:nezadáno|obsah této položky nebyl definován)\s*--$/i.test(trimmed) ||
    /^není zadán[ao]?$/i.test(trimmed)
  ) {
    return '';
  }
  return trimmed;
}

/** Parses `/auth/student/terminy_info.pl?termin=<ID>;lang=cz` */
export function parseExamDetail(html: string, id: string): ExamDetail {
  const $ = loadHtml(html);
  const kv: Record<string, string> = {};

  $('table tr').each((_, tr) => {
    const cells = $(tr).children('td, th');
    if (cells.length >= 2) {
      const k = norm(cells.eq(0).text()).replace(/:$/, '').toLowerCase();
      const v = cleanIsPlaceholder(multilineText($, cells.eq(1)));
      if (k && v && !kv[k]) kv[k] = v;
    }
  });

  const pick = (...patterns: RegExp[]) => {
    for (const p of patterns) {
      const hit = Object.entries(kv).find(([k]) => p.test(k));
      if (hit) return hit[1];
    }
    return '';
  };

  const druh = pick(/^druh termínu$|^druh/i);
  const forma = pick(/^forma termínu$|^forma$/i);
  const kind = druh && forma ? `${druh} (${forma})` : druh || forma;

  const regCount = pick(/^právě přihlášeno/i);
  const maxCap = pick(/^kapacita termínu$|^kapacita/i);
  const capacity =
    regCount && maxCap && !maxCap.includes('/')
      ? `${regCount}/${maxCap}`
      : pick(/^kapacita|přihlášeno|počet/i);

  const reqParts: string[] = [];
  const explicitReq = pick(/podmínk|požadavk/i);
  if (explicitReq) reqParts.push(explicitReq);
  const creditReq = pick(/^požadován zápočet/i);
  if (creditReq && /^ano$/i.test(creditReq)) reqParts.push('Požadován zápočet');
  const groupReq = pick(/^skupina studentů/i);
  if (groupReq && !/^všechny skupiny$/i.test(groupReq)) reqParts.push(`Skupina: ${groupReq}`);

  return {
    id,
    subject: pick(/^termín pro předmět|^předmět/i),
    date: pick(/^termín vypisován na|^datum|^kdy/i),
    duration: pick(/délka|trvání/i),
    room: pick(/^místo konání|^místnost|^kde/i),
    teacher: pick(/vypsal|vyučující|zkoušející/i),
    kind,
    note: pick(/^poznámka|^popis|^informace/i),
    capacity,
    requirements: reqParts.join('\n'),
  };
}

/** Parses why a student cannot register (`zobraz_duvod=1`) */
export function parseExamBlockReasons(html: string): string[] {
  const $ = loadHtml(html);
  const reasons: string[] = [];

  // Primary IS layout: <table><tr><td><b>Důvod: </b></td><td>line 1<br>line 2</td></tr></table>
  $('table tr').each((_, tr) => {
    const cells = $(tr).children('td, th');
    if (cells.length >= 2 && /^důvod\s*:?$/i.test(norm(cells.eq(0).text()))) {
      const text = multilineText($, cells.eq(1));
      for (const line of text.split('\n')) {
        const clean = norm(line);
        if (clean && !reasons.includes(clean)) reasons.push(clean);
      }
    }
  });

  if (reasons.length > 0) return reasons.slice(0, 6);

  // Fallback for alternative message box layouts
  $('div.uis_msg, ul li, p').each((_, el) => {
    const t = norm($(el).text());
    if (
      t.length > 8 &&
      t.length < 300 &&
      /nelze|nemůže|nesplňuj|kapacit|termín|přihlás|odhlás|koliz|zapsán|uzavřen|vyprš|obsazen/i.test(t)
    ) {
      if (!reasons.includes(t)) reasons.push(t);
    }
  });
  return reasons.slice(0, 6);
}

/**
 * Parses `/auth/student/terminy_info.pl?termin={X};studium={T};obdobi={O};spoluzaci=1;lang=cz`
 */
export function parseExamClassmates(html: string): ExamClassmate[] {
  const $ = loadHtml(html);
  const out: ExamClassmate[] = [];
  const seen = new Set<string>();

  for (const tbl of readTables($)) {
    const colName = tbl.colMatching(/Jméno|Student|Osoba|Příjmení/i);
    if (colName < 0) continue;
    const colStudy = tbl.colMatching(/Studium|Fakulta|Program|Obor/i);
    const colDate = tbl.colMatching(/Přihlášen|Datum|Čas|Kdy/i);

    for (const row of tbl.rows) {
      const nameCell = cellAt(row, colName);
      const name = norm(nameCell?.text());
      if (!name) continue;
      const id = paramFromUrl(row.find('a[href*="clovek.pl"]').first().attr('href'), 'id');
      const key = id || name;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({
        id,
        name,
        study: norm(cellAt(row, colStudy)?.text()),
        registeredAt: norm(cellAt(row, colDate)?.text()),
      });
    }
  }

  // Fallback if table has no standard headers
  if (out.length === 0) {
    $('#stranka a[href*="clovek.pl"]').each((_, a) => {
      const id = paramFromUrl($(a).attr('href'), 'id');
      const name = norm($(a).text());
      if (!id || !name || seen.has(id)) return;
      seen.add(id);
      out.push({ id, name, study: '', registeredAt: '' });
    });
  }

  return out;
}

/** Extracts IS message box (`div.uis_msg.ko` preferred) from mutation response */
export function extractIsMessageBox(html: string): string | undefined {
  const $ = loadHtml(html);
  const box = $('div.uis_msg.ko').first().length
    ? $('div.uis_msg.ko').first()
    : $('div.uis_msg').first();
  const text = norm(box.text());
  return text ? text.slice(0, 300) : undefined;
}

/**
 * Safety verification before executing a real exam registration/unregistration.
 * Returns null if safe to proceed, or a human-readable Czech error message if stale/conflicting.
 */
export function checkStaleBeforeMutation(
  fresh: { registered: ExamTerm[]; available: ExamTerm[]; blocked: ExamTerm[] },
  termId: string,
  action: 'register' | 'unregister',
  expectedUrl: string
): string | null {
  const all = [...fresh.registered, ...fresh.available, ...fresh.blocked];
  const found = all.find((t) => t.id === termId);
  if (!found) {
    return 'Termín už v seznamu termínů v IS neexistuje.';
  }

  if (action === 'register') {
    if (found.section === 'registered') {
      return 'Na tento termín už jsi přihlášený.';
    }
    if (found.section !== 'available') {
      return 'Na tento termín se aktuálně v IS nelze přihlásit (může být plný nebo uzavřený).';
    }
    // Safety check: does student already hold a term of the same subject & kind?
    const held = fresh.registered.find(
      (r) =>
        (r.code || r.subject).toLowerCase() === (found.code || found.subject).toLowerCase() &&
        r.kind.toLowerCase() === found.kind.toLowerCase()
    );
    if (held) {
      return `U předmětu ${held.subject} (${held.kind}) už máš přihlášený termín (${held.dateRaw}). Nejdříve se z něj odhlas.`;
    }
  } else {
    if (found.section !== 'registered') {
      return 'Z tohoto termínu už jsi odhlášený.';
    }
  }

  if (!found.oneClick || found.oneClick.action !== action) {
    return `IS u tohoto termínu aktuálně nenabízí jednoklikové ${action === 'register' ? 'přihlášení' : 'odhlášení'}. Otevři termín přímo v IS.`;
  }

  if (found.oneClick.url !== expectedUrl) {
    return 'Odkaz pro akci v IS se od posledního načtení změnil. Obnov seznam a zkus to znovu.';
  }

  return null;
}
