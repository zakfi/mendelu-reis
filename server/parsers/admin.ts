import type {
  AcademicMilestone,
  AcademicTimelinePayload,
  CertificatesPayload,
  FeeRecord,
  FinancePayload,
  PortalAlert,
  StipendRecord,
  StoredCertificate,
} from '../../shared/types.js';
import { IS_ORIGIN } from '../isClient.js';
import {
  cellAt,
  loadHtml,
  norm,
  parseCzechDate,
  readTables,
  resolveIsPath,
  resolveIsUrl,
} from './html.js';

/**
 * Parses `/auth/uloziste/index.pl?rezim=2;lang=cz` (Personal document repository where IS saves sealed study confirmations)
 */
export function parseStoredCertificates(
  html: string,
  studiumId: string,
  obdobiId: string
): CertificatesPayload {
  const $ = loadHtml(html);
  const items: StoredCertificate[] = [];
  const seen = new Set<string>();
  const basePath = '/auth/uloziste/index.pl';

  // Scan all tables and links pointing to downloadable documents in uloziste
  $('table tr').each((idx, tr) => {
    const $tr = $(tr);
    if ($tr.hasClass('zahlavi') || $tr.find('th').length > 0) return;

    const dlLink = $tr
      .find('a[href*="stahnout"], a[href*="download"], a[href*="soubor"], a[href*="id="], a[href*="dok="]')
      .filter((_, a) => {
        const h = ($(a).attr('href') ?? '').toLowerCase();
        return (
          !h.includes('smazat') &&
          !h.includes('odstranit') &&
          !h.includes('clovek.pl') &&
          (h.includes('uloziste') || !h.startsWith('/auth/'))
        );
      })
      .first();

    const rawHref = dlLink.attr('href');
    const resolvedPath = resolveIsPath(rawHref, basePath);
    if (!resolvedPath || seen.has(resolvedPath)) return;

    const rowCells = $tr
      .children('td')
      .map((__, td) => norm($(td).text()))
      .get()
      .filter(Boolean);
    if (rowCells.length === 0) return;

    // Identify title and dates from row cells
    const dateCells = rowCells.filter((c) => /\d{1,2}\.\s*\d{1,2}\.\s*\d{4}/.test(c));
    const textCells = rowCells.filter(
      (c) => !/\d{1,2}\.\s*\d{1,2}\.\s*\d{4}/.test(c) && !/^\d+\.?$/.test(c) && c.length > 2
    );
    const title =
      norm(dlLink.text()) && norm(dlLink.text()).length > 3
        ? norm(dlLink.text())
        : textCells[0] || `Dokument #${idx + 1}`;

    if (/^nenalezena žádná/i.test(title)) return;
    seen.add(resolvedPath);

    const rowFullText = rowCells.join(' ');
    const sealed = /pečeť|zpečetěn|elektronick|podpis|signed|pdf/i.test(rowFullText + ' ' + title);

    items.push({
      id: `cert_${idx}_${Buffer.from(resolvedPath).toString('base64url').slice(0, 10)}`,
      title,
      createdAt: dateCells[0] ?? '',
      validUntil: dateCells[1] ?? '',
      sealed,
      downloadPath: resolvedPath,
      mimeType: 'pdf',
    });
  });

  const qs = [
    studiumId ? `studium=${encodeURIComponent(studiumId)}` : '',
    obdobiId ? `obdobi=${encodeURIComponent(obdobiId)}` : '',
    'lang=cz',
  ]
    .filter(Boolean)
    .join(';');

  return {
    fetchedAt: new Date().toISOString(),
    items,
    printIsUrl: `${IS_ORIGIN}/auth/student/tisk_dokumentu.pl?${qs}`,
    storageIsUrl: `${IS_ORIGIN}/auth/uloziste/index.pl?rezim=2;lang=cz`,
  };
}

/**
 * Parses `/auth/student/financovani.pl` and `/auth/student/vypl_stip_student.pl`
 */
