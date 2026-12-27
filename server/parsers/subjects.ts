import type {
  CompletionType,
  ContinuousSheet,
  ETestResult,
  ObligationType,
  PassRateRow,
  PassRateSummary,
  PeriodOption,
  StudyOverviewStats,
  SubjectRow,
  SyllabusInfo,
} from '../../shared/types.js';
import { IS_ORIGIN } from '../isClient.js';
import {
  cellAt,
  loadHtml,
  multilineText,
  norm,
  paramFromUrl,
  parseNumber,
  readTables,
} from './html.js';

function parseCompletion(code: string): CompletionType {
  const c = norm(code).toLowerCase();
  if (c === 'zk' || c.includes('zkouš')) return 'zk';
  if (c === 'záp' || c === 'zap' || c.includes('zápoč')) return 'zap';
  if (c === 'kz' || c === 'klz' || c.includes('klasif')) return 'kz';
  if (c === 'zak') return 'zak';
  return 'other';
}

function parseObligation(label: string): ObligationType {
  const l = norm(label).toLowerCase();
  if (l === 'povinný' || l === 'p') return 'povinny';
  if (l.includes('povinně volitelný') || l === 'pv') return 'povinne-volitelny';
  if (l === 'volitelný' || l === 'v') return 'volitelny';
  return 'unknown';
}

function extractLetterGrade(result: string): string | null {
  const m = result.match(/\(([A-F])\)/i) ?? result.match(/\b([A-F])\b/);
  return m ? m[1].toUpperCase() : null;
}

/**
 * Parses `/auth/student/pruchod_studiem.pl` (e-index)
 */
