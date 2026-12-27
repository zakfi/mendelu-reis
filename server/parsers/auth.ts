import type { StudyInfo, UserSessionInfo } from '../../shared/types.js';
import {
  cellAt,
  iconSysIds,
  loadHtml,
  norm,
  paramFromUrl,
  readTables,
} from './html.js';

/**
 * Parses `/auth/student/moje_studium.pl?lang=cz` to discover personId, full name,
 * active study, all studies, and period id.
 */
export function parseMojeStudium(html: string, loginHint?: string): UserSessionInfo {
  const $ = loadHtml(html);

  // Person ID from .user-info link, photo src, or Osobní rozvrh link
  const personLink = $('.user-info a[href*="clovek.pl"]').attr('href')
    ?? $('a[href*="rozvrh_student="]').attr('href')
    ?? $('#pfp img[src*="foto.pl"]').attr('src')
    ?? $('a[href*="clovek.pl?id="]').first().attr('href');

  const personId =
    paramFromUrl(personLink, 'id') ??
    paramFromUrl(personLink, 'rozvrh_student') ??
    '';

  const name =
    norm($('.user-info a[href*="clovek.pl"]').first().text()) ||
    norm($('#header .right .info a').first().text()) ||
    loginHint ||
    'Student MENDELU';

  const studyLabel = norm($('.user-info .ident').first().text());

  // Discover studies table
  const studies: StudyInfo[] = [];
  const tables = readTables($);
  const studyTable = tables.find(
    (t) => t.col('Fakulta') >= 0 && t.col('Studium') >= 0
  );

  if (studyTable) {
    const colFac = studyTable.col('Fakulta');
    const colStud = studyTable.col('Studium');
    const colState = studyTable.colMatching(/Stav/i);

    for (const row of studyTable.rows) {
      const links = row.find('a[href*="studium="]');
      let studiumId = '';
      let obdobiId = '';
      links.each((_, a) => {
        const href = $(a).attr('href');
        const s = paramFromUrl(href, 'studium');
        const o = paramFromUrl(href, 'obdobi');
        if (s && !studiumId) studiumId = s;
        if (o && !obdobiId) obdobiId = o;
      });

      const faculty = norm(cellAt(row, colFac)?.text());
      const programme = norm(cellAt(row, colStud)?.text());
      const stateCell = cellAt(row, colState);
      const state = norm(stateCell?.text());
      const sysIds = stateCell ? iconSysIds(stateCell) : iconSysIds(row);
      const isActive =
        sysIds.some((id) => id.includes('aktivni')) ||
        /aktivn|probíh|řádn/i.test(state);

      if (studiumId) {
        studies.push({
          studiumId,
          obdobiId,
          faculty,
          programme,
          periodLabel: '',
          state: state || (isActive ? 'Aktivní' : ''),
          active: isActive,
        });
      }
    }
  }

  // Fallback: extract studium & obdobi from any portal link or #titulek
  const anyPortalHref =
    $('a[href*="terminy_seznam.pl"]').attr('href') ??
    $('a[href*="pruchod_studiem.pl"]').attr('href') ??
    $('a[href*="studium="]').first().attr('href');
  const fallbackStudium =
    $('input[name="studium"]').attr('value') ??
    paramFromUrl(anyPortalHref, 'studium') ??
    '';
  const fallbackObdobi =
    $('input[name="obdobi"]').attr('value') ??
    paramFromUrl(anyPortalHref, 'obdobi') ??
    '';

  const titulekClone = $('#titulek').clone();
  titulekClone.find('script, style, select, button').remove();
  const titulekText = norm(titulekClone.text());
  const periodMatch = titulekText.match(/období\s*[–-]\s*([^\n|<]{2,60})/i);
  const periodLabel = periodMatch ? norm(periodMatch[1]) : '';

  if (studies.length === 0 && fallbackStudium) {
    studies.push({
      studiumId: fallbackStudium,
      obdobiId: fallbackObdobi,
      faculty: studyLabel.split(' ')[0] || 'MENDELU',
      programme: studyLabel || 'Aktivní studium',
      periodLabel,
      state: 'Aktivní',
      active: true,
    });
  }

  // Fill missing obdobiId / periodLabel
  for (const s of studies) {
    if (!s.obdobiId && fallbackObdobi) s.obdobiId = fallbackObdobi;
    if (!s.periodLabel && periodLabel) s.periodLabel = periodLabel;
  }

  const activeStudy =
    studies.find((s) => s.active) ??
    studies[0] ?? {
      studiumId: fallbackStudium,
      obdobiId: fallbackObdobi,
      faculty: 'MENDELU',
      programme: studyLabel || 'Studium',
      periodLabel,
      state: 'Aktivní',
      active: true,
    };

  return {
    authenticated: true,
    demo: false,
    personId,
    name,
    login: loginHint,
    studyLabel: studyLabel || `${activeStudy.faculty} ${activeStudy.programme}`.trim(),
    activeStudy,
    studies,
    photoUrl: personId ? `/api/people/${encodeURIComponent(personId)}/photo` : null,
  };
}
