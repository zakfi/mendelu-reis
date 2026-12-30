import { describe, expect, it } from 'vitest';
import { assertReadOnlyIsUrl, ensureLangCz, isLoginHtml, UnsafeIsUrlError } from '../server/isClient.js';
import { parseAcademicTimeline, parseStoredCertificates } from '../server/parsers/admin.js';
import { parseMojeStudium } from '../server/parsers/auth.js';
import {
  parseExamBlockReasons,
  parseExamClassmates,
  parseExamDetail,
  parseExamHistoryTab2,
  parseExamListTab1,
  parseSubjectsWithoutTermsTab3,
} from '../server/parsers/exams.js';
import { parseFolderPage, parseNewDocuments } from '../server/parsers/files.js';
import { parsePeopleSearch, parsePersonProfile } from '../server/parsers/people.js';
import { parseStudyPlan, parseThesis } from '../server/parsers/plan.js';
import { generateScheduleIcs, parseScheduleList, parseTeachingWeeks } from '../server/parsers/schedule.js';
import {
  parseContinuousAssessment,
  parseEindex,
  parseETests,
  parseFacultyIdFromHodnoceni,
  parsePassRate,
  parseSyllabus,
} from '../server/parsers/subjects.js';
import { parseSubmissionDetail, parseSubmissions } from '../server/parsers/submissions.js';

describe('isClient safety & helpers', () => {
  it('enforces lang=cz on IS paths', () => {
    expect(ensureLangCz('/auth/student/moje_studium.pl')).toBe(
      'https://is.mendelu.cz/auth/student/moje_studium.pl?lang=cz'
    );
    expect(ensureLangCz('/auth/student/list.pl?studium=123;lang=en')).toBe(
      'https://is.mendelu.cz/auth/student/list.pl?studium=123;lang=cz'
    );
  });

  it('blocks mutating GET urls in read-only fetcher', () => {
    expect(() =>
      assertReadOnlyIsUrl('https://is.mendelu.cz/auth/student/terminy_seznam.pl?termin=12;prihlasit_ihned=1')
    ).toThrow(UnsafeIsUrlError);
    expect(() =>
      assertReadOnlyIsUrl('https://is.mendelu.cz/auth/student/terminy_seznam.pl?termin=12;odhlasit_ihned=1')
    ).toThrow(UnsafeIsUrlError);
    expect(() =>
      assertReadOnlyIsUrl('https://is.mendelu.cz/auth/student/list.pl?predmet_e=12;email_on=1')
    ).toThrow(UnsafeIsUrlError);
    expect(() => assertReadOnlyIsUrl('https://evil.example.com/auth/')).toThrow(UnsafeIsUrlError);
  });

  it('detects IS login HTML on expired session', () => {
    expect(isLoginHtml('<form action="/system/login.pl"><input name="credential_1" /></form>')).toBe(true);
    expect(isLoginHtml('<title>Portál studenta</title>')).toBe(false);
  });
});

