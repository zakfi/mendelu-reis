import type {
  PlanItemStatus,
  RegistrationPreviewPayload,
  RegistrationPreviewRow,
  StudyPlanBlock,
  StudyPlanPayload,
  StudyPlanSubject,
  ThesisPayload,
} from '../../shared/types.js';
import { IS_ORIGIN } from '../isClient.js';
import {
  type CheerioDoc,
  type CheerioEl,
  cellAt,
  iconSysIds,
  loadHtml,
  multilineText,
  norm,
  paramFromUrl,
  parseNumber,
  readTables,
} from './html.js';

function classifyPlanStatus(raw: string, sysIds: string[]): PlanItemStatus {
  const t = raw.toLowerCase();
  // The negative forms contain the positive ones ("nesplněno", "nezapsáno"), so they go first
  if (/nesplněno/i.test(t)) return 'unfulfilled';
  if (/nezapsáno/i.test(t)) return 'unregistered';
  if (sysIds.some((s) => s.includes('stav-splneno')) || /splněno|uznáno/i.test(t)) {
    return 'fulfilled';
  }
  if (/zapsáno|studuje/i.test(t)) return 'enrolled';
  if (sysIds.some((s) => s.includes('stav-nesplneno'))) return 'unfulfilled';
  return 'unregistered';
}

function classifyBlockCategory(title: string): StudyPlanBlock['category'] {
  const t = title.toLowerCase();
  if (t.includes('povinně voliteln')) return 'elective_group';
  if (t.includes('voliteln')) return 'optional';
  if (t.includes('povinn')) return 'mandatory';
  if (t.includes('semestr')) return 'semester';
  return 'other';
}

const SECTION_HEADING =
  /^\d+\.\s*semestr|^Skupiny předmětů pro celý plán|^Volitelné předměty za celé období/i;

/** Maps each table to the nearest section heading above it, however deep either of them is nested. */
function sectionHeadings($: CheerioDoc): Map<unknown, string> {
  const byTable = new Map<unknown, string>();
  let current = '';
  const walk = (parent: CheerioEl) => {
    parent.contents().each((_, node) => {
      const $node = $(node);
      if ($node.is('table')) {
        byTable.set(node, current);
      }
      if (!$node.find('table').length) {
        if ($node.is('table')) return;
        const text = norm($node.text());
        if (text.length < 120 && SECTION_HEADING.test(text)) {
          current = text;
          return;
        }
      }
      walk($node);
    });
  };
  walk($('body'));
  return byTable;
}

/** "Skupina předmětů povinně volitelných (min. 30 kr.) – NESPLNĚNA" -> "Povinně volitelné předměty (min. 30 kr.)" */
function groupTitle(rowText: string): string {
  const name = rowText.replace(/\s*[–—-]?\s*(?:NE)?SPLNĚN[AO].*$/i, '').replace(/\s*[–—-]\s*$/, '');
  return name
    .replace(/^Skupina předmětů povinně volitelných/i, 'Povinně volitelné předměty')
    .replace(/^Skupina předmětů povinných/i, 'Povinné předměty')
    .replace(/^Skupina předmětů volitelných/i, 'Volitelné předměty');
}

/** "NESPLNĚNA chybí 1 předmět" -> "Chybí 1 předmět"; a bare status is already shown by the badge. */
function groupStatus(rowText: string): string {
  const detail = norm(rowText.match(/(?:NE)?SPLNĚN[AO]\s*[,:–—-]?\s*(.*)$/i)?.[1]);
  return detail.charAt(0).toUpperCase() + detail.slice(1);
}

/**
 * Parses `/auth/studijni/studijni_povinnosti.pl?studium={T};obdobi={O};lang=cz`
 */
