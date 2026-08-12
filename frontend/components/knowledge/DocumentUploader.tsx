'use client';

import * as React from 'react';
import {
  Alert,
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  IconButton,
  LinearProgress,
  Skeleton,
  Stack,
  Tooltip,
  Typography,
} from '@mui/material';
import AutorenewIcon from '@mui/icons-material/Autorenew';
import DeleteIcon from '@mui/icons-material/DeleteOutline';
import DescriptionIcon from '@mui/icons-material/Description';
import UploadFileIcon from '@mui/icons-material/UploadFile';
import { motion } from 'framer-motion';

import { EmptyState } from '@/components/common/StateViews';
import type { DocumentStatus, KnowledgeBase, KnowledgeDocument } from '@/types/knowledge';

/**
 * Formats the backend actually parses. PDFs need a text layer — a scan is
 * rejected with a message rather than indexed as an empty document. Legacy
 * Office formats (.doc, .xls, .ppt) have no parser and are refused server-side.
 */
const ACCEPT = '.txt,.md,.markdown,.csv,.json,.html,.htm,.log,.rst,.pdf,.docx';

const STATUS_COLOR: Record<DocumentStatus, 'success' | 'warning' | 'error' | 'info'> = {
  Uploaded: 'info',
  Parsing: 'warning',
  Chunking: 'warning',
  Embedding: 'warning',
  Indexed: 'success',
  Failed: 'error',
};

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 ** 2) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 ** 2).toFixed(2)} MB`;
}

export interface DocumentUploaderProps {
  open: boolean;
  knowledgeBase: KnowledgeBase | null;
  documents: KnowledgeDocument[];
  loading?: boolean;
  onClose: () => void;
  onUpload: (file: File, onProgress: (percent: number) => void) => Promise<void>;
  onReindex: (documentId: string) => Promise<void>;
  onDelete: (documentId: string) => Promise<void>;
}

/**
 * Upload documents into a knowledge base and watch them through the ingestion
 * pipeline.
 *
 * Ingestion runs synchronously on the server (parse, chunk, embed), so the
 * request stays open until the document is indexed — the progress bar tracks
 * the upload, then the row reports the outcome per stage.
 */
export default function DocumentUploader({
  open,
  knowledgeBase,
  documents,
  loading = false,
  onClose,
  onUpload,
  onReindex,
  onDelete,
}: DocumentUploaderProps) {
  const inputRef = React.useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = React.useState(false);
  const [uploading, setUploading] = React.useState(false);
  const [progress, setProgress] = React.useState(0);
  const [busyId, setBusyId] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  const send = async (files: FileList | File[] | null) => {
    if (!files || files.length === 0) return;
    setError(null);
    setUploading(true);
    try {
      // Sequential: each upload embeds inline, and firing them together would
      // queue several minute-long requests against one embedding model.
      for (const file of Array.from(files)) {
        setProgress(0);
        await onUpload(file, setProgress);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed');
    } finally {
      setUploading(false);
      setProgress(0);
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  const act = async (documentId: string, fn: (id: string) => Promise<void>) => {
    setBusyId(documentId);
    setError(null);
    try {
      await fn(documentId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Action failed');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={uploading ? undefined : onClose}
      maxWidth="md"
      fullWidth
    >
      <DialogTitle component="div">
        <Typography variant="h6">{knowledgeBase?.name ?? 'Documents'}</Typography>
        <Typography variant="caption" sx={{ color: 'text.secondary' }}>
          Uploaded files are parsed, chunked at {knowledgeBase?.chunkSize ?? 1200} characters
          and embedded into the shared vector index.
        </Typography>
      </DialogTitle>
      <Divider />

      <DialogContent>
        <Stack spacing={2} sx={{ pt: 1 }}>
          {error && <Alert severity="error">{error}</Alert>}

          {/* Drop zone */}
          <Box
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              if (!uploading) void send(e.dataTransfer.files);
            }}
            onClick={() => !uploading && inputRef.current?.click()}
            sx={(t) => ({
              border: '2px dashed',
              borderColor: dragging ? t.vars.palette.primary.main : t.vars.palette.divider,
              borderRadius: 2,
              bgcolor: dragging
                ? `rgba(${t.vars.palette.primary.mainChannel} / 0.06)`
                : 'transparent',
              px: 3,
              py: 4,
              textAlign: 'center',
              cursor: uploading ? 'default' : 'pointer',
              transition: 'border-color .2s, background-color .2s',
            })}
          >
            <UploadFileIcon sx={{ fontSize: 34, color: 'text.disabled', mb: 1 }} />
            <Typography variant="body2" sx={{ fontWeight: 650 }}>
              {dragging ? 'Drop to upload' : 'Drag files here, or click to browse'}
            </Typography>
            <Typography variant="caption" sx={{ color: 'text.secondary', display: 'block', mt: 0.5 }}>
              PDF, Word (.docx), Text, Markdown, CSV, JSON, HTML · up to 5 MB each
            </Typography>
            <input
              ref={inputRef}
              type="file"
              hidden
              multiple
              accept={ACCEPT}
              onChange={(e) => void send(e.target.files)}
            />
          </Box>

          {uploading && (
            <Box>
              <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                {progress < 100
                  ? `Uploading… ${progress}%`
                  : 'Parsing, chunking and embedding — this can take a minute.'}
              </Typography>
              <LinearProgress
                variant={progress > 0 && progress < 100 ? 'determinate' : 'indeterminate'}
                value={progress}
                sx={{ mt: 0.5 }}
              />
            </Box>
          )}

          <Divider />

          {/* Document list */}
          {loading ? (
            <Stack spacing={1}>
              {Array.from({ length: 3 }).map((_, i) => (
                <Skeleton key={i} variant="rounded" height={64} />
              ))}
            </Stack>
          ) : documents.length === 0 ? (
            <EmptyState
              dense
              icon={DescriptionIcon}
              title="No documents yet"
              description="Upload a file and it will be indexed into this knowledge base."
            />
          ) : (
            <Stack spacing={1}>
              {documents.map((doc, i) => (
                <Box
                  key={doc.documentId}
                  component={motion.div}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.25, delay: Math.min(i * 0.04, 0.2) }}
                  sx={(t) => ({
                    border: 1,
                    borderColor: t.vars.palette.divider,
                    borderRadius: 2,
                    px: 2,
                    py: 1.25,
                  })}
                >
                  <Stack direction="row" spacing={1.5} alignItems="flex-start">
                    <Box sx={{ flex: 1, minWidth: 0 }}>
                      <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 0.5 }}>
                        <Typography variant="body2" sx={{ fontWeight: 650 }} noWrap>
                          {doc.filename}
                        </Typography>
                        <Chip
                          size="small"
                          variant="outlined"
                          color={STATUS_COLOR[doc.status]}
                          label={doc.status}
                        />
                      </Stack>

                      <Stack direction="row" spacing={1.5} flexWrap="wrap" useFlexGap>
                        <Typography variant="caption" sx={{ color: 'text.disabled' }}>
                          {formatBytes(doc.sizeBytes)}
                        </Typography>
                        <Typography variant="caption" sx={{ color: 'text.disabled' }}>
                          {doc.embeddedCount}/{doc.chunkCount} chunks indexed
                        </Typography>
                        <Typography variant="caption" sx={{ color: 'text.disabled' }}>
                          by {doc.uploadedBy}
                        </Typography>
                      </Stack>

                      {doc.error && (
                        <Typography variant="caption" sx={{ color: 'error.main', display: 'block', mt: 0.5 }}>
                          {doc.error}
                        </Typography>
                      )}
                    </Box>

                    <Stack direction="row" spacing={0.25}>
                      <Tooltip title="Re-chunk and re-embed">
                        <span>
                          <IconButton
                            size="small"
                            disabled={busyId === doc.documentId || uploading}
                            onClick={() => void act(doc.documentId, onReindex)}
                          >
                            <AutorenewIcon fontSize="small" />
                          </IconButton>
                        </span>
                      </Tooltip>
                      <Tooltip title="Delete document and its vectors">
                        <span>
                          <IconButton
                            size="small"
                            color="error"
                            disabled={busyId === doc.documentId || uploading}
                            onClick={() => void act(doc.documentId, onDelete)}
                          >
                            <DeleteIcon fontSize="small" />
                          </IconButton>
                        </span>
                      </Tooltip>
                    </Stack>
                  </Stack>
                </Box>
              ))}
            </Stack>
          )}
        </Stack>
      </DialogContent>

      <Divider />
      <DialogActions sx={{ px: 3, py: 2 }}>
        <Button variant="text" onClick={onClose} disabled={uploading}>
          Close
        </Button>
        <Button
          startIcon={<UploadFileIcon />}
          onClick={() => inputRef.current?.click()}
          disabled={uploading}
        >
          {uploading ? 'Uploading…' : 'Choose files'}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
