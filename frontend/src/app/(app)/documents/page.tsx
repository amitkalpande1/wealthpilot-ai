'use client';

import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import {
  Download,
  File,
  FileText,
  FileUp,
  Home,
  IdCard,
  Lock,
  Receipt,
  Search,
  ShieldCheck,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import { api } from '@/lib/api';
import { useApiQuery, useInvalidatingMutation } from '@/lib/hooks';
import { formatDate } from '@/lib/format';
import { PageHeader, listItem, AnimatedList } from '@/components/layout/page-header';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Dialog } from '@/components/ui/dialog';
import { Field, Input, Select } from '@/components/ui/input';
import { PageSkeleton, EmptyState } from '@/components/ui/skeleton';

interface Document {
  id: string;
  name: string;
  type: string;
  size: number;
  version: number;
  tags: string[] | string | null;
  mimeType?: string;
  createdAt: string;
  updatedAt?: string;
}

const DOC_TYPES = [
  'PAN',
  'AADHAAR',
  'PASSPORT',
  'INSURANCE_POLICY',
  'SALARY_SLIP',
  'FORM_16',
  'ITR',
  'PROPERTY_PAPER',
  'LOAN_PAPER',
  'BANK_STATEMENT',
  'INVESTMENT_STATEMENT',
  'OTHER',
];

function typeLabel(type: string): string {
  return type
    .toLowerCase()
    .split('_')
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

function typeIcon(type: string) {
  switch (type) {
    case 'PAN':
    case 'AADHAAR':
    case 'PASSPORT':
      return <IdCard size={16} />;
    case 'INSURANCE_POLICY':
      return <ShieldCheck size={16} />;
    case 'SALARY_SLIP':
    case 'FORM_16':
    case 'ITR':
      return <Receipt size={16} />;
    case 'PROPERTY_PAPER':
    case 'LOAN_PAPER':
      return <Home size={16} />;
    case 'BANK_STATEMENT':
    case 'INVESTMENT_STATEMENT':
      return <FileText size={16} />;
    default:
      return <File size={16} />;
  }
}

function humanSize(bytes: number | null | undefined): string {
  const b = Number(bytes ?? 0);
  if (b >= 1024 * 1024) return `${(b / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(b / 1024))} KB`;
}

function normalizeTags(tags: Document['tags']): string[] {
  if (Array.isArray(tags)) return tags.filter(Boolean);
  if (typeof tags === 'string') {
    return tags
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);
  }
  return [];
}

const EMPTY_UPLOAD = { name: '', type: 'OTHER', tags: '' };

