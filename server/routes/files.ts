import { Router } from 'express';
import type { FolderPayload, NewDocumentsPayload } from '../../shared/types.js';
import { getDemoFolder, getDemoNewDocuments } from '../demoData.js';
import { fetchIsBinary, fetchIsHtml, SessionExpiredError } from '../isClient.js';
import { parseFolderPage, parseNewDocuments } from '../parsers/files.js';
import { getCached, getSession, setCached } from '../sessions.js';

export const filesRouter = Router();

filesRouter.get('/new', async (req, res) => {
  const session = getSession(req);
  if (!session || (!session.demo && !session.uisAuth)) {
    res.status(401).json({ message: 'Nepřihlášen' });
    return;
  }
  if (session.demo) {
    res.json(getDemoNewDocuments());
    return;
  }

  const cacheKey = 'files:new';
  if (req.query.refresh !== '1') {
    const cached = getCached<NewDocumentsPayload>(session, cacheKey);
    if (cached) {
      res.json(cached);
      return;
    }
  }

  try {
    const html = await fetchIsHtml('/auth/dok_server/nove_dok.pl', session.uisAuth);
    const parsed = parseNewDocuments(html);
    setCached(session, cacheKey, parsed, 1000 * 60 * 5);
    res.json(parsed);
  } catch (err) {
    if (err instanceof SessionExpiredError) {
      res.status(401).json({ message: err.message });
      return;
    }
    res.status(502).json({ message: (err as Error).message });
  }
});

filesRouter.get('/folder/:id', async (req, res) => {
  const session = getSession(req);
  if (!session || (!session.demo && !session.uisAuth)) {
    res.status(401).json({ message: 'Nepřihlášen' });
    return;
  }

  const folderId = req.params.id;
  if (session.demo) {
    res.json(getDemoFolder(folderId));
    return;
  }

  const cacheKey = `folder:${folderId}`;
  if (req.query.refresh !== '1') {
    const cached = getCached<FolderPayload>(session, cacheKey);
    if (cached) {
      res.json(cached);
      return;
    }
  }

  try {
    const fetchPage = (on: number) =>
      fetchIsHtml(
        `/auth/dok_server/slozka.pl?id=${encodeURIComponent(folderId)};typ=mod;on=${on}`,
        session.uisAuth
      ).then((h) => parseFolderPage(h, folderId));

    const first = await fetchPage(0);

    const allFiles = [...first.files];
    if (first.pages > 1) {
      const extraPages = await Promise.all(
        Array.from({ length: first.pages - 1 }, (_, i) => i + 1).map((on) =>
          fetchPage(on)
            .then((p) => p.files)
            .catch(() => [])
        )
      );
      for (const list of extraPages) allFiles.push(...list);
    }

    // Deduplicate by downloadPath in case files shifted between pages
    const seen = new Set<string>();
    const dedupedFiles = allFiles.filter((f) => {
      if (!f.downloadPath) return true;
      if (seen.has(f.downloadPath)) return false;
      seen.add(f.downloadPath);
      return true;
    });

    const payload: FolderPayload = {
      folderId: first.folderId,
      title: first.title,
      total: first.total,
      files: dedupedFiles,
      subfolders: first.subfolders,
    };

    setCached(session, cacheKey, payload, 1000 * 60 * 10);
    res.json(payload);
  } catch (err) {
    if (err instanceof SessionExpiredError) {
      res.status(401).json({ message: err.message });
      return;
    }
    res.status(502).json({ message: (err as Error).message });
  }
});

/**
 * Authenticated streaming proxy for downloading/previewing files from IS dok_server.
 */
filesRouter.get('/download', async (req, res) => {
  const session = getSession(req);
  if (!session || (!session.demo && !session.uisAuth)) {
    res.status(401).json({ message: 'Nepřihlášen' });
    return;
  }

  const targetPath = typeof req.query.path === 'string' ? req.query.path : '';
  const inline = req.query.inline === '1';
  const allowedPrefixes = [
    '/auth/dok_server/',
    '/auth/uloziste/',
    '/auth/student/tisk_dokumentu.pl',
    '/auth/student/odevzdavarny_odevzdani.pl',
  ];
  if (!allowedPrefixes.some((prefix) => targetPath.startsWith(prefix))) {
    res.status(400).json({ message: 'Nepovolená cesta souboru.' });
    return;
  }

  if (session.demo) {
    res.status(404).json({ message: 'V ukázkovém režimu nejsou reálné soubory k dispozici.' });
    return;
  }

  try {
    const file = await fetchIsBinary(targetPath, session.uisAuth);
    res.status(file.status);
    res.setHeader('Content-Type', file.contentType);
    if (file.contentDisposition) {
      const disp = inline
        ? file.contentDisposition.replace(/^attachment/i, 'inline')
        : file.contentDisposition;
      res.setHeader('Content-Disposition', disp);
    }
    res.send(file.buffer);
  } catch (err) {
    if (err instanceof SessionExpiredError) {
      res.status(401).json({ message: err.message });
      return;
    }
    res.status(502).json({ message: (err as Error).message });
  }
});