export function parseFinance(
  finHtml: string,
  stipHtml: string,
  studiumId: string,
  obdobiId: string
): FinancePayload {
  const financingCodes: { code: string; from: string; to: string }[] = [];
  const fees: FeeRecord[] = [];
  const stipends: StipendRecord[] = [];

  if (finHtml) {
    const $ = loadHtml(finHtml);
    for (const tbl of readTables($)) {
      if (tbl.colMatching(/Financování/i) >= 0 && tbl.colMatching(/Odkdy/i) >= 0) {
        const cFin = tbl.colMatching(/Financování/i);
        const cFrom = tbl.colMatching(/Odkdy/i);
        const cTo = tbl.colMatching(/Dokdy/i);
        for (const row of tbl.rows) {
          const code = norm(cellAt(row, cFin)?.text());
          if (!code) continue;
          financingCodes.push({
            code,
            from: norm(cellAt(row, cFrom)?.text()),
            to: norm(cellAt(row, cTo)?.text()),
          });
        }
      } else if (tbl.colMatching(/Částka|VS|Číslo účtu/i) >= 0) {
        const cState = tbl.col('Stav');
        const cAcc = tbl.colMatching(/Číslo účtu|Účet/i);
        const cVs = tbl.colMatching(/^VS|Variabilní/i);
        const cKs = tbl.colMatching(/^KS|Konstantní/i);
        const cDate = tbl.colMatching(/datum|Splatnost/i);
        const cType = tbl.col('Typ');
        const cAmount = tbl.colMatching(/Částka/i);
        const cPaid = tbl.colMatching(/Uhrazeno/i);
        for (const row of tbl.rows) {
          const amount = norm(cellAt(row, cAmount)?.text());
          const type = norm(cellAt(row, cType)?.text());
          if (!amount && !type) continue;
          fees.push({
            status: norm(cellAt(row, cState)?.text()),
            account: norm(cellAt(row, cAcc)?.text()),
            variableSymbol: norm(cellAt(row, cVs)?.text()),
            specificSymbol: norm(cellAt(row, cKs)?.text()),
            dueDate: norm(cellAt(row, cDate)?.text()),
            type,
            amount,
            paid: norm(cellAt(row, cPaid)?.text()),
          });
        }
      }
    }
  }

  if (stipHtml) {
    const $s = loadHtml(stipHtml);
    for (const tbl of readTables($s)) {
      const cAmount = tbl.colMatching(/Částka|Vyplaceno/i);
      if (cAmount < 0) continue;
      const cTitle = tbl.colMatching(/Stipendium|Název|Typ|Účel/i);
      const cDate = tbl.colMatching(/Datum|Vyplaceno dne|Měsíc|Období/i);
      const cPeriod = tbl.colMatching(/Období/i);
      for (const row of tbl.rows) {
        const amount = norm(cellAt(row, cAmount)?.text());
        if (!amount) continue;
        stipends.push({
          title: norm(cellAt(row, cTitle)?.text()) || 'Stipendium',
          amount,
          paidAt: norm(cellAt(row, cDate)?.text()),
          period: norm(cellAt(row, cPeriod)?.text()),
        });
      }
    }
  }

  const qs = [
    obdobiId ? `obdobi=${encodeURIComponent(obdobiId)}` : '',
    studiumId ? `studium=${encodeURIComponent(studiumId)}` : '',
    'lang=cz',
  ]
    .filter(Boolean)
    .join(';');

  return {
    fetchedAt: new Date().toISOString(),
    financingCodes,
    fees,
    stipends,
    isUrl: `${IS_ORIGIN}/auth/student/financovani.pl?${qs}`,
  };
}

/**
 * Parses `/auth/student/harmonogram.pl?obdobi={O};fakulta={F};lang=cz`
 */
