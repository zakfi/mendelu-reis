import type { FolderFile, FolderPayload, FolderSubfolder } from '../../shared/types.js';
import {
  cellAt,
  loadHtml,
  norm,
  paramFromUrl,
  parseCzechDate,
  readTables,
  resolveIsPath,
} from './html.js';

const BASE = '/auth/dok_server/slozka.pl';

/**
 * Parses one page of `/auth/dok_server/slozka.pl?id=<FOLDER>;typ=mod;on=<N>;lang=cz`
 */
export function parseFolderPage(
  html: string,
  folderId: string
): FolderPayload & { pages: number } {
  const $ = loadHtml(html);

  // Live IS puts the real folder name in `.small`: "...které jsou ve složce <NAME>. Správci této složky..."
  const smallText = norm($('#stranka .small').first().text());
  const fromSmall =
    smallText.match(/ve složce\s+(.+?)\.\s*(?:Správci|Pokud|$)/i)?.[1]?.trim() ?? '';

  const isGenericHeading = (t: string) =>
    !t ||
    /^(?:strom dokumentů|zobrazení dokumentů|operace ve složce|dokumentový server|univerzitní informační systém)$/i.test(
      t
    );

  let cleanHeading = '';
  $('#stranka main > b, #stranka > b, h1, h2, .breadcrumb-item.active').each((_, el) => {
    if (cleanHeading) return;
    const t = norm($(el).text());
    if (!isGenericHeading(t)) cleanHeading = t;
  });

  const pageTitle = norm($('title').text());
  const title =
    fromSmall ||
    cleanHeading ||
    (!isGenericHeading(pageTitle) ? pageTitle : '') ||
    `Složka #${folderId}`;

  const tables = readTables($);

  // 1. Subfolders table: columns "Název" + "Vstup do složky" (link only wraps an icon!)
  const subfolders: FolderSubfolder[] = [];
  const seenSub = new Set<string>();
  const subTable = tables.find(
    (t) => t.col('Název') >= 0 && t.colMatching(/Vstup do složky/i) >= 0
  );
  if (subTable) {
    const colName = subTable.col('Název');
    for (const row of subTable.rows) {
      const href = row.find('a[href*="slozka.pl"]').first().attr('href') ?? '';
      const subId = paramFromUrl(href, 'id');
      const name = norm(cellAt(row, colName)?.text());
      if (subId && subId !== folderId && name && !seenSub.has(subId)) {
        seenSub.add(subId);
        subfolders.push({ id: subId, name });
      }
    }
  }

  // Fallback for non-table subfolder links with visible text
  if (subfolders.length === 0) {
    $('#stranka a[href*="slozka.pl"]').each((_, a) => {
      const $a = $(a);
      if ($a.closest('ul.paginator, nav.breadcrumb, ol.breadcrumb').length) return;
      const href = $a.attr('href') ?? '';
      if (href.includes('download=')) return;
      const subId = paramFromUrl(href, 'id');
      const name = norm($a.text());
      if (
        subId &&
        subId !== folderId &&
        !seenSub.has(subId) &&
        name &&
        !/^(zpět|nahoru|kořen|dokumentový server|složka|x|\d+\s*[–-]\s*\d+)$/i.test(name)
      ) {
        seenSub.add(subId);
        subfolders.push({ id: subId, name });
      }
    });
  }

  // 2. Files tables: columns "Název" + "Vložil"
  const fileTables = tables.filter((t) => t.col('Název') >= 0 && t.col('Vložil') >= 0);

  const files: FolderFile[] = [];
  for (const tbl of fileTables) {
    const colName = tbl.col('Název');
    const colComment = tbl.col('Komentář');
    const colAuthor = tbl.col('Vložil');
    const colDate = tbl.col('Datum dokumentu');
    const colMod = tbl.col('Modifikace');

    for (const row of tbl.rows) {
      const name = norm(cellAt(row, colName)?.text());
      if (!name) continue;

      const comment = norm(cellAt(row, colComment)?.text());
      const author = norm(cellAt(row, colAuthor)?.text());
      const date = parseCzechDate(cellAt(row, colDate)?.text());
      const modified = parseCzechDate(cellAt(row, colMod)?.text());

      const mainDownload = row
        .find('a[href*="download="]')
        .filter((_, el) => !($(el).attr('href') ?? '').includes('pril='))
        .first();
      const viewLink = row.find('a[href*="dokumenty_cteni.pl"]').first();

      const extractMime = (a: ReturnType<typeof mainDownload.first>) => {
        const attr = a.find('[data-mime]').first().attr('data-mime');
        if (attr) return attr.toLowerCase();
        const titleHint = a.find('[title]').first().attr('title') ?? a.attr('title') ?? a.text();
        const m = titleHint.match(/\b(pdf|pptx?|docx?|xlsx?|zip|rar|txt|csv|png|jpe?g|mp4|html)\b/i);
        return m ? m[1].toLowerCase() : 'file';
      };

      files.push({
        name,
        comment,
        author,
        date,
        modified,
        downloadPath: resolveIsPath(mainDownload.attr('href'), BASE),
        viewPath: resolveIsPath(viewLink.attr('href'), BASE),
        mimeType: mainDownload.length ? extractMime(mainDownload) : 'note',
      });

      // Secondary attachments (pril=1): filename sits on [data-mime] title/aria-label
      row.find('a[href*="download="][href*="pril="]').each((_, attEl) => {
        const $att = $(attEl);
        const attHref = resolveIsPath($att.attr('href'), BASE);
        if (!attHref) return;
        const mimeNode = $att.find('[data-mime]').first();
        const attName =
          norm(
            mimeNode.attr('title') ||
              mimeNode.attr('aria-label') ||
              $att.attr('title') ||
              $att.text()
          ) || `Příloha k „${name}“`;
        files.push({
          name: attName,
          comment: '',
          author,
          date,
          modified,
          downloadPath: attHref,
          viewPath: null,
          mimeType: extractMime($att),
          attachmentOf: name,
        });
      });
    }
  }

  // 3. Total document count & pagination (`ul.paginator a[href*="on="]`)
  const pageText = norm($.root().text());
  const totalMatch =
    pageText.match(/dokumenty\s*\(\d+\s*-\s*\d+\s*z\s*(\d+)\)/i) ??
    pageText.match(/Celkem\s+(\d+)\s+(?:dokument|soubor|polož)/i);
  const total = totalMatch ? Number(totalMatch[1]) : null;

  let maxOn = 0;
  $('ul.paginator a[href*="on="]').each((_, a) => {
    const onVal = Number(paramFromUrl($(a).attr('href'), 'on'));
    if (Number.isFinite(onVal) && onVal > maxOn) maxOn = onVal;
  });

  return {
    folderId,
    title,
    total,
    files,
    subfolders,
    pages: Math.min(maxOn + 1, 6), // up to 60 files per folder
  };
}
