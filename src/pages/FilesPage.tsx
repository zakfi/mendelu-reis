import React, { useEffect, useState } from 'react';
import {
  ChevronRight,
  Download,
  ExternalLink,
  Eye,
  File,
  FileArchive,
  FileSpreadsheet,
  FileText,
  Folder,
  FolderOpen,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import type { FolderFile, FolderPayload, SubjectRow } from '@shared/types';
import { api } from '../api/client';
import { useApp } from '../context/AppContext';

function fileIcon(mime: string) {
  if (mime === 'pdf') return <FileText className="w-4 h-4 text-rose-500" />;
  if (mime.startsWith('ppt')) return <FileText className="w-4 h-4 text-amber-500" />;
  if (mime.startsWith('doc')) return <FileText className="w-4 h-4 text-sky-500" />;
  if (mime.startsWith('xls') || mime === 'csv') return <FileSpreadsheet className="w-4 h-4 text-emerald-500" />;
  if (mime === 'zip' || mime === 'rar') return <FileArchive className="w-4 h-4 text-violet-500" />;
  return <File className="w-4 h-4 text-slate-400" />;
}

export function FilesPage() {
  const { selectedFolderId, pushToast } = useApp();
  const [subjects, setSubjects] = useState<SubjectRow[]>([]);
  const [breadcrumbs, setBreadcrumbs] = useState<{ id: string; name: string }[]>([]);
  const [folder, setFolder] = useState<FolderPayload | null>(null);
  const [loadingSubjects, setLoadingSubjects] = useState(true);
  const [loadingFolder, setLoadingFolder] = useState(false);
  const [query, setQuery] = useState('');
  const [previewFile, setPreviewFile] = useState<FolderFile | null>(null);

  useEffect(() => {
    api
      .getSubjects()
      .then((res) => {
        const withFolders = res.subjects.filter((s) => Boolean(s.folderId));
        setSubjects(withFolders);
        if (selectedFolderId) {
          openRootFolder(selectedFolderId, `Složka #${selectedFolderId}`);
        } else if (withFolders.length > 0 && withFolders[0].folderId) {
          openRootFolder(withFolders[0].folderId, `${withFolders[0].code} ${withFolders[0].name}`);
        }
      })
      .catch(() => {})
      .finally(() => setLoadingSubjects(false));
  }, []);

  useEffect(() => {
    if (selectedFolderId) {
      const match = subjects.find((s) => s.folderId === selectedFolderId);
      openRootFolder(
        selectedFolderId,
        match ? `${match.code} ${match.name}` : `Složka #${selectedFolderId}`
      );
    }
  }, [selectedFolderId]);

  async function loadFolder(id: string, refresh = false) {
    setLoadingFolder(true);
    try {
      const data = await api.getFolder(id, refresh);
      setFolder(data);
    } catch (err) {
      pushToast('error', (err as Error).message);
    } finally {
      setLoadingFolder(false);
    }
  }

  function openRootFolder(id: string, name: string) {
    setBreadcrumbs([{ id, name }]);
    loadFolder(id);
  }

  function enterSubfolder(id: string, name: string) {
    setBreadcrumbs((prev) => [...prev, { id, name }]);
    loadFolder(id);
  }

  function jumpToCrumb(index: number) {
    const next = breadcrumbs.slice(0, index + 1);
    setBreadcrumbs(next);
    loadFolder(next[next.length - 1].id);
  }

  const filteredFiles = (folder?.files ?? []).filter((f) => {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return (
      f.name.toLowerCase().includes(q) ||
      f.comment.toLowerCase().includes(q) ||
      f.author.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight">Studijní materiály</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Dokumentový server IS MENDELU — složky předmětů, náhled PDF a přímé stahování
          </p>
        </div>
        {folder && (
          <button
            onClick={() => loadFolder(folder.folderId, true)}
            disabled={loadingFolder}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium transition self-start"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingFolder ? 'animate-spin' : ''}`} />
            Obnovit složku
          </button>
        )}
      </div>

      <div className="grid lg:grid-cols-[260px_minmax(0,1fr)] gap-4">
        {/* Subject Folders Sidebar */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 space-y-1 h-fit">
          <div className="px-2 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            Složky předmětů
          </div>
          {loadingSubjects ? (
            <div className="p-3 text-xs text-slate-400">Načítám předměty…</div>
          ) : subjects.length === 0 ? (
            <div className="p-3 text-xs text-slate-500">
              Nebyly nalezeny žádné složky předmětů.
            </div>
          ) : (
            subjects.map((s) => {
              const active = breadcrumbs[0]?.id === s.folderId;
              return (
                <button
                  key={s.id}
                  onClick={() => s.folderId && openRootFolder(s.folderId, `${s.code} ${s.name}`)}
                  className={`w-full text-left px-3 py-2 rounded-xl text-xs transition flex items-center gap-2.5 ${
                    active
                      ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 font-semibold'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <FolderOpen className="w-4 h-4 shrink-0 text-emerald-500" />
                  <div className="min-w-0">
                    <div className="font-mono text-[10px] opacity-75">{s.code}</div>
                    <div className="truncate">{s.name}</div>
                  </div>
                </button>
              );
            })
          )}
        </div>

        {/* Folder Contents */}
        <div className="space-y-3 min-w-0">
          {/* Breadcrumbs + Search */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="flex items-center gap-1 flex-wrap text-xs">
              {breadcrumbs.map((c, idx) => (
                <React.Fragment key={c.id}>
                  {idx > 0 && <ChevronRight className="w-3.5 h-3.5 text-slate-400" />}
                  <button
                    onClick={() => jumpToCrumb(idx)}
                    className={`px-2 py-1 rounded-lg transition ${
                      idx === breadcrumbs.length - 1
                        ? 'font-semibold text-slate-900 dark:text-white bg-slate-200/70 dark:bg-slate-800'
                        : 'text-slate-500 hover:text-emerald-500'
                    }`}
                  >
                    {c.name}
                  </button>
                </React.Fragment>
              ))}
            </div>

            <div className="relative sm:w-64">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Filtrovat soubory…"
                className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 pl-8 pr-3 py-1.5 text-xs outline-none focus:border-emerald-500"
              />
            </div>
          </div>

          {loadingFolder ? (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center text-sm text-slate-400">
              Načítám obsah složky…
            </div>
          ) : !folder ? (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-10 text-center text-sm text-slate-500">
              Vyber předmět vlevo pro zobrazení materiálů.
            </div>
          ) : (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 divide-y divide-slate-200 dark:divide-slate-800 overflow-hidden">
              {/* Subfolders */}
              {folder.subfolders.map((sub) => (
                <button
                  key={sub.id}
                  onClick={() => enterSubfolder(sub.id, sub.name)}
                  className="w-full text-left px-4 py-3 hover:bg-slate-50 dark:hover:bg-slate-800/60 flex items-center justify-between gap-3 transition"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <Folder className="w-4 h-4 text-amber-500 shrink-0" />
                    <span className="font-semibold text-sm truncate">{sub.name}</span>
                  </div>
                  <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                </button>
              ))}

              {/* Files */}
              {filteredFiles.length === 0 && folder.subfolders.length === 0 ? (
                <div className="p-8 text-center text-sm text-slate-500">
                  Složka je prázdná nebo žádný soubor neodpovídá filtru.
                </div>
              ) : (
                filteredFiles.map((f, idx) => (
                  <div
                    key={`${f.name}_${idx}`}
                    className="px-4 py-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition"
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      <div className="mt-0.5 shrink-0">{fileIcon(f.mimeType)}</div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-medium text-sm break-all">{f.name}</span>
                          <span className="font-mono uppercase text-[10px] px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-500">
                            {f.mimeType}
                          </span>
                        </div>
                        {f.comment && (
                          <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                            {f.comment}
                          </div>
                        )}
                        <div className="text-[11px] text-slate-400 mt-1 flex items-center gap-3 flex-wrap">
                          {f.author && <span>{f.author}</span>}
                          {(f.modified || f.date) && (
                            <span className="font-mono">{f.modified || f.date}</span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0 pl-7 sm:pl-0">
                      {f.downloadPath && (f.mimeType === 'pdf' || f.mimeType === 'png' || f.mimeType === 'jpg' || f.mimeType === 'jpeg') && (
                        <button
                          onClick={() => setPreviewFile(f)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          Náhled
                        </button>
                      )}
                      {f.downloadPath ? (
                        <a
                          href={api.fileDownloadUrl(f.downloadPath)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition"
                        >
                          <Download className="w-3.5 h-3.5" />
                          Stáhnout
                        </a>
                      ) : f.viewPath ? (
                        <a
                          href={`https://is.mendelu.cz${f.viewPath}`}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium"
                        >
                          V IS <ExternalLink className="w-3 h-3" />
                        </a>
                      ) : (
                        <span className="text-[11px] text-slate-400">Ukázka</span>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      </div>

      {/* Inline PDF / Image Preview Modal */}
      {previewFile && previewFile.downloadPath && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setPreviewFile(null)}
        >
          <div
            className="w-full max-w-5xl h-[85vh] rounded-2xl border border-slate-800 bg-slate-900 flex flex-col overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between gap-3 text-white">
              <div className="text-sm font-semibold truncate">{previewFile.name}</div>
              <div className="flex items-center gap-2">
                <a
                  href={api.fileDownloadUrl(previewFile.downloadPath)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 text-xs font-semibold"
                >
                  <Download className="w-3.5 h-3.5" /> Stáhnout
                </a>
                <button
                  onClick={() => setPreviewFile(null)}
                  className="p-1.5 rounded-lg hover:bg-slate-800"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>
            <iframe
              src={api.fileDownloadUrl(previewFile.downloadPath, true)}
              title={previewFile.name}
              className="flex-1 w-full bg-white"
            />
          </div>
        </div>
      )}
    </div>
  );
}