export function parseAcademicTimeline(
  html: string,
  obdobiId: string,
  facultyId: string,
  fallbackPeriodLabel: string
): AcademicTimelinePayload {
  const $ = loadHtml(html);
  const rawItems: { label: string; dateRange: string; startIso: string | null; endIso: string | null }[] = [];

  $('table tr').each((_, tr) => {
    const $tr = $(tr);
    if ($tr.hasClass('zahlavi') || $tr.closest('.portal_menu').length) return;
    const cells = $tr.children('td');
    if (cells.length < 2) return;
    const left = norm(cells.eq(0).text()).replace(/:$/, '');
    const right = norm(
      cells
        .slice(1)
        .map((__, c) => norm($(c).text()))
        .get()
        .filter(Boolean)
        .join(' – ')
    );
    if (!left || !right) return;
    const dates = [...right.matchAll(/(\d{1,2}\.\s*\d{1,2}\.\s*\d{4})/g)].map((m) =>
      parseCzechDate(m[1])
    );
    if (dates.length === 0 && !/\d{4}/.test(right)) return;
    rawItems.push({
      label: left,
      dateRange: right,
      startIso: dates[0] ?? null,
      endIso: dates[1] ?? dates[0] ?? null,
    });
  });

  const todayIso = new Date().toISOString().slice(0, 10);
  let nextAssigned = false;
  const milestones: AcademicMilestone[] = rawItems.map((item) => {
    const isCurrent =
      Boolean(item.startIso && item.endIso) &&
      item.startIso! <= todayIso &&
      todayIso <= item.endIso!;
    const isPast = Boolean(item.endIso) && item.endIso! < todayIso;
    let isNext = false;
    if (!nextAssigned && !isPast && !isCurrent && item.startIso && item.startIso > todayIso) {
      isNext = true;
      nextAssigned = true;
    }
    return {
      ...item,
      isCurrent,
      isPast,
      isNext,
    };
  });

  const qs = [
    obdobiId ? `obdobi=${encodeURIComponent(obdobiId)}` : '',
    facultyId ? `fakulta=${encodeURIComponent(facultyId)}` : 'fakulta=2',
    'lang=cz',
  ]
    .filter(Boolean)
    .join(';');

  return {
    fetchedAt: new Date().toISOString(),
    periodLabel: fallbackPeriodLabel,
    milestones,
    isUrl: `${IS_ORIGIN}/auth/student/harmonogram.pl?${qs}`,
  };
}

/**
 * Extracts top portal alerts from `/auth/?lang=cz` and unread IS mail count from `/auth/posta/slozka.pl?lang=cz`
 */
export function parsePortalAlertsAndMail(
  portalHtml: string,
  mailHtml: string
): { alerts: PortalAlert[]; unreadMailCount: number } {
  const alerts: PortalAlert[] = [];
  if (portalHtml) {
    const $ = loadHtml(portalHtml);
    $('.uis_msg, .upozorneni, .portal-alert, #stranka .warning, #stranka .info-box').each((idx, el) => {
      const $el = $(el);
      const text = norm($el.text());
      if (!text || text.length < 10 || text.length > 320) return;
      const link = $el.find('a[href]').first();
      const href = resolveIsUrl(link.attr('href'), '/auth/');
      const isWarn = $el.hasClass('ko') || $el.hasClass('warn') || /pozor|povinn|termín|upozorněn/i.test(text);
      alerts.push({
        id: `alert_${idx}`,
        title: norm(link.text()) || (isWarn ? 'Upozornění z IS' : 'Informace z portálu IS'),
        description: text,
        href,
        kind: isWarn ? 'warning' : 'info',
      });
    });
  }

  let unreadMailCount = 0;
  if (mailHtml) {
    const $m = loadHtml(mailHtml);
    const txt = norm($m.root().text());
    const m =
      txt.match(/Doručená[^()\d]{0,20}\((\d+)\)/i) ??
      txt.match(/Nepřečten(?:ých|é|o)\s*:?\s*(\d+)/i);
    if (m) unreadMailCount = Number(m[1]) || 0;
  }

  return { alerts: alerts.slice(0, 4), unreadMailCount };
}
