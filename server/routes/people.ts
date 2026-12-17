import { Router } from 'express';
import { getDemoPerson, searchDemoPeople } from '../demoData.js';
import { fetchIsBinary, fetchIsHtml, postIsForm, SessionExpiredError } from '../isClient.js';
import { parsePeopleSearch, parsePersonProfile } from '../parsers/people.js';
import { getCached, getSession, setCached } from '../sessions.js';

export const peopleRouter = Router();

peopleRouter.get('/search', async (req, res) => {
  const session = getSession(req);
  if (!session || (!session.demo && !session.uisAuth)) {
    res.status(401).json({ message: 'Nepřihlášen' });
    return;
  }

  const q = String(req.query.q ?? '').trim();
  if (session.demo) {
    res.json({ results: searchDemoPeople(q) });
    return;
  }

  if (q.length < 3) {
    res.json({ results: [], hint: 'Zadej alespoň 3 znaky jména, příjmení nebo loginu.' });
    return;
  }

  const cacheKey = `people-search:${q.toLowerCase()}`;
  const cached = getCached(session, cacheKey);
  if (cached) {
    res.json({ results: cached });
    return;
  }

  try {
    const form = new URLSearchParams();
    form.set('lang', 'cz');
    form.set('vzorek', q);
    form.set('Dohledat', 'Dohledat');
    form.append('upresneni', 'zamestnanci');
    form.append('upresneni', 'studenti');
    form.append('upresneni', 'externiste');

    const html = await postIsForm('/auth/lide/index.pl', session.uisAuth, form);
    const results = parsePeopleSearch(html);
    setCached(session, cacheKey, results, 1000 * 60 * 10);
    res.json({ results });
  } catch (err) {
    if (err instanceof SessionExpiredError) {
      res.status(401).json({ message: err.message });
      return;
    }
    res.status(502).json({ message: (err as Error).message });
  }
});

peopleRouter.get('/:id/photo', async (req, res) => {
  const session = getSession(req);
  if (!session || session.demo || !session.uisAuth) {
    res.status(404).end();
    return;
  }

  const id = req.params.id;
  if (!/^\d+$/.test(id)) {
    res.status(400).end();
    return;
  }

  try {
    const img = await fetchIsBinary(`/auth/lide/foto.pl?id=${encodeURIComponent(id)}`, session.uisAuth);
    if (img.status !== 200 || !img.contentType.startsWith('image/')) {
      res.status(404).end();
      return;
    }
    res.setHeader('Content-Type', img.contentType);
    res.setHeader('Cache-Control', 'private, max-age=3600');
    res.send(img.buffer);
  } catch {
    res.status(404).end();
  }
});

peopleRouter.get('/:id', async (req, res) => {
  const session = getSession(req);
  if (!session || (!session.demo && !session.uisAuth)) {
    res.status(401).json({ message: 'Nepřihlášen' });
    return;
  }

  const id = req.params.id;
  if (session.demo) {
    res.json(getDemoPerson(id));
    return;
  }

  const cacheKey = `person:${id}`;
  const cached = getCached(session, cacheKey);
  if (cached) {
    res.json(cached);
    return;
  }

  try {
    const html = await fetchIsHtml(`/auth/lide/clovek.pl?id=${encodeURIComponent(id)}`, session.uisAuth);
    const profile = parsePersonProfile(html, id);
    setCached(session, cacheKey, profile, 1000 * 60 * 30);
    res.json(profile);
  } catch (err) {
    if (err instanceof SessionExpiredError) {
      res.status(401).json({ message: err.message });
      return;
    }
    res.status(502).json({ message: (err as Error).message });
  }
});