export function parseStudyPlan(html: string, studiumId: string, obdobiId: string): StudyPlanPayload {
  const $ = loadHtml(html);
  const root = $('#stranka main').length ? $('#stranka main') : $('#stranka').length ? $('#stranka') : $('body');

  const cleanRoot = root.clone();
  cleanRoot.find('script, style, .portal_menu, #titulek').remove();
  const fullText = norm(cleanRoot.text());

  // Example: "130 získaných ze 180 povinných (CHYBÍ 50 kr.)"
  const credMatch =
    fullText.match(/(\d+(?:[.,]\d+)?)\s*získaných\s*z(?:e)?\s*(\d+(?:[.,]\d+)?)\s*(?:povinných|celkem|kreditů)?(?:\s*\((?:chybí\s*(\d+(?:[.,]\d+)?))?[^)]*\))?/i) ??
    fullText.match(/kredity\s*:?\s*(\d+(?:[.,]\d+)?)\s*\/\s*(\d+(?:[.,]\d+)?)/i);

  const creditsAcquired = credMatch ? parseNumber(credMatch[1]) : null;
  const creditsRequired = credMatch ? parseNumber(credMatch[2]) : null;
  const creditsMissing =
    credMatch && credMatch[3]
      ? parseNumber(credMatch[3])
      : creditsAcquired !== null && creditsRequired !== null
        ? Math.max(0, creditsRequired - creditsAcquired)
        : null;

  const warnings: string[] = [];
  root.find('[data-sysid*="nesplneno"]').each((_, icon) => {
    // Rows of the plan tables are shown as blocks below, only the summary lines belong here
    if ($(icon).closest('table').find('th, td').filter((__, c) => /^Kód$/i.test(norm($(c).text()))).length) return;
    const line = norm($(icon).closest('tr, div, li, p').text());
    if (line && line.length < 220 && !warnings.includes(line) && !/Kód\s+Název/i.test(line)) {
      warnings.push(line);
    }
  });

  const blocks: StudyPlanBlock[] = [];
  const tables = readTables($);
  const headings = sectionHeadings($);
  let blockIdx = 0;

  const pushBlock = (block: StudyPlanBlock, statusFromIs: boolean) => {
    if (block.items.length === 0) return;
    block.creditsAcquired = block.items
      .filter((i) => i.status === 'fulfilled')
      .reduce((acc, i) => acc + (i.credits ?? 0), 0);
    if (!statusFromIs) block.fulfilled = block.items.every((i) => i.status === 'fulfilled');
    blocks.push(block);
  };

  for (const tbl of tables) {
    const colCode = tbl.col('Kód');
    const colName = tbl.colMatching(/Název předmětu|Předmět/i);
    if (colCode < 0 || colName < 0) continue;

    const colComp = tbl.colMatching(/Ukončení|^Uk/i);
    const colCred = tbl.colMatching(/Kredity|^Kr/i);
    const colEnrolled = tbl.colMatching(/Zapsáno/i);
    const colStatus = tbl.colMatching(/Stav/i);

    let heading = headings.get(tbl.el.get(0)) ?? '';
    let statusFromIs = false;
    let currentBlock: StudyPlanBlock = {
      id: `plan_block_${blockIdx++}`,
      title: heading || 'Předměty studijního plánu',
      category: classifyBlockCategory(heading),
      fulfilled: false,
      statusText: '',
      creditsAcquired: null,
      creditsRequired: null,
      items: [],
    };

    const rawRows = tbl.el.children('tbody').length
      ? tbl.el.children('tbody').children('tr')
      : tbl.el.children('tr');

    rawRows.each((_, tr) => {
      const $tr = $(tr);
      if ($tr.hasClass('zahlavi') || $tr.hasClass('jstm-toolbox')) return;
      const rowText = norm($tr.text());
      if (!rowText || /^Nenalezena žádná/i.test(rowText)) return;

      // Group header / summary rows inside IS study plan tables
      const cells = $tr.children('td, th');
      if (
        cells.length <= 2 ||
        /^Skupina předmětů|^Doporučený|^Volitelné předměty/i.test(rowText)
      ) {
        pushBlock(currentBlock, statusFromIs);
        const isHeading = SECTION_HEADING.test(rowText);
        if (isHeading) heading = rowText;
        const group = groupTitle(rowText);
        const minKr = rowText.match(/min\.?\s*(\d+)\s*kr/i);
        statusFromIs = /splněn[ao]/i.test(rowText);
        currentBlock = {
          id: `plan_block_${blockIdx++}`,
          title: heading && !isHeading ? `${heading} · ${group}` : group,
          category: classifyBlockCategory(rowText),
          fulfilled: statusFromIs && !/nesplněn/i.test(rowText),
          statusText: groupStatus(rowText),
          creditsAcquired: null,
          creditsRequired: minKr ? Number(minKr[1]) : null,
          items: [],
        };
        return;
      }

      const code = norm(cellAt($tr, colCode)?.text());
      const nameCell = cellAt($tr, colName);
      const name = norm(nameCell?.text());
      if (!name || (/^kód$/i.test(code) && /název/i.test(name))) return;

      const subjectId = paramFromUrl(nameCell?.find('a[href*="predmet="]').attr('href'), 'predmet');
      const completion = norm(cellAt($tr, colComp)?.text());
      const credits = parseNumber(cellAt($tr, colCred)?.text());
      const enrolled = norm(cellAt($tr, colEnrolled)?.text());
      const statusCell = cellAt($tr, colStatus);
      const statusRaw = norm(statusCell?.text()) || (enrolled ? 'ZAPSÁNO' : '');
      const status = classifyPlanStatus(statusRaw, statusCell ? iconSysIds(statusCell) : iconSysIds($tr));

      const item: StudyPlanSubject = {
        code,
        name,
        subjectId,
        completion,
        credits,
        enrolled,
        status,
        statusRaw,
      };
      currentBlock.items.push(item);
    });

    pushBlock(currentBlock, statusFromIs);
  }

  const qs = [
    studiumId ? `studium=${encodeURIComponent(studiumId)}` : '',
    obdobiId ? `obdobi=${encodeURIComponent(obdobiId)}` : '',
    'lang=cz',
  ]
    .filter(Boolean)
    .join(';');

  return {
    fetchedAt: new Date().toISOString(),
    creditsAcquired,
    creditsRequired,
    creditsMissing,
    warnings: warnings.slice(0, 5),
    blocks,
    isUrl: `${IS_ORIGIN}/auth/studijni/studijni_povinnosti.pl?${qs}`,
  };
}

