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
} from 'lucide-react';
import type { FolderFile, FolderPayload, SubjectRow } from '@shared/types';
import { api } from '@/api/client';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { useApp } from '@/context/AppContext';
import { cacheScope, readSwr, writeSwr } from '@/lib/swrCache';

function fileIcon(mime: string) {
  if (mime === 'pdf') return <FileText className="size-4 text-destructive" />;
  if (mime.startsWith('ppt')) return <FileText className="size-4 text-chart-2" />;
  if (mime.startsWith('doc')) return <FileText className="size-4 text-chart-3" />;
  if (mime.startsWith('xls') || mime === 'csv')
    return <FileSpreadsheet className="size-4 text-primary" />;
  if (mime === 'zip' || mime === 'rar') return <FileArchive className="size-4 text-chart-5" />;
  return <File className="size-4 text-muted-foreground" />;
}

export function FilesPage() {
  const { user, selectedFolderId, pushToast } = useApp();
  const scope = cacheScope(user);
  const cachedSubjects = readSwr<{ subjects: SubjectRow[] }>(scope, 'subjects');
  const [subjects, setSubjects] = useState<SubjectRow[]>(() =>
    (cachedSubjects?.subjects ?? []).filter((s) => Boolean(s.folderId))
  );
  const [breadcrumbs, setBreadcrumbs] = useState<{ id: string; name: string }[]>([]);
  const [folder, setFolder] = useState<FolderPayload | null>(null);
  const [loadingSubjects, setLoadingSubjects] = useState(() => !cachedSubjects);
  const [loadingFolder, setLoadingFolder] = useState(false);
  const [query, setQuery] = useState('');
  const [previewFile, setPreviewFile] = useState<FolderFile | null>(null);

  useEffect(() => {
    if (cachedSubjects && !selectedFolderId) {
      const withFolders = cachedSubjects.subjects.filter((s) => Boolean(s.folderId));
      if (withFolders.length > 0 && withFolders[0].folderId && breadcrumbs.length === 0) {
        openRootFolder(withFolders[0].folderId, `${withFolders[0].code} ${withFolders[0].name}`);
      }
    }
    api
      .getSubjects()
      .then((res) => {
        writeSwr(scope, 'subjects', res);
        const withFolders = res.subjects.filter((s) => Boolean(s.folderId));
        setSubjects(withFolders);
        if (selectedFolderId) {
          openRootFolder(selectedFolderId, `Složka #${selectedFolderId}`);
        } else if (withFolders.length > 0 && withFolders[0].folderId && breadcrumbs.length === 0) {
          openRootFolder(withFolders[0].folderId, `${withFolders[0].code} ${withFolders[0].name}`);
        }
      })
      .catch(() => {})
      .finally(() => setLoadingSubjects(false));
  }, [scope]);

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
    const cached = !refresh ? readSwr<FolderPayload>(scope, `folder:${id}`) : null;
    if (cached) {
      setFolder(cached);
    } else {
      setLoadingFolder(true);
    }
    try {
      const data = await api.getFolder(id, refresh);
      setFolder(data);
      writeSwr(scope, `folder:${id}`, data);
    } catch (err) {
      if (!cached) pushToast('error', (err as Error).message);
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
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight">Studijní materiály</h1>
          <p className="text-sm text-muted-foreground">
            Dokumentový server IS MENDELU — složky předmětů, náhled PDF a přímé stahování
          </p>
        </div>
        {folder && (
          <Button
            variant="outline"
            size="sm"
            onClick={() => loadFolder(folder.folderId, true)}
            disabled={loadingFolder}
            className="self-start"
          >
            <RefreshCw className={loadingFolder ? 'animate-spin' : ''} />
            Obnovit složku
          </Button>
        )}
      </div>

      <div className="grid lg:grid-cols-[270px_minmax(0,1fr)] gap-6 items-start">
        {/* Subject Folders Sidebar */}
        <Card size="sm">
          <CardHeader>
            <CardTitle className="text-sm">Složky předmětů</CardTitle>
          </CardHeader>
          <CardContent className="space-y-1">
            {loadingSubjects ? (
              <div className="space-y-2">
                {Array.from({ length: 4 }).map((_, i) => (
                  <Skeleton key={i} className="h-10 w-full rounded-2xl" />
                ))}
              </div>
            ) : subjects.length === 0 ? (
              <p className="text-xs text-muted-foreground py-2">
                Nebyly nalezeny žádné složky předmětů.
              </p>
            ) : (
              subjects.map((s) => {
                const active = breadcrumbs[0]?.id === s.folderId;
                return (
                  <Button
                    key={s.id}
                    variant={active ? 'secondary' : 'ghost'}
                    onClick={() => s.folderId && openRootFolder(s.folderId, `${s.code} ${s.name}`)}
                    className="w-full h-auto justify-start py-2 px-3 rounded-2xl text-left"
                  >
                    <FolderOpen className="size-4 text-primary shrink-0" />
                    <div className="min-w-0 flex-1">
                      <div className="font-mono text-[10px] text-muted-foreground">{s.code}</div>
                      <div className="text-xs font-medium truncate">{s.name}</div>
                    </div>
                  </Button>
                );
              })
            )}
          </CardContent>
        </Card>

        {/* Folder Contents */}
        <div className="space-y-4 min-w-0">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-1 flex-wrap">
              {breadcrumbs.map((c, idx) => (
                <React.Fragment key={c.id}>
                  {idx > 0 && <ChevronRight className="size-3.5 text-muted-foreground" />}
                  <Button
                    variant={idx === breadcrumbs.length - 1 ? 'secondary' : 'ghost'}
                    size="xs"
                    onClick={() => jumpToCrumb(idx)}
                  >
                    {c.name}
                  </Button>
                </React.Fragment>
              ))}
            </div>

            <div className="relative sm:w-64">
              <Search className="size-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Filtrovat soubory…"
                className="pl-9 h-8 text-xs"
              />
            </div>
          </div>

          {loadingFolder ? (
            <Card>
              <CardContent className="space-y-3">
                {Array.from({ length: 4 }).map((_, i) => (
                  <Skeleton key={i} className="h-14 w-full rounded-2xl" />
                ))}
              </CardContent>
            </Card>
          ) : !folder ? (
            <Card>
              <CardContent className="py-12 text-center text-muted-foreground">
                Vyber předmět vlevo pro zobrazení materiálů.
              </CardContent>
            </Card>
          ) : (
            <Card className="py-0">
              <CardContent className="p-0 divide-y">
                {folder.subfolders.map((sub) => (
                  <button
                    key={sub.id}
                    onClick={() => enterSubfolder(sub.id, sub.name)}
                    className="w-full text-left px-6 py-4 hover:bg-muted/50 flex items-center justify-between gap-3 transition"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <Folder className="size-4 text-primary shrink-0" />
                      <span className="font-medium truncate">{sub.name}</span>
                    </div>
                    <ChevronRight className="size-4 text-muted-foreground shrink-0" />
                  </button>
                ))}

                {filteredFiles.length === 0 && folder.subfolders.length === 0 ? (
                  <div className="py-12 text-center text-muted-foreground">
                    Složka je prázdná nebo žádný soubor neodpovídá filtru.
                  </div>
                ) : (
                  filteredFiles.map((f, idx) => (
                    <div
                      key={`${f.name}_${idx}`}
                      className="px-6 py-4 hover:bg-muted/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition"
                    >
                      <div className="flex items-start gap-3 min-w-0">
                        <div className="mt-1 shrink-0">{fileIcon(f.mimeType)}</div>
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-medium break-all">{f.name}</span>
                            <Badge variant="outline" className="font-mono uppercase text-[10px]">
                              {f.mimeType}
                            </Badge>
                          </div>
                          {f.comment && (
                            <div className="text-xs text-muted-foreground">{f.comment}</div>
                          )}
                          <div className="text-xs text-muted-foreground flex items-center gap-3 flex-wrap pt-0.5">
                            {f.author && <span>{f.author}</span>}
                            {(f.modified || f.date) && (
                              <span className="font-mono">{f.modified || f.date}</span>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0 pl-7 sm:pl-0">
                        {f.downloadPath &&
                          ['pdf', 'png', 'jpg', 'jpeg'].includes(f.mimeType) && (
                            <Button variant="outline" size="sm" onClick={() => setPreviewFile(f)}>
                              <Eye />
                              Náhled
                            </Button>
                          )}
                        {f.downloadPath ? (
                          <Button
                            size="sm"
                            render={<a href={api.fileDownloadUrl(f.downloadPath)} />}
                          >
                            <Download />
                            Stáhnout
                          </Button>
                        ) : f.viewPath ? (
                          <Button
                            variant="outline"
                            size="sm"
                            render={
                              <a
                                href={`https://is.mendelu.cz${f.viewPath}`}
                                target="_blank"
                                rel="noreferrer"
                              />
                            }
                          >
                            V IS <ExternalLink />
                          </Button>
                        ) : (
                          <Badge variant="secondary">Ukázka</Badge>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
          )}
        </div>
      </div>

      {/* Inline Preview Dialog */}
      <Dialog open={Boolean(previewFile)} onOpenChange={(open) => !open && setPreviewFile(null)}>
        <DialogContent className="sm:max-w-5xl h-[85vh] flex flex-col">
          {previewFile && previewFile.downloadPath && (
            <>
              <DialogHeader className="pr-12">
                <DialogTitle className="truncate">{previewFile.name}</DialogTitle>
              </DialogHeader>
              <iframe
                src={api.fileDownloadUrl(previewFile.downloadPath, true)}
                title={previewFile.name}
                className="flex-1 w-full rounded-2xl border bg-background"
              />
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