export default function DocumentsPage() {
  const [search, setSearch] = useState('');
  const [q, setQ] = useState('');
  const [typeFilter, setTypeFilter] = useState('');

  // Debounce search input (300ms)
  useEffect(() => {
    const t = setTimeout(() => setQ(search.trim()), 300);
    return () => clearTimeout(t);
  }, [search]);

  const { data: documents, isLoading } = useApiQuery<Document[]>(
    ['documents', typeFilter, q],
    `/documents?type=${encodeURIComponent(typeFilter)}&q=${encodeURIComponent(q)}`,
  );

  const [uploadOpen, setUploadOpen] = useState(false);
  const [uploadForm, setUploadForm] = useState<typeof EMPTY_UPLOAD>(EMPTY_UPLOAD);
  const [uploadFile, setUploadFile] = useState<globalThis.File | null>(null);

  const [versionDoc, setVersionDoc] = useState<Document | null>(null);
  const [versionFile, setVersionFile] = useState<globalThis.File | null>(null);

  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);

  const upload = useInvalidatingMutation(
    (args: { form: typeof EMPTY_UPLOAD; file: globalThis.File }) => {
      const fd = new FormData();
      fd.append('file', args.file);
      fd.append('name', args.form.name || args.file.name);
      fd.append('type', args.form.type);
      fd.append('tags', args.form.tags);
      return api.post('/documents/upload', fd);
    },
    [['documents']],
    () => {
      setUploadOpen(false);
      setUploadForm(EMPTY_UPLOAD);
      setUploadFile(null);
    },
  );

  const uploadVersion = useInvalidatingMutation(
    (args: { id: string; file: globalThis.File }) => {
      const fd = new FormData();
      fd.append('file', args.file);
      return api.post(`/documents/${args.id}/version`, fd);
    },
    [['documents']],
    () => {
      setVersionDoc(null);
      setVersionFile(null);
    },
  );

  const remove = useInvalidatingMutation((id: string) => api.delete(`/documents/${id}`), [['documents']]);

  const download = async (doc: Document) => {
    setDownloadingId(doc.id);
    setDownloadError(null);
    try {
      const { url } = await api.get<{ url: string }>(`/documents/${doc.id}/download`);
      window.open(url, '_blank');
    } catch (e) {
      setDownloadError((e as Error).message);
    } finally {
      setDownloadingId(null);
    }
  };

  return (
    <div>
      <PageHeader
        title="Documents"
        subtitle="Your financial document vault — encrypted at rest"
        actions={
          <Button onClick={() => setUploadOpen(true)}>
            <UploadCloud size={15} /> Upload
          </Button>
        }
      />

      <div className="mb-5 flex flex-wrap items-center gap-3">
        <div className="relative w-full max-w-xs">
          <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-ink" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by name or tag…"
            className="pl-9"
            aria-label="Search documents"
          />
        </div>
        <Select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)} className="w-auto min-w-44" aria-label="Filter by type">
          <option value="">All types</option>
          {DOC_TYPES.map((t) => (
            <option key={t} value={t}>
              {typeLabel(t)}
            </option>
          ))}
        </Select>
        <span className="flex items-center gap-1.5 text-xs text-muted-ink">
          <Lock size={13} /> Files are encrypted at rest
        </span>
      </div>

      {downloadError && <p className="mb-3 text-xs text-status-critical">Download failed: {downloadError}</p>}

      {isLoading ? (
        <PageSkeleton />
      ) : !documents?.length ? (
        <EmptyState
          title={q || typeFilter ? 'No documents match your search' : 'No documents yet'}
          hint={q || typeFilter ? 'Try a different search or type filter.' : 'Upload your first document to build your vault.'}
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          <AnimatedList>
            {documents.map((doc) => {
              const tags = normalizeTags(doc.tags);
              return (
                <motion.div key={doc.id} variants={listItem}>
                  <Card className="flex h-full flex-col gap-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex min-w-0 items-start gap-3">
                        <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                          {typeIcon(doc.type)}
                        </span>
                        <div className="min-w-0">
                          <h3 className="truncate text-sm font-semibold" title={doc.name}>
                            {doc.name}
                          </h3>
                          <p className="text-xs text-muted-ink">
                            {humanSize(doc.size)} · uploaded {formatDate(doc.createdAt)}
                          </p>
                        </div>
                      </div>
                      <div className="flex shrink-0 gap-1">
                        <button
                          onClick={() => download(doc)}
                          disabled={downloadingId === doc.id}
                          className="rounded-lg p-1.5 text-muted-ink hover:bg-foreground/5 hover:text-foreground disabled:opacity-50"
                          aria-label="Download"
                          title="Download"
                        >
                          <Download size={14} />
                        </button>
                        <button
                          onClick={() => {
                            setVersionDoc(doc);
                            setVersionFile(null);
                          }}
                          className="rounded-lg p-1.5 text-muted-ink hover:bg-foreground/5 hover:text-foreground"
                          aria-label="Upload new version"
                          title="Upload new version"
                        >
                          <FileUp size={14} />
                        </button>
                        <button
                          onClick={() => {
                            if (window.confirm(`Delete "${doc.name}"? This cannot be undone.`)) remove.mutate(doc.id);
                          }}
                          className="rounded-lg p-1.5 text-muted-ink hover:bg-foreground/5 hover:text-status-critical"
                          aria-label="Delete"
                          title="Delete"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge>{typeLabel(doc.type)}</Badge>
                      <Badge variant={doc.version >= 2 ? 'primary' : 'outline'}>v{doc.version}</Badge>
                      {tags.map((tag) => (
                        <Badge key={tag} variant="outline">
                          {tag}
                        </Badge>
                      ))}
                    </div>
                  </Card>
                </motion.div>
              );
            })}
          </AnimatedList>
        </div>
      )}

      {/* Upload dialog */}
      <Dialog
        open={uploadOpen}
        onClose={() => setUploadOpen(false)}
        title="Upload document"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (uploadFile) upload.mutate({ form: uploadForm, file: uploadFile });
          }}
          className="space-y-3"
        >
          <label
            className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-border bg-surface/40 p-8 text-center transition-colors hover:border-primary/50 hover:bg-primary/5"
          >
            <UploadCloud size={22} className="text-muted-ink" />
            {uploadFile ? (
              <span className="text-sm font-medium">{uploadFile.name}</span>
            ) : (
              <span className="text-sm text-secondary-ink">Click to choose a file (or drop it here)</span>
            )}
            <span className="text-xs text-muted-ink">PDF, images or statements</span>
            <input
              type="file"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0] ?? null;
                setUploadFile(f);
                if (f && !uploadForm.name) setUploadForm((prev) => ({ ...prev, name: f.name.replace(/\.[^.]+$/, '') }));
              }}
            />
          </label>
          <Field label="Name">
            <Input
              value={uploadForm.name}
              onChange={(e) => setUploadForm({ ...uploadForm, name: e.target.value })}
              required
              placeholder="PAN card"
            />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Type">
              <Select value={uploadForm.type} onChange={(e) => setUploadForm({ ...uploadForm, type: e.target.value })}>
                {DOC_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {typeLabel(t)}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Tags (comma separated)">
              <Input
                value={uploadForm.tags}
                onChange={(e) => setUploadForm({ ...uploadForm, tags: e.target.value })}
                placeholder="kyc, identity"
              />
            </Field>
          </div>
          <p className="flex items-center gap-1.5 text-xs text-muted-ink">
            <Lock size={12} /> Your file is encrypted at rest in secure storage.
          </p>
          {upload.isError && <p className="text-xs text-status-critical">{(upload.error as Error).message}</p>}
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={() => setUploadOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={!uploadFile || upload.isPending}>
              {upload.isPending ? 'Uploading…' : 'Upload'}
            </Button>
          </div>
        </form>
      </Dialog>

      {/* New version dialog */}
      <Dialog
        open={!!versionDoc}
        onClose={() => setVersionDoc(null)}
        title={versionDoc ? `New version of ${versionDoc.name}` : 'New version'}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (versionDoc && versionFile) uploadVersion.mutate({ id: versionDoc.id, file: versionFile });
          }}
          className="space-y-3"
        >
          <p className="text-xs text-muted-ink">
            The current file (v{versionDoc?.version}) will be replaced and the version bumped to v{(versionDoc?.version ?? 1) + 1}.
          </p>
          <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-border bg-surface/40 p-8 text-center transition-colors hover:border-primary/50 hover:bg-primary/5">
            <FileUp size={22} className="text-muted-ink" />
            {versionFile ? (
              <span className="text-sm font-medium">{versionFile.name}</span>
            ) : (
              <span className="text-sm text-secondary-ink">Click to choose the replacement file</span>
            )}
            <input type="file" className="hidden" onChange={(e) => setVersionFile(e.target.files?.[0] ?? null)} />
          </label>
          {uploadVersion.isError && <p className="text-xs text-status-critical">{(uploadVersion.error as Error).message}</p>}
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={() => setVersionDoc(null)}>
              Cancel
            </Button>
            <Button type="submit" disabled={!versionFile || uploadVersion.isPending}>
              {uploadVersion.isPending ? 'Uploading…' : 'Upload version'}
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