/**
 * Parses `/auth/student/zp_temata.pl?studium={T};obdobi={O};zaverecne=1;moje=1;lang=cz`
 */
export function parseThesis(html: string, studiumId: string, obdobiId: string): ThesisPayload {
  const $ = loadHtml(html);
  const kv: Record<string, string> = {};
  let supervisorId: string | null = null;

  $('table tr').each((_, tr) => {
    const cells = $(tr).children('td, th');
    if (cells.length >= 2) {
      const k = norm(cells.eq(0).text()).replace(/:$/, '').toLowerCase();
      const v = multilineText($, cells.eq(1));
      if (k && v && !kv[k]) {
        kv[k] = v;
        if (/vedoucí|školitel/i.test(k)) {
          supervisorId = paramFromUrl(cells.eq(1).find('a[href*="clovek.pl"]').attr('href'), 'id');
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

  const title = pick(/^název práce|^název tématu|^název|^téma/i);
  const type = pick(/^typ práce|^druh práce|^typ/i);
  const supervisor = pick(/^vedoucí|^školitel/i);
  const qs = [
    studiumId ? `studium=${encodeURIComponent(studiumId)}` : '',
    obdobiId ? `obdobi=${encodeURIComponent(obdobiId)}` : '',
    'zaverecne=1',
  ]
    .filter(Boolean)
    .join(';');

  return {
    fetchedAt: new Date().toISOString(),
    hasThesis: Boolean(title || supervisor),
    type,
    title,
    registrationState: pick(/stav přihlášení/i),
    topicState: pick(/stav tématu|^stav/i),
    supervisor,
    supervisorId,
    department: pick(/pracoviště|ústav/i),
    mode: pick(/režim/i),
    abstract: pick(/abstrakt|anotace|zadání|cíle/i),
    isUrl: `${IS_ORIGIN}/auth/student/zp_temata.pl?${qs};moje=1;lang=cz`,
    topicsListUrl: `${IS_ORIGIN}/auth/student/zp_temata.pl?${qs};seznam=1;lang=cz`,
  };
}

/**
 * Parses `/auth/student/registrace.pl?studium={T};obdobi={O};lang=cz` (read-only overview)
 */
export function parseRegistrationPreview(
  html: string,
  studiumId: string,
  obdobiId: string
): RegistrationPreviewPayload {
  const $ = loadHtml(html);
  const windows: { label: string; range: string }[] = [];
  const items: RegistrationPreviewRow[] = [];

  const tables = readTables($);
  for (const tbl of tables) {
    const colPredmet = tbl.colMatching(/^Předmět|Název předmětu/i);
    const colKod = tbl.col('Kód');
    if (colPredmet >= 0 && colKod >= 0) {
      const colFak = tbl.colMatching(/^Fak/i);
      const colPov = tbl.colMatching(/^Pov|Statut/i);
      const colUk = tbl.colMatching(/^Uk|Ukončení/i);
      const colKr = tbl.colMatching(/^Kr|Kredity/i);
      const colStav = tbl.col('Stav');
      const colLimit = tbl.colMatching(/Limit|Kapacita|Pořadí/i);

      for (const row of tbl.rows) {
        const pCell = cellAt(row, colPredmet);
        const name = norm(pCell?.text());
        const code = norm(cellAt(row, colKod)?.text());
        if (!name) continue;
        items.push({
          code,
          name,
          subjectId: paramFromUrl(pCell?.find('a[href*="predmet="]').attr('href'), 'predmet'),
          faculty: norm(cellAt(row, colFak)?.text()),
          obligation: norm(cellAt(row, colPov)?.text()),
          completion: norm(cellAt(row, colUk)?.text()),
          credits: norm(cellAt(row, colKr)?.text()),
          state: norm(cellAt(row, colStav)?.text()),
          capacity: norm(cellAt(row, colLimit)?.text()),
        });
      }
    } else if (tbl.colMatching(/Od|Začátek|Období|Fakulta/i) >= 0 && windows.length < 8) {
      for (const row of tbl.rows) {
        const cells = row
          .children('td, th')
          .map((_, c) => norm($(c).text()))
          .get()
          .filter(Boolean);
        if (cells.length >= 2 && /\d{1,2}\.\s*\d{1,2}\.\s*\d{4}/.test(cells.join(' '))) {
          windows.push({ label: cells[0], range: cells.slice(1).join(' · ') });
        }
      }
    }
  }

  const qs = [
    studiumId ? `studium=${encodeURIComponent(studiumId)}` : '',
    obdobiId ? `obdobi=${encodeURIComponent(obdobiId)}` : '',
    'lang=cz',
  ]
    .filter(Boolean)
    .join(';');

  return {
    fetchedAt: new Date().toISOString(),
    windows: windows.slice(0, 8),
    items,
    isUrl: `${IS_ORIGIN}/auth/student/registrace.pl?${qs}`,
  };
}
