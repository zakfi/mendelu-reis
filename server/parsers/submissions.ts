import type {
  SubmissionBucket,
  SubmissionDetailPayload,
  SubmissionFeedbackRow,
  SubmissionItem,
  SubmissionUploadedFile,
} from '../../shared/types.js';
import { IS_ORIGIN } from '../isClient.js';
import {
  cellAt,
  loadHtml,
  multilineText,
  norm,
  paramFromUrl,
  parseCzechDateTime,
  readTables,
  resolveIsPath,
  resolveIsUrl,
} from './html.js';

const BASE = '/auth/student/odevzdavarny.pl';

function detectBucket(tableEl: ReturnType<ReturnType<typeof loadHtml>>): SubmissionBucket | null {
  let cur = tableEl.prev();
  let steps = 0;
  while (cur.length && steps < 6) {
    const t = norm(cur.text()).toLowerCase();
    if (t.includes('kam mohu odevzdávat')) return 'open';
    if (t.includes('s odevzdanými soubory')) return 'submitted';
    if (t.includes('kam nemohu odevzdávat')) return 'closed';
    cur = cur.prev();
    steps++;
  }
  return null;
}

/**
 * Parses `/auth/student/odevzdavarny.pl?lang=cz`
 */
export function parseSubmissions(html: string): {
  open: SubmissionItem[];
  submitted: SubmissionItem[];
  closed: SubmissionItem[];
} {
  const $ = loadHtml(html);
  const tables = readTables($);

  const open: SubmissionItem[] = [];
  const submitted: SubmissionItem[] = [];
  const closed: SubmissionItem[] = [];

  let fallbackIndex = 0;
  for (const tbl of tables) {
    if (tbl.col('Název předmětu') < 0 && tbl.col('Předmět') < 0) continue;
    if (tbl.col('Název') < 0) continue;

    let bucket = detectBucket(tbl.el);
    if (!bucket) {
      if (tbl.col('Vkládat soubory') >= 0) bucket = 'open';
      else if (tbl.col('Body') >= 0) bucket = 'submitted';
      else bucket = 'closed';
    }

    const colSubject = tbl.col('Název předmětu') >= 0 ? tbl.col('Název předmětu') : tbl.col('Předmět');
    const colTitle = tbl.col('Název');
    const colType = tbl.col('Typ');
    const colFor = tbl.colMatching(/Vypsáno pro/i);
    const colDeadline = tbl.col('Dokdy');
    const colTopic = tbl.col('Téma');
    const colFiles = tbl.colMatching(/Počet souborů/i);
    const colPoints = tbl.col('Body');
    const colOpen = tbl.colMatching(/Otevřená/i);
    const colTeacher = tbl.col('Vypsal');
    const colInstr = tbl.col('Pokyny');

    for (const row of tbl.rows) {
      const title = norm(cellAt(row, colTitle)?.text());
      const subject = norm(cellAt(row, colSubject)?.text());
      if (!title && !subject) continue;

      const detailHref = row.find('a[href*="podrobnosti=1"]').first().attr('href');
      const uploadHref = row.find('a[href*="odevzdavarny_odevzdani.pl"]').first().attr('href');
      const id =
        paramFromUrl(detailHref, 'odevzdavarna') ??
        paramFromUrl(uploadHref, 'odevzdavarna') ??
        `sub_${fallbackIndex++}`;

      const deadline = norm(cellAt(row, colDeadline)?.text());
      const openText = norm(cellAt(row, colOpen)?.text()).toLowerCase();
      const isOpen = bucket === 'open' || openText === 'ano' || openText.includes('otevř');

      const topicCell = cellAt(row, colTopic);
      const instrCell = cellAt(row, colInstr);
      const topic = topicCell
        ? multilineText($, topicCell)
            .split('\n')
            .map((l) => l.replace(/^[•-]\s*/, '').trim())
            .filter(Boolean)
            .join(' · ')
        : '';
      let instructions = instrCell ? multilineText($, instrCell) : '';
      if ((!instructions || /^pokyny$/i.test(instructions)) && instrCell) {
        const onclick =
          instrCell.find('[onclick]').first().attr('onclick') ??
          instrCell.attr('onclick') ??
          '';
        const popupMatch = onclick.match(/open_fixed\s*\([^,]+,\s*(['"])([\s\S]*?)\1/);
        if (popupMatch) {
          const decoded = popupMatch[2]
            .replace(/\\'/g, "'")
            .replace(/\\"/g, '"')
            .replace(/\\n/g, '\n');
          const $p = loadHtml(`<div>${decoded}</div>`);
          instructions = multilineText($p, $p('div').first());
        }
      }

      const item: SubmissionItem = {
        id,
        bucket,
        subject,
        title,
        type: norm(cellAt(row, colType)?.text()),
        assignedFor: norm(cellAt(row, colFor)?.text()),
        deadline,
        deadlineIso: parseCzechDateTime(deadline),
        topic,
        filesCount: norm(cellAt(row, colFiles)?.text()),
        points: norm(cellAt(row, colPoints)?.text()),
        isOpen,
        teacher: norm(cellAt(row, colTeacher)?.text()),
        instructions,
        detailUrl: resolveIsUrl(detailHref, BASE),
        uploadUrl: resolveIsUrl(uploadHref, BASE),
      };

      if (bucket === 'open') open.push(item);
      else if (bucket === 'submitted') submitted.push(item);
      else closed.push(item);
    }
  }

  return { open, submitted, closed };
}

/**
 * Parses uploaded files (`odevzdavarny_odevzdani.pl`) + teacher feedback (`odevzdavarny.pl?...;podrobnosti={S}`)
 */
export function parseSubmissionDetail(
  id: string,
  filesHtml: string,
  feedbackHtml: string,
  isUrl: string
): SubmissionDetailPayload {
  const meta: Record<string, string> = {};
  const files: SubmissionUploadedFile[] = [];
  const feedback: SubmissionFeedbackRow[] = [];

  if (filesHtml) {
    const $ = loadHtml(filesHtml);
    $('table tr').each((_, tr) => {
      const cells = $(tr).children('td, th');
      if (cells.length === 2 && !$(tr).closest('thead').length) {
        const k = norm(cells.eq(0).text()).replace(/:$/, '');
        const v = norm(cells.eq(1).text());
        if (k && v && k.length < 40 && !meta[k]) meta[k] = v;
      }
    });

    for (const tbl of readTables($)) {
      const colFile = tbl.colMatching(/^Soubor|Název/i);
      if (colFile < 0 || (tbl.colMatching(/Velikost|Vloženo/i) < 0)) continue;
      const colName = tbl.col('Název');
      const colFileName = tbl.col('Soubor') >= 0 ? tbl.col('Soubor') : colName;
      const colDesc = tbl.colMatching(/Popis|Komentář/i);
      const colSize = tbl.colMatching(/Velikost/i);
      const colDate = tbl.colMatching(/Vloženo|Datum/i);
      const colAuthor = tbl.colMatching(/Vložil|Autor/i);

      for (const row of tbl.rows) {
        const fileName = norm(cellAt(row, colFileName)?.text());
        const name = norm(cellAt(row, colName)?.text()) || fileName;
        if (!name && !fileName) continue;
        const dlHref = row.find('a[href*="stahnuti="]').first().attr('href');
        files.push({
          name,
          fileName: fileName || name,
          description: norm(cellAt(row, colDesc)?.text()),
          size: norm(cellAt(row, colSize)?.text()),
          uploadedAt: norm(cellAt(row, colDate)?.text()),
          author: norm(cellAt(row, colAuthor)?.text()),
          downloadPath: resolveIsPath(dlHref, '/auth/student/odevzdavarny_odevzdani.pl'),
        });
      }
    }
  }

  if (feedbackHtml) {
    const $f = loadHtml(feedbackHtml);
    for (const tbl of readTables($f)) {
      if (tbl.colMatching(/Body|Text|Stav|Udělil/i) < 0) continue;
      const colState = tbl.col('Stav');
      const colWhen = tbl.colMatching(/Kdy|Uděleno|Datum/i);
      const colBy = tbl.colMatching(/Kým|Udělil/i);
      const colPts = tbl.col('Body');
      const colText = tbl.colMatching(/^Text|Komentář|Hodnocení/i);

      for (const row of tbl.rows) {
        const pts = norm(cellAt(row, colPts)?.text());
        const txtCell = cellAt(row, colText);
        const comment = txtCell ? multilineText($f, txtCell) : '';
        const state = norm(cellAt(row, colState)?.text());
        if (!pts && !comment && !state) continue;
        feedback.push({
          state,
          when: norm(cellAt(row, colWhen)?.text()),
          by: norm(cellAt(row, colBy)?.text()),
          points: pts,
          comment,
        });
      }
    }
  }

  return {
    id,
    meta,
    files,
    feedback,
    isUrl: isUrl || `${IS_ORIGIN}/auth/student/odevzdavarny.pl?lang=cz`,
  };
}