export function parseEindex(html: string): {
  period: string;
  study: string;
  periods: PeriodOption[];
  rows: SubjectRow[];
  periodEnrolled: number | null;
  periodObtained: number | null;
  periodAverage: number | null;
} {
  const $ = loadHtml(html);
  const titulekClone = $('#titulek').clone();
  titulekClone.find('script, style, select, button').remove();
  const titulek = norm(titulekClone.text());
  const periodMatch = titulek.match(/období\s*[–-]\s*([^\n|<]{2,60})/i);
  const period = periodMatch ? norm(periodMatch[1]) : '';
  const study = norm($('.user-info .ident').text());

  // Available periods from select[name="obdobi"] (never select[name="vyber"]!)
  const periods: PeriodOption[] = [];
  const seenPeriodIds = new Set<string>();
  $('select[name="obdobi"] option').each((_, opt) => {
    const val = $(opt).attr('value')?.trim();
    const rawLabel = norm($(opt).text());
    if (val && /^\d+$/.test(val) && !seenPeriodIds.has(val)) {
      seenPeriodIds.add(val);
      const isActive = Boolean($(opt).attr('selected'));
      const label =
        rawLabel && !/^\d+$/.test(rawLabel)
          ? rawLabel
          : isActive && period
            ? period
            : `Období ${val}`;
      periods.push({ id: val, label, active: isActive });
    }
  });

  const tables = readTables($);
  const tbl = tables.find(
    (t) =>
      (t.col('Předmět') >= 0 || t.col('Název předmětu') >= 0) &&
      (t.col('Kód') >= 0 || t.colMatching(/Ukončení|Výsledek|Hodnocení/i) >= 0)
  );

  const rows: SubjectRow[] = [];
  if (tbl) {
    const colKod = tbl.col('Kód');
    const colPredmet = tbl.col('Předmět') >= 0 ? tbl.col('Předmět') : tbl.col('Název předmětu');
    const colPovinnost = tbl.colMatching(/Povinnost|Statut/i);
    const colUkonceni = tbl.colMatching(/^Uk\.?$|Ukončení|Způsob/i);
    const colPokus = tbl.colMatching(/Pokus|Termín/i);
    const colVysledek = tbl.colMatching(/Výsledek|Známka|Hodnocení/i);
    const colDatum = tbl.colMatching(/Zadáno|Datum/i);
    const colKredity = tbl.colMatching(/Získané kredity|Kredity/i);
    const colKredityZaps = tbl.colMatching(/Zapsané kredity|Kredit/i);

    for (const row of tbl.rows) {
      const subjCell = cellAt(row, colPredmet);
      if (!subjCell) continue;
      const link = subjCell.find('a[href*="predmet="]').first();
      const id =
        paramFromUrl(link.attr('href'), 'predmet') ??
        paramFromUrl(row.find('a[href*="predmet="]').first().attr('href'), 'predmet') ??
        '';
      const name = norm(link.text()) || norm(subjCell.text());
      if (!name || /^celkem$/i.test(name)) continue;

      const code = norm(cellAt(row, colKod)?.text());
      const povCell = cellAt(row, colPovinnost);
      const povIconLabel =
        povCell?.find('[aria-label]').first().attr('aria-label') ??
        povCell?.find('[title]').first().attr('title') ??
        '';
      const obligationLabel = norm(povCell?.text()) || norm(povIconLabel);
      const completionCode = norm(cellAt(row, colUkonceni)?.text());
      const attempt = parseNumber(cellAt(row, colPokus)?.text());
      const result = norm(cellAt(row, colVysledek)?.text());
      const resultDate = norm(cellAt(row, colDatum)?.text());
      const creditsObtained = parseNumber(cellAt(row, colKredity)?.text());
      const creditsExpected =
        colKredityZaps >= 0 && colKredityZaps !== colKredity
          ? parseNumber(cellAt(row, colKredityZaps)?.text())
          : creditsObtained;

      rows.push({
        id: id || code || name,
        code,
        name,
        obligation: parseObligation(obligationLabel),
        obligationLabel: obligationLabel || 'Předmět',
        completionCode: completionCode || 'zk',
        completion: parseCompletion(completionCode),
        attempt,
        result,
        grade: extractLetterGrade(result),
        resultDate,
        creditsObtained,
        creditsExpected,
        folderId: null,
        hasContinuous: false,
        hasTests: false,
        hasAutoGrade: false,
        autoGradeAkce: null,
        attendanceSummary: '',
      });
    }
  }

  // Extract summary stats from IS's #tmtab_2 key/value table first, then fallback to page text
  let periodEnrolled: number | null = null;
  let periodObtained: number | null = null;
  let periodAverage: number | null = null;

  $('table tr').each((_, tr) => {
    const cells = $(tr).children('td, th');
    if (cells.length < 2) return;
    const label = norm(cells.eq(0).text()).toLowerCase();
    const val = parseNumber(cells.eq(1).text());
    if (val === null) return;
    if (label.includes('zapsaných kreditů') && periodEnrolled === null) {
      periodEnrolled = val;
    } else if (label.includes('získaných kreditů') && periodObtained === null) {
      periodObtained = val;
    } else if (
      label.includes('průměr z odstudovaných předmětů za dané studijní období') &&
      !label.includes('včetně neúspěšně') &&
      periodAverage === null
    ) {
      periodAverage = val;
    }
  });

  if (periodEnrolled === null || periodObtained === null || periodAverage === null) {
    const cleanStranka = ($('#stranka').length ? $('#stranka') : $('body')).clone();
    cleanStranka.find('script, style').remove();
    const pageText = norm(cleanStranka.text());
    const enrolledM = pageText.match(/zapsan(?:ých|o)\s+kredit[ůu]?(?:\s+za\s+dané\s+studijní\s+období)?:?\s*(\d+(?:[.,]\d+)?)/i);
    const obtainedM = pageText.match(/získan(?:ých|o)\s+kredit[ůu]?(?:\s+za\s+dané\s+studijní\s+období)?:?\s*(\d+(?:[.,]\d+)?)/i);
    const avgM = pageText.match(/(?:studijní|vážený)\s+průměr:?\s*(\d+(?:[.,]\d+)?)/i);
    if (periodEnrolled === null && enrolledM) periodEnrolled = parseNumber(enrolledM[1]);
    if (periodObtained === null && obtainedM) periodObtained = parseNumber(obtainedM[1]);
    if (periodAverage === null && avgM) periodAverage = parseNumber(avgM[1]);
  }

  return {
    period,
    study,
    periods,
    rows,
    periodEnrolled,
    periodObtained,
    periodAverage,
  };
}

/**
 * Parses `/auth/student/studium.pl` (study summary metadata)
 */
