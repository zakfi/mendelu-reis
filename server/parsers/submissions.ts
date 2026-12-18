import type { SubmissionBucket, SubmissionItem } from '../../shared/types.js';
import {
  cellAt,
  loadHtml,
  multilineText,
  norm,
  paramFromUrl,
  parseCzechDateTime,
  readTables,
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
      const instructions = instrCell ? multilineText($, instrCell) : '';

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
