import * as cheerio from 'cheerio';
import { IS_ORIGIN } from '../isClient.js';

export type CheerioDoc = cheerio.CheerioAPI;
export type CheerioEl = ReturnType<CheerioDoc>;

export function loadHtml(html: string): CheerioDoc {
  return cheerio.load(html);
}

export function norm(s: string | null | undefined): string {
  return (s ?? '').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
}

export function multilineText($: CheerioDoc, el: CheerioEl): string {
  const clone = el.clone();
  clone.find('br').replaceWith('\n');
  return clone
    .text()
    .replace(/\u00a0/g, ' ')
    .split('\n')
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function parseNumber(s: string | null | undefined): number | null {
  const m = norm(s).match(/-?\d+(?:[.,]\d+)?/);
  return m ? Number(m[0].replace(',', '.')) : null;
}

export function paramFromUrl(href: string | null | undefined, param: string): string | null {
  if (!href) return null;
  const escaped = param.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const m = href.match(new RegExp(`[?;&]${escaped}=([^;&]+)`));
  return m ? decodeURIComponent(m[1]) : null;
}

export function resolveIsUrl(href: string | null | undefined, basePath = '/auth/'): string | null {
  if (!href) return null;
  const trimmed = href.trim();
  if (!trimmed || trimmed.startsWith('javascript:') || trimmed.startsWith('#')) return null;
  try {
    const resolved = new URL(trimmed, `${IS_ORIGIN}${basePath}`);
    if (resolved.origin !== IS_ORIGIN) return null;
    return resolved.toString();
  } catch {
    return null;
  }
}

export function resolveIsPath(href: string | null | undefined, basePath = '/auth/'): string | null {
  const full = resolveIsUrl(href, basePath);
  if (!full) return null;
  const u = new URL(full);
  return `${u.pathname}${u.search}`;
}

/** Parses "14.12.2026" or "14. 12. 2026" -> "2026-12-14" */
export function parseCzechDate(raw: string | null | undefined): string | null {
  const m = norm(raw).match(/(\d{1,2})\.\s*(\d{1,2})\.\s*(\d{4})/);
  if (!m) return null;
  const day = m[1].padStart(2, '0');
  const month = m[2].padStart(2, '0');
  const year = m[3];
  return `${year}-${month}-${day}`;
}

/** Parses "16.12.2026 15:00 (st)" -> "2026-12-16T15:00" */
export function parseCzechDateTime(raw: string | null | undefined): string | null {
  const text = norm(raw);
  const date = parseCzechDate(text);
  if (!date) return null;
  const tm = text.match(/(\d{1,2})[:.](\d{2})/);
  if (!tm) return `${date}T00:00`;
  return `${date}T${tm[1].padStart(2, '0')}:${tm[2]}`;
}

/** Parses "9.00" or "12:50" -> "09:00" / "12:50" */
export function parseDotTime(raw: string | null | undefined): string {
  const m = norm(raw).match(/(\d{1,2})[.:](\d{2})/);
  if (!m) return '';
  return `${m[1].padStart(2, '0')}:${m[2]}`;
}

export interface ParsedTable {
  $: CheerioDoc;
  el: CheerioEl;
  headers: string[];
  rows: CheerioEl[];
  col: (name: string) => number;
  colMatching: (pattern: RegExp) => number;
}

export function readTables($: CheerioDoc): ParsedTable[] {
  const out: ParsedTable[] = [];
  $('table').each((_, tableEl) => {
    const $table = $(tableEl);
    let $headRow = $table.children('thead').find('tr').first();
    if (!$headRow.length) {
      $headRow = $table.find('tr.zahlavi').first();
    }
    if (!$headRow.length) return;

    const headers: string[] = [];
    $headRow.children('th, td').each((__, cell) => {
      headers.push(norm($(cell).text()));
    });
    if (!headers.length) return;

    const rows: CheerioEl[] = [];
    const $tbodyRows = $table.children('tbody').length
      ? $table.children('tbody').children('tr')
      : $table.children('tr');

    $tbodyRows.each((__, tr) => {
      const $tr = $(tr);
      if ($tr.hasClass('zahlavi') || $tr.is($headRow)) return;
      const cellCount = $tr.children('td, th').length;
      if (cellCount === 0) return;
      const text = norm($tr.text());
      if (/^Nenalezena žádná vyhovující data/i.test(text)) return;
      rows.push($tr);
    });

    out.push({
      $,
      el: $table,
      headers,
      rows,
      col: (name: string) => headers.findIndex((h) => h.toLowerCase() === name.toLowerCase()),
      colMatching: (pattern: RegExp) => headers.findIndex((h) => pattern.test(h)),
    });
  });
  return out;
}

export function cellAt(row: CheerioEl, index: number): CheerioEl | null {
  if (index < 0) return null;
  const cells = row.children('td, th');
  if (index >= cells.length) return null;
  return cells.eq(index);
}

export function iconSysIds(el: CheerioEl): string[] {
  const ids: string[] = [];
  el.find('[data-sysid]').each((_, node) => {
    const id = node.attribs?.['data-sysid'];
    if (id) ids.push(id);
  });
  return ids;
}