export function parseStudyOverview(html: string): Partial<StudyOverviewStats> {
  const $ = loadHtml(html);
  const kv: Record<string, string> = {};
  $('table tr').each((_, tr) => {
    const cells = $(tr).children('td, th');
    if (cells.length >= 2) {
      const k = norm(cells.eq(0).text()).replace(/:$/, '').toLowerCase();
      const v = norm(cells.eq(1).text());
      if (k && v && !kv[k]) kv[k] = v;
    }
  });

  const pick = (re: RegExp) => Object.entries(kv).find(([k]) => re.test(k))?.[1] ?? '';

  const totalCreditsText = pick(/počet zapsaných.*získaných kreditů/i);
  const splitNums = totalCreditsText.match(/(\d+(?:[.,]\d+)?)\s*\/\s*(\d+(?:[.,]\d+)?)/);

  return {
    studyType: pick(/^typ studia/i),
    programme: pick(/^program/i),
    form: pick(/^forma/i),
    state: pick(/^stav studia/i),
    creditsRequired: parseNumber(pick(/nutný počet kreditů/i)),
    creditsEnrolledTotal: splitNums
      ? parseNumber(splitNums[1])
      : parseNumber(pick(/zapsaných kreditů za celé/i)),
    creditsObtainedTotal: splitNums
      ? parseNumber(splitNums[2])
      : parseNumber(pick(/získaných kreditů za celé/i)),
  };
}

export interface ListSubjectLinks {
  subjectId: string;
  code: string;
  name: string;
  folderId: string | null;
  hasContinuous: boolean;
  hasTests: boolean;
  hasAutoGrade: boolean;
  autoGradeAkce: string | null;
  attendanceSummary: string;
}

/**
 * Parses `/auth/student/list.pl` (Student's notebook: attendance, continuous grading, e-tests, folder links)
 */
export function parseStudentListLinks(html: string): Map<string, ListSubjectLinks> {
  const $ = loadHtml(html);
  const map = new Map<string, ListSubjectLinks>();

  $('table tr').each((_, tr) => {
    const $tr = $(tr);
    let subjectId = '';
    let code = '';
    let name = '';
    let folderId: string | null = null;
    let hasContinuous = false;
    let hasTests = false;
    let hasAutoGrade = false;
    let autoGradeAkce: string | null = null;

    $tr.find('a[href]').each((__, a) => {
      const href = $(a).attr('href') ?? '';
      const pId = paramFromUrl(href, 'predmet');
      if (pId && !subjectId) {
        subjectId = pId;
        if (href.includes('syllabus.pl')) {
          const full = norm($(a).text());
          const m = full.match(/^([A-Z0-9][A-Z0-9-]{1,14})\s+(.+)$/);
          if (m) {
            code = m[1];
            name = m[2];
          } else {
            name = full;
          }
        }
      }

      if (href.includes('prubezne=1')) hasContinuous = true;
      if (href.includes('test=1')) hasTests = true;
      if (href.includes('automaticke=1')) {
        hasAutoGrade = true;
        autoGradeAkce = paramFromUrl(href, 'akce');
      }
      if (href.includes('slozka.pl')) {
        const fid = paramFromUrl(href, 'id');
        if (fid) folderId = fid;
      }
    });

    if (!subjectId) return;

    // Count attendance icons if present
    let present = 0;
    let absent = 0;
    $tr.find('[data-sysid]').each((__, icon) => {
      const id = icon.attribs?.['data-sysid'] ?? '';
      if (id.includes('doch-pritomen')) present++;
      if (id.includes('doch-neomluven') || id.includes('doch-nepritomen')) absent++;
    });
    const attendanceSummary =
      present + absent > 0 ? `Přítomen ${present}×${absent > 0 ? `, nepřítomen ${absent}×` : ''}` : '';

    const prev = map.get(subjectId);
    map.set(subjectId, {
      subjectId,
      code: code || prev?.code || '',
      name: name || prev?.name || '',
      folderId: folderId ?? prev?.folderId ?? null,
      hasContinuous: hasContinuous || Boolean(prev?.hasContinuous),
      hasTests: hasTests || Boolean(prev?.hasTests),
      hasAutoGrade: hasAutoGrade || Boolean(prev?.hasAutoGrade),
      autoGradeAkce: autoGradeAkce ?? prev?.autoGradeAkce ?? null,
      attendanceSummary: attendanceSummary || prev?.attendanceSummary || '',
    });
  });

  return map;
}

/**
 * Parses `/auth/student/list.pl?predmet=<ID>;prubezne=1;lang=cz`
 */
