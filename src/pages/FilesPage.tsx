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
  Sparkles,
} from 'lucide-react';
import type { FolderPayload, NewDocumentsPayload, SubjectRow } from '@shared/types';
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
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { type FilesSubTab, useApp } from '@/context/AppContext';
import { cacheScope, readSwr, writeSwr } from '@/lib/swrCache';
import { formatIsoDate } from '@/lib/utils';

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
  const {
    user,
    filesSubTab,
    setFilesSubTab,
    selectedFolderId,
    openFolder,
    setUnreadDocsCount,
    pushToast,
  } = useApp();
  const scope = cacheScope(user);
  const cachedSubjects = readSwr<{ subjects: SubjectRow[] }>(scope, 'subjects');
  const [subjects, setSubjects] = useState<SubjectRow[]>(() =>
    (cachedSubjects?.subjects ?? []).filter((s) => Boolean(s.folderId))
  );
  const [breadcrumbs, setBreadcrumbs] = useState<{ id: string; name: string }[]>([]);
  const [folder, setFolder] = useState<FolderPayload | null>(null);
  const [loadingSubjects, setLoadingSubjects] = useState(() => !cachedSubjects);
  const [loadingFolder, setLoadingFolder] = useState(false);

  const [newDocs, setNewDocs] = useState<NewDocumentsPayload | null>(() =>
    readSwr<NewDocumentsPayload>(scope, 'new-docs')
  );
  const [loadingNewDocs, setLoadingNewDocs] = useState(false);

  const [query, setQuery] = useState('');
  const [previewFile, setPreviewFile] = useState<{ name: string; downloadPath: string } | null>(null);

  async function loadNewDocs(refresh = false) {
    setLoadingNewDocs(true);
    try {
      const res = await api.getNewDocuments(refresh);
      setNewDocs(res);
      writeSwr(scope, 'new-docs', res);
      setUnreadDocsCount(res.unreadCount);
    } catch (err) {
      if (!newDocs) pushToast('error', (err as Error).message);
    } finally {
      setLoadingNewDocs(false);
    }
  }

  useEffect(() => {
    loadNewDocs(false);
  }, [scope]);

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
          const match = withFolders.find((s) => s.folderId === selectedFolderId);
          openRootFolder(
            selectedFolderId,
            match ? `${match.code} ${match.name}` : `Složka #${selectedFolderId}`
          );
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
            Dokumentový server IS MENDELU — složky předmětů, nové soubory a inline náhled PDF
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            if (filesSubTab === 'new') loadNewDocs(true);
            else if (folder) loadFolder(folder.folderId, true);
          }}
          disabled={loadingFolder || loadingNewDocs}
          className="self-start"
        >
          <RefreshCw className={loadingFolder || loadingNewDocs ? 'animate-spin' : ''} />
          Obnovit
        </Button>
      </div>

      {/* Sub-tabs: Podle předmětů / Nové dokumenty */}
      <Tabs value={filesSubTab} onValueChange={(v) => setFilesSubTab(v as FilesSubTab)}>
        <TabsList>
          <TabsTrigger value="folders">
            <FolderOpen className="hidden size-3.5 sm:block" />
            Podle předmětů
          </TabsTrigger>
          <TabsTrigger value="new">
            <Sparkles className="hidden size-3.5 sm:block" />
            Nové dokumenty
            {newDocs && newDocs.unreadCount > 0 && (
              <Badge variant="secondary" className="font-mono ml-1 tabular-nums">
                {newDocs.unreadCount}
              </Badge>
            )}
          </TabsTrigger>
        </TabsList>
      </Tabs>

      {filesSubTab === 'new' ? (
        <Card className="py-0">
          <CardContent className="p-0 divide-y">
            {loadingNewDocs && !newDocs ? (
              <div className="p-6 space-y-3">
                {Array.from({ length: 4 }).map((_, i) => (
                  <Skeleton key={i} className="h-14 w-full rounded-2xl" />
                ))}
              </div>
            ) : !newDocs || newDocs.items.length === 0 ? (
              <div className="py-12 text-center text-muted-foreground">
                Žádné nové dokumenty za poslední období.
              </div>
            ) : (
              newDocs.items.map((doc) => (
                <div
                  key={doc.id}
                  className="px-6 py-4 hover:bg-muted/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <div className="mt-1 shrink-0">{fileIcon(doc.mimeType)}</div>
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-medium break-all">{doc.name}</span>
                        {doc.unread && <Badge className="text-[10px] h-4">Nové</Badge>}
                        <Badge variant="outline" className="font-mono uppercase text-[10px]">
                          {doc.mimeType}
                        </Badge>
                      </div>
                      {doc.comment && (
                        <div className="text-xs text-muted-foreground">{doc.comment}</div>
                      )}
                      <div className="text-xs text-muted-foreground flex items-center gap-3 flex-wrap pt-0.5">
                        {doc.folderName && (
                          <button
                            type="button"
                            onClick={() => doc.folderId && openFolder(doc.folderId)}
                            className="text-primary hover:underline font-medium"
                          >
                            {doc.folderName}
                          </button>
                        )}
                        {doc.author && <span>{doc.author}</span>}
                        {doc.addedAt && <span className="font-mono tabular-nums">{doc.addedAt}</span>}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0 pl-7 sm:pl-0">
                    {doc.downloadPath &&
                      ['pdf', 'png', 'jpg', 'jpeg'].includes(doc.mimeType) && (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() =>
                            setPreviewFile({ name: doc.name, downloadPath: doc.downloadPath! })
                          }
                        >
                          <Eye />
                          Náhled
                        </Button>
                      )}
                    {doc.downloadPath ? (
                      <Button size="sm" render={<a href={api.fileDownloadUrl(doc.downloadPath)} />}>
                        <Download />
                        Stáhnout
                      </Button>
                    ) : doc.folderId ? (
                      <Button variant="outline" size="sm" onClick={() => openFolder(doc.folderId!)}>
                        Otevřít složku
                      </Button>
                    ) : null}
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      ) : (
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
                      onClick={() =>
                        s.folderId && openRootFolder(s.folderId, `${s.code} ${s.name}`)
                      }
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
                              {(f.modified ?? f.date) && (
                                <span className="font-mono tabular-nums">{formatIsoDate((f.modified ?? f.date)!)}</span>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0 pl-7 sm:pl-0">
                          {f.downloadPath &&
                            ['pdf', 'png', 'jpg', 'jpeg'].includes(f.mimeType) && (
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() =>
                                  setPreviewFile({ name: f.name, downloadPath: f.downloadPath! })
                                }
                              >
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
      )}

      {/* Inline Preview Dialog */}
      <Dialog open={Boolean(previewFile)} onOpenChange={(open) => !open && setPreviewFile(null)}>
        <DialogContent className="sm:max-w-5xl h-[85vh] flex flex-col">
          {previewFile && (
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
