import type { PersonProfile, PersonSummary } from '../../shared/types.js';
import { IS_ORIGIN } from '../isClient.js';
import { cellAt, loadHtml, multilineText, norm, paramFromUrl, readTables } from './html.js';

/**
 * Parses `/auth/lide/index.pl` search result HTML
 */
export function parsePeopleSearch(html: string): PersonSummary[] {
  const $ = loadHtml(html);
  const results: PersonSummary[] = [];
  const seen = new Set<string>();

  const tables = readTables($);
  for (const tbl of tables) {
    const colName = tbl.colMatching(/Jméno|Osoba|Příjmení/i);
    if (colName < 0) continue;
    const colDept = tbl.colMatching(/Pracoviště|Fakulta|Zařazení/i);
    const colRole = tbl.colMatching(/Vztah|Funkce|Role/i);
    const colEmail = tbl.colMatching(/E-?mail/i);

    for (const row of tbl.rows) {
      const link = row.find('a[href*="clovek.pl"]').first();
      const id = paramFromUrl(link.attr('href'), 'id');
      if (!id || seen.has(id)) continue;
      seen.add(id);

      const name = norm(link.text()) || norm(cellAt(row, colName)?.text());
      if (!name) continue;

      results.push({
        id,
        name,
        department: norm(cellAt(row, colDept)?.text()),
        role: norm(cellAt(row, colRole)?.text()),
        email: norm(cellAt(row, colEmail)?.text()),
        photoUrl: `/api/people/${encodeURIComponent(id)}/photo`,
      });
    }
  }

  // Fallback: extract any clovek.pl links inside #stranka if table format differs
  if (results.length === 0) {
    $('#stranka a[href*="clovek.pl"]').each((_, a) => {
      const href = $(a).attr('href');
      const id = paramFromUrl(href, 'id');
      const name = norm($(a).text());
      if (!id || !name || seen.has(id)) return;
      seen.add(id);
      results.push({
        id,
        name,
        department: '',
        role: '',
        email: '',
        photoUrl: `/api/people/${encodeURIComponent(id)}/photo`,
      });
    });
  }

  return results.slice(0, 40);
}

/**
 * Parses `/auth/lide/clovek.pl?id=<ID>;lang=cz`
 */
export function parsePersonProfile(html: string, id: string): PersonProfile {
  const $ = loadHtml(html);
  const kv: Record<string, string> = {};

  $('table tr').each((_, tr) => {
    const cells = $(tr).children('td, th');
    if (cells.length >= 2) {
      const k = norm(cells.eq(0).text()).replace(/:$/, '').toLowerCase();
      const v = multilineText($, cells.eq(1));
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

  const name =
    norm($('h1, h2, .vizitka-jmeno').first().text()) ||
    pick(/^jméno|^osoba/i) ||
    `Osoba #${id}`;

  const mailto = $('a[href^="mailto:"]').first().attr('href')?.replace(/^mailto:/i, '') ?? '';
  const email = mailto || pick(/e-?mail/i).match(/[\w.+-]+@[\w.-]+\.\w+/)?.[0] || '';
  const login = pick(/uživatelské jméno|login|učo/i) || (email.endsWith('@mendelu.cz') ? email.split('@')[0] : '');
  const phone = pick(/telefon|tel\./i);
  const office = pick(/místnost|kancelář|pracovna/i);
  const consultationHours = pick(/konzultační hodiny|konzultace/i);

  const deptRaw = pick(/pracoviště|fakulta|ústav/i);
  const departments = deptRaw ? deptRaw.split('\n').map(norm).filter(Boolean) : [];
  const roleRaw = pick(/funkce|zařazení|vztah|studium/i);
  const roles = roleRaw ? roleRaw.split('\n').map(norm).filter(Boolean) : [];

  return {
    id,
    name,
    login,
    email,
    phone,
    office,
    departments,
    roles,
    consultationHours,
    photoUrl: `/api/people/${encodeURIComponent(id)}/photo`,
    teamsUrl: email ? `https://teams.microsoft.com/l/chat/0/0?users=${encodeURIComponent(email)}` : null,
    isUrl: `${IS_ORIGIN}/auth/lide/clovek.pl?id=${encodeURIComponent(id)};lang=cz`,
  };
}