export function parseContinuousAssessment(html: string): ContinuousSheet[] {
  const $ = loadHtml(html);
  const root = $('#stranka main').length
    ? $('#stranka main')
    : $('#stranka').length
      ? $('#stranka')
      : $('body');
  const sheets: ContinuousSheet[] = [];

  let currentSection = 'Průběžné hodnocení';
  let currentTitle = '';

  const nodes = root.find('big, b, table');
  const seenTables = new Set<unknown>();

  nodes.each((_, node) => {
    const tag = node.tagName?.toLowerCase();
    const $node = $(node);

    if ($node.closest('#titulek, .portal_menu, .small').length) return;

    if (tag === 'big') {
      const t = norm($node.text());
      if (t) currentSection = t;
      return;
    }

    if (tag === 'b' && !$node.closest('table').length && !$node.closest('big').length) {
      const t = norm($node.text());
      if (t && t.length > 2) {
        currentTitle = t;
        // Check if immediately followed by "V tomto archu nemáte dosud zadány žádné hodnoty."
        let nextSib = node.nextSibling;
        let lookahead = '';
        let hops = 0;
        while (nextSib && hops < 4) {
          if (nextSib.type === 'text') lookahead += nextSib.data ?? '';
          else if (nextSib.type === 'tag' && nextSib.name === 'table') break;
          nextSib = nextSib.nextSibling;
          hops++;
        }
        if (/nemáte dosud zadány žádné hodnoty/i.test(lookahead)) {
          sheets.push({
            section: currentSection,
            title: currentTitle,
            headers: [],
            rows: [],
            emptyMessage: 'V tomto archu zatím nemáš zadány žádné hodnoty.',
          });
        }
      }
      return;
    }

    if (tag === 'table') {
      if (seenTables.has(node) || $node.hasClass('portal_menu')) return;
      seenTables.add(node);

      const headers: string[] = [];
      const rows: string[][] = [];
      $node.find('tr').each((idx, tr) => {
        const $tr = $(tr);
        const cells: string[] = [];
        $tr.children('th, td').each((__, c) => {
          cells.push(norm($(c).text()));
        });
        if (!cells.length) return;
        if (idx === 0 || $tr.find('th').length > 0 || $tr.hasClass('zahlavi')) {
          if (headers.length === 0) headers.push(...cells);
        } else {
          rows.push(cells);
        }
      });

      if (headers.length > 0 || rows.length > 0) {
        sheets.push({
          section: currentSection,
          title: currentTitle || 'Arch hodnocení',
          headers,
          rows,
        });
      }
    }
  });

  return sheets;
}

/**
 * Parses `/auth/student/list.pl?predmet=<ID>;test=1;lang=cz`
 */
export function parseETests(html: string): ETestResult[] {
  const $ = loadHtml(html);
  const tables = readTables($);
  const tbl = tables.find(
    (t) => t.colMatching(/Název testu/i) >= 0 || t.colMatching(/Dosaženo bodů/i) >= 0
  );
  if (!tbl) return [];

  const colName = tbl.colMatching(/Název/i);
  const colPts = tbl.colMatching(/Dosaženo/i);
  const colMax = tbl.colMatching(/Max/i);
  const colInterp = tbl.colMatching(/interpretac/i);
  const colRate = tbl.colMatching(/Úspěšnost/i);
  const colSub = tbl.colMatching(/Odevzdáno/i);
  const colMgr = tbl.colMatching(/Správce/i);

  return tbl.rows
    .map((row) => ({
      name: norm(cellAt(row, colName)?.text()),
      points: norm(cellAt(row, colPts)?.text()),
      maxPoints: norm(cellAt(row, colMax)?.text()),
      interpretation: norm(cellAt(row, colInterp)?.text()),
      successRate: norm(cellAt(row, colRate)?.text()),
      submittedAt: norm(cellAt(row, colSub)?.text()),
      manager: norm(cellAt(row, colMgr)?.text()),
    }))
    .filter((t) => Boolean(t.name));
}

/**
 * Parses `/auth/katalog/syllabus.pl?predmet=<ID>;lang=cz`
 * Handles both 2-column key/value rows AND IS's `colspan="2"` heading row + next-row body layout.
 */