describe('HTML parsers for IS MENDELU', () => {
  it('parses moje_studium.pl identity and active study', () => {
    const html = `
      <div class="user-info">
        <a href="/auth/lide/clovek.pl?id=123456">Jan Testovací</a>
        <div class="ident">PEF B-OAI prez [sem 3, roč 2]</div>
      </div>
      <div id="titulek">Portál studenta období – ZS 2026/2027 - PEF</div>
      <table>
        <thead><tr><th>Zvolit</th><th>Fakulta</th><th>Studium</th><th>Stav studia</th></tr></thead>
        <tbody>
          <tr>
            <td><a href="/auth/student/studium.pl?studium=654321;obdobi=245">Zvolit</a></td>
            <td>PEF</td>
            <td>Otevřená informatika</td>
            <td><span data-sysid="stav-aktivni"></span>Aktivní</td>
          </tr>
        </tbody>
      </table>
    `;
    const user = parseMojeStudium(html, 'xtest');
    expect(user.personId).toBe('123456');
    expect(user.name).toBe('Jan Testovací');
    expect(user.activeStudy.studiumId).toBe('654321');
    expect(user.activeStudy.obdobiId).toBe('245');
    expect(user.studies).toHaveLength(1);
  });

  it('parses schedule dated list (typ_vypisu=konani) and generates .ics', () => {
    const html = `
      <div>Platnost: 21. 9. 2026 - 20. 12. 2026 Poslední změna: 14. 12. 2026 09:00</div>
      <table id="tmtab_1">
        <tr class="zahlavi">
          <th>Den</th><th>Od</th><th>Do</th><th>Předmět</th><th>Kód</th><th>Fak.</th>
          <th>Akce</th><th>Místnost</th><th>Vyučující</th><th>Omezení</th><th>Kapacita</th>
        </tr>
        <tr>
          <td>Po 14.12.2026</td><td>9.00</td><td>10.50</td>
          <td><a href="/auth/katalog/syllabus.pl?predmet=101">Algoritmizace</a></td>
          <td>EBC-ALG</td><td>PEF</td><td>Přednáška</td>
          <td><a href="/auth/mistnosti/?zobrazit_mistnost=Q01">Q01</a></td>
          <td><i><a href="/auth/lide/clovek.pl?id=501">Dvořák P.</a></i></td>
          <td>2b-oi1</td><td>80/100</td>
        </tr>
      </table>
    `;
    const parsed = parseScheduleList(html);
    expect(parsed.events).toHaveLength(1);
    expect(parsed.events[0]).toMatchObject({
      date: '2026-12-14',
      startTime: '09:00',
      endTime: '10:50',
      subjectId: '101',
      subjectCode: 'EBC-ALG',
      type: 'lecture',
      room: 'Q01',
      teacherId: '501',
    });

    const ics = generateScheduleIcs(parsed.events);
    expect(ics).toContain('BEGIN:VCALENDAR');
    expect(ics).toContain('DTSTART;TZID=Europe/Prague:20261214T090000');
    expect(ics).toContain('LOCATION:Q01');
  });

  it('parses teaching weeks without leaking script or table text into periodLabel', () => {
    const html = `
      <div id="stranka">
        Období: ZS 2026/2027 - PEF, 21. 9. 2026 - 20. 12. 2026
        <script><!-- $(document).ready(function() { $("#tmtab_1").tm(); }) //--></script>
        <table id="tmtab_1">
          <tr class="zahlavi"><th>Číslo týdne</th><th>Od</th><th>Do</th><th>Kalendářní týden</th></tr>
          <tr><td>13. týden</td><td>14.12.2026</td><td>20.12.2026</td><td>lichý</td></tr>
        </table>
      </div>
    `;
    const { periodLabel, weeks } = parseTeachingWeeks(html);
    expect(periodLabel).toBe('ZS 2026/2027 - PEF, 21. 9. 2026 - 20. 12. 2026');
    expect(weeks).toHaveLength(1);
    expect(weeks[0]).toMatchObject({ weekNumber: 13, from: '2026-12-14', to: '2026-12-20', parity: 'odd' });
  });

  it('parses exam sections and validated one-click links', () => {
    const html = `
      <h3>Kde jsem přihlášen?</h3>
      <table>
        <tr class="zahlavi">
          <th>Poř.</th><th>Kód</th><th>Předmět</th><th>Období</th><th>Datum termínu</th>
          <th>Kde</th><th>Druh (forma)</th><th>Vypsal</th><th>Přihlášeno</th><th>Typ termínu</th>
          <th>Přihlašování od/do, Odhlašování do</th><th>Info</th><th>Odhlásit</th>
        </tr>
        <tr>
          <td>1</td><td>EBC-DBS</td><td><a href="/auth/katalog/syllabus.pl?predmet=102">Databázové systémy</a></td>
          <td>ZS 2026</td><td>18.12.2026 15:00 (pá)</td><td>Q01 (ČP)</td><td>zkouška</td>
          <td>Procházková E.</td><td>42/60</td>
          <td><span data-sysid="termin-radny"></span></td>
          <td>01.12.2026 08:00<br/>17.12.2026 12:00<br/>17.12.2026 12:00</td>
          <td><a href="terminy_info.pl?termin=555">Info</a></td>
          <td><a href="terminy_seznam.pl?termin=555;odhlasit_ihned=1">Odhlásit</a></td>
        </tr>
      </table>
      <h3>Kam se mohu přihlásit?</h3>
      <table>
        <tr class="zahlavi">
          <th>Poř.</th><th>Stav</th><th>Kód</th><th>Předmět</th><th>Datum termínu</th>
          <th>Kde</th><th>Druh (forma)</th><th>Vypsal</th><th>Přihlášeno</th><th>Typ termínu</th>
          <th>Přihlašování od/do, Odhlašování do</th><th>Přihlásit</th>
        </tr>
        <tr>
          <td>1</td><td><span data-sysid="termin-nevhodny"></span></td><td>EBC-ALG</td>
          <td>Algoritmizace</td><td>21.12.2026 09:00 (po)</td><td>Q02</td><td>zkouška</td>
          <td>Dvořák P.</td><td>18/40</td><td><span data-sysid="termin-radny"></span></td>
          <td>01.12.2026 08:00<br/>20.12.2026 18:00<br/>20.12.2026 18:00</td>
          <td><a href="terminy_seznam.pl?termin=556;prihlasit_ihned=1">Přihlásit</a></td>
        </tr>
      </table>
    `;
    const res = parseExamListTab1(html, '654321', '245');
    expect(res.registered).toHaveLength(1);
    expect(res.registered[0].oneClick?.action).toBe('unregister');
    expect(res.registered[0].registeredCount).toBe(42);
    expect(res.registered[0].capacity).toBe(60);

    expect(res.available).toHaveLength(1);
    expect(res.available[0].clash).toBe(true);
    expect(res.available[0].oneClick?.action).toBe('register');
  });

  it('parses exam detail, e-index, continuous points, e-tests, syllabus, files, submissions & people', () => {
    const detail = parseExamDetail(
      '<table><tr><td>Předmět:</td><td>EBC-ALG</td></tr><tr><td>Délka:</td><td>90 min</td></tr><tr><td>Poznámka:</td><td>S sebou ISIC</td></tr></table>',
      '556'
    );
    expect(detail.duration).toBe('90 min');
    expect(detail.note).toBe('S sebou ISIC');

    const eindex = parseEindex(`
      <div id="stranka">
        <table id="tmtab_1">
          <tr class="zahlavi"><th>Kód</th><th>Předmět</th><th>Povinnost</th><th>Uk.</th><th>Výsledek</th><th>Kredity</th></tr>
          <tr><td>EBC-WEB</td><td><a href="?predmet=103">Webové aplikace</a></td><td>povinný</td><td>zk</td><td>výborně (A)</td><td>6</td></tr>
        </table>
        <table id="tmtab_2">
          <tr><td>Počet zapsaných kreditů za dané studijní období</td><td>34</td></tr>
          <tr><td>Počet získaných kreditů za dané studijní období</td><td>9</td></tr>
          <tr><td>Průměr z odstudovaných předmětů za dané studijní období</td><td>1,00</td></tr>
        </table>
      </div>
    `);
    expect(eindex.rows).toHaveLength(1);
    expect(eindex.rows[0].grade).toBe('A');
    expect(eindex.periodEnrolled).toBe(34);
    expect(eindex.periodObtained).toBe(9);
    expect(eindex.periodAverage).toBe(1);

    const cont = parseContinuousAssessment(`
      <div id="stranka"><main>
        <div class="small">sčítána pouze čísla zobrazená <b>modře</b>.</div>
        <big><b>Archy ze cvičení</b></big>
        <b>Body 1</b>
        <table><tr><th>Úloha 1</th><th>Součet</th></tr><tr><td>8</td><td>8</td></tr></table>
        <b>Semestrální projekt</b><br/>V tomto archu nemáte dosud zadány žádné hodnoty.
      </main></div>
    `);
    expect(cont).toHaveLength(2);
    expect(cont[0].title).toBe('Body 1');
    expect(cont[0].rows[0]).toEqual(['8', '8']);
    expect(cont[1].title).toBe('Semestrální projekt');
    expect(cont[1].emptyMessage).toContain('žádné hodnoty');

    const tests = parseETests(`
      <table>
        <tr class="zahlavi"><th>Název testu</th><th>Dosaženo bodů</th><th>Max. bodů</th><th>Úspěšnost</th></tr>
        <tr><td>Test 1</td><td>18</td><td>20</td><td>90 %</td></tr>
      </table>
    `);
    expect(tests[0].points).toBe('18');

    const syl = parseSyllabus(`
      <table><tbody>
        <tr><td><b>Kód předmětu:</b></td><td>AGRTSP</td></tr>
        <tr><td><b>Název předmětu česky:</b></td><td>Agroturistika speciální</td></tr>
        <tr><td><b>Způsob ukončení a počet kreditů:</b></td><td><b>zkouška (4 kredity)</b></td></tr>
        <tr><td><b>Garant předmětu:</b></td><td>Ing. Mikule</td></tr>
        <tr><td><b>Fakulta:</b></td><td>Agronomická fakulta</td></tr>
        <tr><td colspan="2"><b><span>Cíl předmětu a studijní výstupy:</span></b></td></tr>
        <tr><td colspan="2">-Rozvinout znalosti.<br/>-Získat praxi.</td></tr>
        <tr><td colspan="2"><b><span>Obsah předmětu:</span></b></td></tr>
        <tr><td colspan="2"><table><tbody>
          <tr><td><b>1.</b></td><td><b>Člověk a krajina</b> (dotace 6/4)</td></tr>
          <tr><td></td><td><table><tbody>
            <tr><td>a.</td><td>Zvyky -- tradice</td></tr>
            <tr><td>b.</td><td>Folklór</td></tr>
          </tbody></table></td></tr>
        </tbody></table></td></tr>
      </tbody></table>
    `, '164752');
    expect(syl.garant).toBe('Ing. Mikule');
    expect(syl.faculty).toBe('Agronomická fakulta');
    expect(syl.credits).toContain('4 kredity');
    expect(syl.objectives).toBe('• Rozvinout znalosti.\n• Získat praxi.');
    expect(syl.annotation).toContain('1. Člověk a krajina (dotace 6/4)');
    expect(syl.annotation).toContain('  a. Zvyky – tradice');
    expect(syl.annotation).toContain('  b. Folklór');

    expect(
      parseFacultyIdFromHodnoceni('<a href="hodnoceni.pl?fakulta=14">Agronomická fakulta</a>', 'Agronomická fakulta')
    ).toBe('14');
    const pass = parsePassRate(`
      <table>
        <tr class="zahlavi"><th>Termín</th><th>A</th><th>B</th><th>F</th><th>zk-nedost</th></tr>
        <tr><td>termín 1</td><td>43</td><td>7</td><td>1</td><td>2</td></tr>
      </table>
    `, { periodLabel: 'ZS 2025/2026 - AF' });
    expect(pass?.summary.passPercent).toBe(94);
    expect(pass?.summary.passed).toBe(50);
    expect(pass?.summary.failed).toBe(3);

    const folder = parseFolderPage(`
      <div id="stranka"><main>
      <b>EBC-ALG Algoritmy</b>
      <div class="small">Následující tabulka zobrazuje dokumenty (1 - 2 z 14).</div>
      <ul class="paginator"><li><a href="slozka.pl?id=701;typ=mod;on=0;lang=cz">1–10</a></li><li><a href="slozka.pl?id=701;typ=mod;on=1;lang=cz">11–14</a></li></ul>
      <table id="tmtab_1">
        <tr class="zahlavi"><th></th><th>Název</th><th>Komentář</th><th>Vložil</th><th>Datum dokumentu</th><th>Modifikace</th><th>Přílohy</th></tr>
        <tr>
          <td></td><td>Prednaska_01.pdf</td><td>Úvod</td><td>Dvořák</td><td>22.09.2026</td><td>22.09.2026</td>
          <td>
            <a href="slozka.pl?download=999;id=701;z=1"><span data-mime="pdf" title="01_uvod.pdf"></span></a>
            <a href="slozka.pl?download=1000;id=701;z=1;pril=1"><span data-mime="html" title="01_uvod.html"></span></a>
          </td>
        </tr>
      </table>
      <table id="tmtab_2">
        <tr class="zahlavi"><th>Ozn.</th><th>Název</th><th>Vstup do složky</th></tr>
        <tr><td></td><td>Cvičení</td><td><a href="slozka.pl?;id=888;lang=cz"><span data-sysid="base-op" aria-label="Vstup"></span></a></td></tr>
      </table>
      </main></div>
    `, '701');
    expect(folder.subfolders).toEqual([{ id: '888', name: 'Cvičení' }]);
    expect(folder.total).toBe(14);
    expect(folder.pages).toBe(2);
    expect(folder.files).toHaveLength(2);
    expect(folder.files[0].mimeType).toBe('pdf');
    expect(folder.files[0].downloadPath).toBe('/auth/dok_server/slozka.pl?download=999;id=701;z=1');
    expect(folder.files[1].name).toBe('01_uvod.html');
    expect(folder.files[1].attachmentOf).toBe('Prednaska_01.pdf');

    const subs = parseSubmissions(`
      <h3>Kam mohu odevzdávat</h3>
      <table>
        <tr class="zahlavi"><th>Název předmětu</th><th>Název</th><th>Dokdy</th><th>Vkládat soubory</th></tr>
        <tr><td>EBC-DBS</td><td>Projekt</td><td>20.12.2026 23:59</td><td><a href="odevzdavarny_odevzdani.pl?odevzdavarna=77">Odevzdat</a></td></tr>
      </table>
    `);
    expect(subs.open).toHaveLength(1);
    expect(subs.open[0].id).toBe('77');

    const people = parsePeopleSearch(`
      <table>
        <tr class="zahlavi"><th>Jméno</th><th>Pracoviště</th></tr>
        <tr><td><a href="clovek.pl?id=501">doc. Petr Dvořák</a></td><td>PEF</td></tr>
      </table>
    `);
    expect(people[0].id).toBe('501');

    const person = parsePersonProfile(
      '<h1>doc. Petr Dvořák</h1><table><tr><td>E-mail:</td><td><a href="mailto:dvorak@mendelu.cz">dvorak@mendelu.cz</a></td></tr><tr><td>Místnost:</td><td>Q3.14</td></tr></table>',
      '501'
    );
    expect(person.email).toBe('dvorak@mendelu.cz');
    expect(person.teamsUrl).toContain('dvorak%40mendelu.cz');
  });

  it('parses exact live IS shapes for terminy_info, zobraz_duvod, exam tabs 2/3, clovek.pl and dok_server title', () => {
    const liveDetail = parseExamDetail(`
      <table>
        <tr><td>Termín pro předmět:</td><td>Veřejná správa</td></tr>
        <tr><td>Termín vypsal:</td><td>doc. JUDr. Ing. Radek Jurčík, Ph.D.</td></tr>
        <tr><td>Druh termínu:</td><td>zkouška</td></tr>
        <tr><td>Forma termínu:</td><td>písemná</td></tr>
        <tr><td>Délka trvání akce:</td><td>60 minut</td></tr>
        <tr><td>Termín vypisován na:</td><td>21. 12. 2026, 11:00 (po)</td></tr>
        <tr><td>Místo konání:</td><td>kancelář zkoušejícího</td></tr>
        <tr><td>Právě přihlášeno na termínu:</td><td>5</td></tr>
        <tr><td>Kapacita termínu:</td><td>50</td></tr>
        <tr><td>Požadován zápočet:</td><td>ano</td></tr>
        <tr><td>Poznámka:</td><td>-- nezadáno --</td></tr>
      </table>
    `, '346536');
    expect(liveDetail.subject).toBe('Veřejná správa');
    expect(liveDetail.date).toBe('21. 12. 2026, 11:00 (po)');
    expect(liveDetail.room).toBe('kancelář zkoušejícího');
    expect(liveDetail.kind).toBe('zkouška (písemná)');
    expect(liveDetail.capacity).toBe('5/50');
    expect(liveDetail.note).toBe('');
    expect(liveDetail.requirements).toContain('Požadován zápočet');

    const reasons = parseExamBlockReasons(`
      <table><tbody><tr>
        <td><b>Důvod: </b></td>
        <td>Existuje přihlášení na termín stejného druhu, ze kterého se lze odhlásit.<br>Tento termín je již obsazený.</td>
      </tr></tbody></table>
    `);
    expect(reasons).toEqual([
      'Existuje přihlášení na termín stejného druhu, ze kterého se lze odhlásit.',
      'Tento termín je již obsazený.',
    ]);

    const history = parseExamHistoryTab2(`
      <table id="table_1">
        <thead><tr><th>Poř.</th><th>Zúč.</th><th>Kód</th><th>Předmět</th><th>Datum termínu</th><th>Kde</th><th>Druh (forma)</th><th>Vypsal</th></tr></thead>
        <tbody><tr>
          <td>1.</td>
          <td><span data-sysid="termin-absolvovany" aria-label="Absolvovaný termín"></span></td>
          <td>EBC-ST</td><td>Statistika</td><td>18.11.2026 09:25 (st)</td><td>Studovna</td>
          <td>zápočet - průběžný(písemná)</td><td>V. Blašková</td>
        </tr></tbody>
      </table>
    `);
    expect(history).toHaveLength(1);
    expect(history[0].kind).toBe('zápočet - průběžný (písemná)');
    expect(history[0].result).toBe('Absolvovaný termín');

    const without = parseSubjectsWithoutTermsTab3(`
      <table>
        <thead><tr><th>Kód</th><th>Předmět</th><th>Garant</th></tr></thead>
        <tbody><tr><td>EBC-BS</td><td><a href="syllabus.pl?predmet=99">Bakalářský seminář</a></td><td>prof. Petr David</td></tr></tbody>
      </table>
    `);
    expect(without).toHaveLength(1);
    expect(without[0].completion).toBe('prof. Petr David');

    const teacher = parsePersonProfile(`
      <h1></h1>
      <table><tr><td></td><td>
        <table>
          <tr><td>doc. Ing. Mgr. Jiří Čeněk, Ph.D.</td></tr>
          <tr><td>Identifikační číslo: 47871</td></tr>
          <tr><td>Univerzitní e-mail: jiri.cenek [at] mendelu.cz</td></tr>
          <tr><td>Akademický pracovník - docent - Ústav sociálních studií (FRRMS)</td></tr>
        </table>
      </td></tr></table>
      <table>
        <tr><td>Telefon do zaměstnání:</td><td>+420 545 136 321</td></tr>
        <tr><td>Adresa pracoviště:</td><td>ÚSS FRRMS, tř. Generála Píky 7, 61300 Brno</td></tr>
        <tr><td>Označení kanceláře:</td><td>BN01N3021 (Z3.21)</td></tr>
      </table>
    `, '47871');
    expect(teacher.name).toBe('doc. Ing. Mgr. Jiří Čeněk, Ph.D.');
    expect(teacher.email).toBe('jiri.cenek@mendelu.cz');
    expect(teacher.teamsUrl).toBe('https://teams.microsoft.com/l/chat/0/0?users=jiri.cenek%40mendelu.cz');
    expect(teacher.phone).toBe('+420 545 136 321');
    expect(teacher.office).toBe('BN01N3021 (Z3.21)');
    expect(teacher.departments).toEqual(['ÚSS FRRMS, tř. Generála Píky 7, 61300 Brno']);
    expect(teacher.roles).toEqual(['Akademický pracovník - docent - Ústav sociálních studií (FRRMS)']);

    const liveFolder = parseFolderPage(`
      <div id="stranka"><main>
        <b>Strom dokumentů</b>
        <b>Zobrazení dokumentů</b>
        <div class="small"><span class="small">Tato stránka zobrazuje dokumenty a podsložky, které jsou ve složce EBC-ST Statistika. Správci této složky jsou: prof. Petr David.</span></div>
      </main></div>
    `, '155502');
    expect(liveFolder.title).toBe('EBC-ST Statistika');
  });

  it('parses study plan, thesis, stored certificates, new documents, classmates, submission feedback & hidden Poř. columns', () => {
    // Hidden Poř. column + numeric obdobi option label fallback (never bare "829")
    const eindex = parseEindex(`
      <div id="titulek">Portál studenta, období – ZS 2026/2027 - PEF
        <select name="obdobi"><option value="829" selected="selected">829</option></select>
      </div>
      <table class="uis-hl-table">
        <thead><tr><th style="display:none">Poř.</th><th>Poř.</th><th>Kód</th><th>Předmět</th><th>Výsledek</th><th>Kredity</th></tr></thead>
        <tbody><tr><td style="display:none">1</td><td>1.</td><td>AGRTSP</td><td><a href="?predmet=777">Agroturistika</a></td><td>výborně (A)</td><td>4</td></tr></tbody>
      </table>
    `);
    expect(eindex.periods[0].label).toBe('ZS 2026/2027 - PEF');
    expect(eindex.rows[0].code).toBe('AGRTSP');

    const plan = parseStudyPlan(`
      <div id="stranka"><main>
        <div>130 získaných ze 180 povinných (CHYBÍ 50 kr.)</div>
        <b>5. semestr ZS 2026/2027</b>
        <table>
          <thead><tr><th>Kód</th><th>Název předmětu</th><th>Ukončení</th><th>Kredity</th><th>Zapsáno</th><th>Stav</th></tr></thead>
          <tbody>
            <tr><td>EBC-ST</td><td><a href="syllabus.pl?predmet=12">Statistika</a></td><td>zk</td><td>6</td><td>ZS 26/27</td><td>ZAPSÁNO</td></tr>
            <tr><td>AGRTSP</td><td>Agroturistika</td><td>zk</td><td>4</td><td>ZS 26/27</td><td>SPLNĚNO (11.12.2026)</td></tr>
          </tbody>
        </table>
      </main></div>
    `, '143766', '829');
    expect(plan.creditsAcquired).toBe(130);
    expect(plan.creditsRequired).toBe(180);
    expect(plan.creditsMissing).toBe(50);
    expect(plan.blocks).toHaveLength(1);
    expect(plan.blocks[0].items[0].status).toBe('enrolled');
    expect(plan.blocks[0].items[1].status).toBe('fulfilled');

    const thesis = parseThesis(`
      <table>
        <tr><td>Typ práce:</td><td>Bakalářská práce</td></tr>
        <tr><td>Název tématu:</td><td>Analýza finančních trhů</td></tr>
        <tr><td>Vedoucí práce:</td><td><a href="/auth/lide/clovek.pl?id=47871">doc. Jiří Čeněk</a></td></tr>
      </table>
    `, '143766', '829');
    expect(thesis.hasThesis).toBe(true);
    expect(thesis.supervisorId).toBe('47871');

    const certs = parseStoredCertificates(`
      <table>
        <tr class="zahlavi"><th>Dokument</th><th>Vytvořeno</th><th>Stáhnout</th></tr>
        <tr>
          <td>Potvrzení o studiu (elektronicky zpečetěné)</td>
          <td>18.12.2026 10:00</td>
          <td><a href="/auth/uloziste/index.pl?stahnout=1;id=991">Stáhnout PDF</a></td>
        </tr>
      </table>
    `, '143766', '829');
    expect(certs.items).toHaveLength(1);
    expect(certs.items[0].sealed).toBe(true);
    expect(certs.items[0].downloadPath).toContain('/auth/uloziste/index.pl?stahnout=1;id=991');

    const newDocs = parseNewDocuments(`
      <table id="tmtab_1">
        <thead><tr><th>Ozn.</th><th>Složka</th><th>Název</th><th>Komentář</th><th>Vložil</th><th>Vloženo</th><th>Příloha</th></tr></thead>
        <tbody><tr>
          <td><span data-sysid="stav-neprecteno"></span></td>
          <td><a href="slozka.pl?id=155502">EBC-ST Statistika</a></td>
          <td><b>Vzorecky.pdf</b></td>
          <td>Ke zkoušce</td>
          <td>V. Blašková</td>
          <td>17.12.2026</td>
          <td><a href="slozka.pl?id=155502;download=441;z=1"><span data-mime="pdf"></span></a></td>
        </tr></tbody>
      </table>
    `);
    expect(newDocs.unreadCount).toBe(1);
    expect(newDocs.items[0].folderId).toBe('155502');
    expect(newDocs.items[0].mimeType).toBe('pdf');

    const classmates = parseExamClassmates(`
      <table>
        <thead><tr><th>Jméno</th><th>Studium</th><th>Přihlášen</th></tr></thead>
        <tbody><tr><td><a href="/auth/lide/clovek.pl?id=881">Jan Spolužák</a></td><td>PEF B-F</td><td>15.12.2026 08:01</td></tr></tbody>
      </table>
    `);
    expect(classmates).toHaveLength(1);
    expect(classmates[0].name).toBe('Jan Spolužák');

    const subDetail = parseSubmissionDetail(
      '77',
      `<table><thead><tr><th>Soubor</th><th>Velikost</th><th>Vloženo</th></tr></thead><tbody><tr><td><a href="?odevzdavarna=77;stahnuti=5">seminarka.pdf</a></td><td>1,2 MB</td><td>20.11.2026</td></tr></tbody></table>`,
      `<table><thead><tr><th>Stav</th><th>Body</th><th>Text</th><th>Udělil</th></tr></thead><tbody><tr><td>Ohodnoceno</td><td>29</td><td>Výborná práce.</td><td>J. Čeněk</td></tr></tbody></table>`,
      'https://is.mendelu.cz/auth/student/odevzdavarny.pl'
    );
    expect(subDetail.files).toHaveLength(1);
    expect(subDetail.feedback[0].points).toBe('29');
    expect(subDetail.feedback[0].comment).toBe('Výborná práce.');

    const timeline = parseAcademicTimeline(
      `<table><tr><td>Zkouškové období:</td><td>2. 1. 2027 - 7. 2. 2027</td></tr></table>`,
      '829',
      '2',
      'ZS 2026/2027'
    );
    expect(timeline.milestones).toHaveLength(1);
    expect(timeline.milestones[0].startIso).toBe('2027-01-02');
  });

  it('keeps inline IS scripts out of the study plan and names blocks by semester and group', () => {
    const script = '<script><!--\n$(document).ready(function() { $("#tmtab_1").tm(); })\n//--></script>';
    const head =
      '<thead><tr class="zahlavi-int"><th>Kód</th><th>Název předmětu</th><th>Ukončení</th><th>Kredity</th><th>Zapsáno</th><th>Stav</th></tr></thead>';
    const row = (code: string, status: string) =>
      `<tr><td>${code}</td><td>Předmět ${code}${script}</td><td>zk</td><td>5</td><td></td><td>${status}</td></tr>`;
    const plan = parseStudyPlan(
      `<div id="stranka"><main>
        <div><b>1. semestr</b> ZS 2024/2025</div>
        <div>${script}<table id="tmtab_1">${head}<tbody>
          <tr><td colspan="7">Skupina předmětů povinných - SPLNĚNA</td></tr>
          ${row('A', 'SPLNĚNO (16.12.2024)')}
        </tbody></table></div>
        2. semestr LS 2024/2025<br>
        ${script}<table id="tmtab_1">${head}<tbody>
          <tr><td colspan="7">Skupina předmětů povinných - NESPLNĚNA chybí 1 předmět</td></tr>
          ${row('B', 'SPLNĚNO (21.06.2025)')}${row('C', 'NESPLNĚNO (1. O.)')}${row('D', 'NEZAPSÁNO')}${row('E', 'ZAPSÁNO')}
          <tr><td colspan="7">Skupina předmětů povinně volitelných (min. 30 kr.) – NESPLNĚNA</td></tr>
          ${row('F', 'SPLNĚNO (21.06.2025)')}
        </tbody></table>
      </main></div>`,
      '1',
      '2'
    );
    expect(JSON.stringify(plan)).not.toMatch(/document|tmtab|<!--/);
    expect(plan.blocks.map((b) => [b.title, b.fulfilled, b.statusText, b.creditsAcquired])).toEqual([
      ['1. semestr ZS 2024/2025 · Povinné předměty', true, '', 5],
      ['2. semestr LS 2024/2025 · Povinné předměty', false, 'Chybí 1 předmět', 5],
      ['2. semestr LS 2024/2025 · Povinně volitelné předměty (min. 30 kr.)', false, '', 5],
    ]);
    expect(plan.blocks[0].items[0].name).toBe('Předmět A');
    expect(plan.blocks[1].items.map((i) => i.status)).toEqual([
      'fulfilled',
      'unfulfilled',
      'unregistered',
      'enrolled',
    ]);
  });
});
