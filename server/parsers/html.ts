import * as cheerio from 'cheerio';
import { IS_ORIGIN } from '../isClient.js';

export type CheerioDoc = cheerio.CheerioAPI;
export type CheerioEl = ReturnType<CheerioDoc>;

export function loadHtml(html: string): CheerioDoc {
  const $ = cheerio.load(html);
  // IS puts inline scripts right before and inside its tables, and .text() would return their source
  $('script, style, template').remove();
  return $;
}

export function norm(s: string | null | undefined): string {
  return (s ?? '').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
}

/**
 * Converts rich IS HTML (including nested tables, <br>, paragraphs, lists) into clean,
 * readable multi-line text without glued words/rows or leaked <script> blocks.
 */
export function multilineText($: CheerioDoc, el: CheerioEl): string {
  const clone = el.clone();
  clone.find('script, style').remove();
  clone.find('br').replaceWith('\n');

  // Separate sibling table cells with a space so "1." + "Člověk" becomes "1. Člověk"
  clone.find('td, th').each((_, cell) => {
    const $cell = $(cell);
    if ($cell.next('td, th').length) {
      $cell.append(' ');
    }
  });

  // Insert newlines after block elements and table rows
  clone.find('tr, p, div, li, h1, h2, h3, h4, h5, h6').each((_, node) => {
    $(node).prepend('\n').append('\n');
  });

  const raw = clone.text().replace(/\u00a0/g, ' ');
  const lines = raw
    .split('\n')
    .map((line) =>
      line
        .replace(/[ \t]+/g, ' ')
        .replace(/\s+--\s+/g, ' – ')
        .trim()
    )
    .filter((line) => Boolean(line) && !/^--\s*obsah této položky nebyl definován\s*--$/i.test(line));

  // Format numbered/lettered syllabus items and leading dashes nicely
  const formatted: string[] = [];
  for (const line of lines) {
    // Fix glued "1.Text" or "a.Text" or "-Text"
    let clean = line
      .replace(/^(\d+\.)(?=\S)/, '$1 ')
      .replace(/^([a-z]\.)(?=\S)/, '$1 ')
      .replace(/^-(?=[A-ZÁČĎÉĚÍŇÓŘŠŤÚŮÝŽa-záčďéěíňóřšťúůýž])/, '• ');

    // Add subtle visual break before top-level numbered sections (except first line)
    if (formatted.length > 0 && /^\d+\.\s/.test(clean)) {
      formatted.push('');
    }
    // Indent sub-items a., b., c.
    if (/^[a-z]\.\s/.test(clean)) {
      clean = `  ${clean}`;
    }
    formatted.push(clean);
  }

  return formatted.join('\n').replace(/\n{3,}/g, '\n\n').trim();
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
  // Strip the date first, otherwise "16.12." itself matches the HH.MM pattern
  const rest = text.replace(/^.*?\d{1,2}\.\s*\d{1,2}\.\s*\d{4}/, '');
  const tm = rest.match(/(\d{1,2})[:.](\d{2})/);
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
    const hiddenCols = new Set<number>();
    $headRow.children('th, td').each((idx, cell) => {
      const $c = $(cell);
      const style = ($c.attr('style') ?? '').toLowerCase();
      if ($c.hasClass('hidden') || $c.hasClass('skryty') || /display\s*:\s*none/.test(style)) {
        hiddenCols.add(idx);
      }
      headers.push(norm($c.text()));
    });
    if (!headers.length) return;

    const rows: CheerioEl[] = [];
    const $tbodyRows = $table.children('tbody').length
      ? $table.children('tbody').children('tr')
      : $table.children('tr');

    $tbodyRows.each((__, tr) => {
      const $tr = $(tr);
      if ($tr.hasClass('zahlavi') || $tr.hasClass('jstm-toolbox') || $tr.is($headRow)) return;
      const cellCount = $tr.children('td, th').length;
      if (cellCount === 0) return;
      const text = norm($tr.text());
      if (/^Nenalezena žádná vyhovující data/i.test(text)) return;
      rows.push($tr);
    });

    const findCol = (pred: (h: string) => boolean): number => {
      const visIdx = headers.findIndex((h, idx) => !hiddenCols.has(idx) && pred(h));
      if (visIdx >= 0) return visIdx;
      return headers.findIndex((h) => pred(h));
    };

    out.push({
      $,
      el: $table,
      headers,
      rows,
      col: (name: string) => findCol((h) => h.toLowerCase() === name.toLowerCase()),
      colMatching: (pattern: RegExp) => findCol((h) => pattern.test(h)),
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