export function parseSyllabus(html: string, subjectId: string): SyllabusInfo {
  const $ = loadHtml(html);
  const kv: Record<string, string> = {};

  $('table').each((_, tableEl) => {
    const $tbl = $(tableEl);
    if ($tbl.hasClass('portal_menu')) return;
    // Only walk direct rows of this table (avoid nested syllabus sub-tables overwriting keys)
    const directRows = $tbl.children('tbody').length
      ? $tbl.children('tbody').children('tr')
      : $tbl.children('tr');

    const rowsArr = directRows.toArray();
    for (let i = 0; i < rowsArr.length; i++) {
      const $tr = $(rowsArr[i]);
      const cells = $tr.children('td, th');
      if (cells.length >= 2) {
        const k = norm(cells.eq(0).text()).replace(/:$/, '').toLowerCase();
        const v = multilineText($, cells.eq(1));
        if (k && v && !kv[k]) kv[k] = v;
      } else if (cells.length === 1) {
        const cell = cells.eq(0);
        const label = norm(cell.find('b').first().text()).replace(/:$/, '').toLowerCase();
        if (label && label.length >= 3 && norm(cell.text()).replace(/:$/, '').toLowerCase() === label) {
          // Next row holds the section content!
          if (i + 1 < rowsArr.length) {
            const nextRow = $(rowsArr[i + 1]);
            const val = multilineText($, nextRow);
            if (val && !kv[label]) kv[label] = val;
          }
        }
      }
    }
  });

  const pick = (...patterns: RegExp[]) => {
    for (const p of patterns) {
      const hit = Object.entries(kv).find(([k]) => p.test(k));
      if (hit) return hit[1];
    }
    return '';
  };

  const titleText = norm($('h1, h2').first().text());
  const teachersRaw = pick(/^vyučující|přednášející|cvičící/i);
  const teachers = teachersRaw
    ? teachersRaw.split(/[\n,]+/).map(norm).filter(Boolean)
    : [];

  const completionAndCredits = pick(/způsob ukončení a počet kreditů/i);
  const creditsMatch = completionAndCredits.match(/(\d+\s*kredit[ůy]?)/i);

  return {
    code: pick(/^kód předmětu|^kód/i),
    name: pick(/^název předmětu česky|^název předmětu|^předmět/i) || titleText,
    faculty: pick(/^fakulta$/i),
    department: pick(/^garantující ústav/i),
    semester: pick(/^semestr$/i),
    credits: pick(/^kredit|^počet kreditů/i) || (creditsMatch ? creditsMatch[1] : completionAndCredits),
    completion: pick(/^ukončení|^způsob zakončení/i) || completionAndCredits,
    garant: pick(/garant předmětu|^garant/i),
    teachers,
    annotation: pick(/obsah předmětu|anotace|charakteristika/i),
    objectives: pick(/cíl předmětu|cíle|studijní výstupy|výsledky učení/i),
    requirements: pick(/požadavky na ukončení|podmínky ukončení|způsob hodnocení|požadavky/i),
    literature: pick(/studijní literatura|literatura/i),
    isUrl: `${IS_ORIGIN}/auth/katalog/syllabus.pl?predmet=${encodeURIComponent(subjectId)};lang=cz`,
  };
}

/**
 * Discovers faculty numeric ID from `/auth/student/hodnoceni.pl?lang=cz`
 */
export function parseFacultyIdFromHodnoceni(html: string, facultyHint: string): string | null {
  const $ = loadHtml(html);
  const hint = norm(facultyHint).toLowerCase();
  let matched: string | null = null;
  const fallbackMap: Record<string, string> = {
    pef: '2',
    af: '14',
    frrms: '23',
    ldf: '38',
    zf: '60',
    icv: '220',
    csa: '631',
    rektorát: '79',
  };

  $('a[href*="fakulta="]').each((_, a) => {
    if (matched) return;
    const href = $(a).attr('href') ?? '';
    const fid = paramFromUrl(href, 'fakulta');
    const txt = norm($(a).text()).toLowerCase();
    if (!fid) return;
    if (
      hint &&
      (txt === hint ||
        txt.includes(hint) ||
        hint.includes(txt) ||
        (hint.startsWith('pef') && txt.includes('provozně ekonom')) ||
        (hint.startsWith('af') && txt.includes('agronom')) ||
        (hint.startsWith('ldf') && txt.includes('lesnick')) ||
        (hint.startsWith('zf') && txt.includes('zahradn')) ||
        (hint.startsWith('frrms') && txt.includes('regionálního')) ||
        (hint.startsWith('icv') && txt.includes('celoživotního')) ||
        (hint.startsWith('csa') && txt.includes('sportovních')))
    ) {
      matched = fid;
    }
  });

  if (matched) return matched;
  const code = hint.split(/\s+/)[0];
  return fallbackMap[code] ?? null;
}

