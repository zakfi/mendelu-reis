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
 * Parses one page of `/auth/dok_server/slozka.pl?ds=1;id=<FOLDER>;lang=cz`
 */
export function parseFolderPage(
  html: string,
  folderId: string
): FolderPayload & { pages: number } {
  const $ = loadHtml(html);

  const title =
    norm($('h1, h2, .breadcrumb-item.active').last().text()) ||
    norm($('title').text()) ||
    `Složka #${folderId}`;

  // Discover subfolders
  const subfolders: FolderSubfolder[] = [];
  const seenSub = new Set<string>();
  $('a[href*="slozka.pl"]').each((_, a) => {
    const href = $(a).attr('href') ?? '';
    const subId = paramFromUrl(href, 'id');
    const name = norm($(a).text());
    if (
      subId &&
      subId !== folderId &&
      !seenSub.has(subId) &&
      name &&
      !/^(zpět|nahoru|kořen|dokumentový server|složka)$/i.test(name) &&
      !$(a).closest('nav.breadcrumb, ol.breadcrumb').length
    ) {
      seenSub.add(subId);
      subfolders.push({ id: subId, name });
    }
  });

  const tables = readTables($);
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
        const titleHint = a.attr('title') ?? a.text();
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

      // Secondary attachments (pril=1)
      row.find('a[href*="download="][href*="pril="]').each((_, attEl) => {
        const $att = $(attEl);
        const attHref = resolveIsPath($att.attr('href'), BASE);
        if (!attHref) return;
        const attName = norm($att.attr('title') || $att.text()) || `Příloha (${name})`;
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

  // Document count & pagination
  const pageText = norm($.root().text());
  const totalMatch = pageText.match(/Celkem\s+(\d+)\s+(?:dokument|soubor|polož)/i);
  const total = totalMatch ? Number(totalMatch[1]) : null;

  let pages = 1;
  $('a[href*="str="]').each((_, a) => {
    const p = Number(paramFromUrl($(a).attr('href'), 'str'));
    if (Number.isFinite(p) && p > pages) pages = p;
  });

  return {
    folderId,
    title,
    total,
    files,
    subfolders,
    pages: Math.min(pages, 10), // safety cap
  };
}
