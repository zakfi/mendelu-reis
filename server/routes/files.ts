import { Router } from 'express';
import type { FolderPayload } from '../../shared/types.js';
import { getDemoFolder } from '../demoData.js';
import { fetchIsBinary, fetchIsHtml, SessionExpiredError } from '../isClient.js';
import { parseFolderPage } from '../parsers/files.js';
import { getCached, getSession, setCached } from '../sessions.js';

export const filesRouter = Router();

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
    const page1Html = await fetchIsHtml(
      `/auth/dok_server/slozka.pl?ds=1;id=${encodeURIComponent(folderId)}`,
      session.uisAuth
    );
    const first = parseFolderPage(page1Html, folderId);

    const allFiles = [...first.files];
    if (first.pages > 1) {
      const extraPages = await Promise.all(
        Array.from({ length: first.pages - 1 }, (_, i) => i + 2).map((p) =>
          fetchIsHtml(
            `/auth/dok_server/slozka.pl?ds=1;id=${encodeURIComponent(folderId)};str=${p}`,
            session.uisAuth
          )
            .then((h) => parseFolderPage(h, folderId).files)
            .catch(() => [])
        )
      );
      for (const list of extraPages) allFiles.push(...list);
    }

    const payload: FolderPayload = {
      folderId: first.folderId,
      title: first.title,
      total: first.total,
      files: allFiles,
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
  if (!targetPath.startsWith('/auth/dok_server/')) {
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