/**
 * Parses `/auth/student/hodnoceni.pl?fakulta=<F>;lang=cz` period list
 */
export function parseHodnoceniPeriods(html: string): { id: string; label: string }[] {
  const $ = loadHtml(html);
  const out: { id: string; label: string }[] = [];
  const seen = new Set<string>();
  $('a[href*="obdobi="]').each((_, a) => {
    const href = $(a).attr('href') ?? '';
    const id = paramFromUrl(href, 'obdobi');
    if (!id || seen.has(id)) return;
    seen.add(id);
    const $tr = $(a).closest('tr');
    const firstCell = norm($tr.children('td, th').first().text());
    const label = firstCell || norm($(a).text());
    if (label) out.push({ id, label });
  });
  return out;
}

/**
 * Parses `/auth/student/hodnoceni.pl?fakulta=<F>;obdobi=<O>;pismeno=all;lang=cz`
 * Maps UPPERCASE subject code -> historical numeric predmet ID
 */
export function parseHodnoceniSubjectIndex(html: string): Map<string, string> {
  const $ = loadHtml(html);
  const map = new Map<string, string>();
  $('table tr').each((_, tr) => {
    const $tr = $(tr);
    const code = norm($tr.children('td').first().text()).toUpperCase();
    const link = $tr.find('a[href*="predmet="]').first();
    const pid = paramFromUrl(link.attr('href'), 'predmet');
    if (code && pid && !map.has(code)) {
      map.set(code, pid);
    }
  });
  return map;
}

const FAIL_COLUMNS = new Set(['f', 'nezap', 'zk-nedost', 'zap-nedost', 'nedost', 'nevyhověl']);

/**
 * Parses `/auth/student/hodnoceni.pl?fakulta=...;obdobi=...;predmet=<ID>;lang=cz`
 */
export function parsePassRate(
  html: string,
  meta?: { periodLabel?: string; isUrl?: string }
): {
  periodLabel?: string;
  isUrl?: string;
  summary: PassRateSummary;
  headers: string[];
  rows: PassRateRow[];
} | null {
  const $ = loadHtml(html);
  const tables = readTables($);
  const tbl = tables.find(
    (t) =>
      t.col('Termín') >= 0 ||
      (t.colMatching(/^(A|zap|započteno)$/i) >= 0 && t.colMatching(/^(F|nezap|nezapočteno)$/i) >= 0)
  );
  if (!tbl || tbl.rows.length === 0) return null;

  const termCol = tbl.col('Termín') >= 0 ? tbl.col('Termín') : 0;
  const headers = tbl.headers.filter((h, i) => i !== termCol && Boolean(h));

  const rows: PassRateRow[] = tbl.rows.map((row) => {
    const values: Record<string, string> = {};
    let term = '';
    tbl.headers.forEach((h, i) => {
      const val = norm(cellAt(row, i)?.text());
      if (i === termCol) term = val;
      else if (h) values[h] = val;
    });
    return { term: term || 'Celkem', values };
  });

  // Aggregate total pass/fail counts across attempts
  const totals = new Map<string, number>();
  for (const h of headers) totals.set(h, 0);
  for (const r of rows) {
    for (const h of headers) {
      const n = parseNumber(r.values[h]);
      if (n !== null && n > 0) {
        totals.set(h, (totals.get(h) ?? 0) + n);
      }
    }
  }

  let passed = 0;
  let failed = 0;
  const grades: { label: string; count: number; isFail: boolean }[] = [];
  for (const [label, count] of totals.entries()) {
    const isFail = FAIL_COLUMNS.has(label.toLowerCase());
    if (isFail) failed += count;
    else passed += count;
    grades.push({ label, count, isFail });
  }
  const total = passed + failed;
  const passPercent = total > 0 ? Math.round((passed / total) * 100) : null;

  return {
    periodLabel: meta?.periodLabel,
    isUrl: meta?.isUrl,
    summary: { total, passed, failed, passPercent, grades },
    headers,
    rows,
  };
}
