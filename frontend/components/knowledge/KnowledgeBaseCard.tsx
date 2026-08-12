'use client';

import {
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Divider,
  LinearProgress,
  Stack,
  Tooltip,
  Typography,
} from '@mui/material';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import EditIcon from '@mui/icons-material/Edit';
import FolderOpenIcon from '@mui/icons-material/FolderOpen';
import UploadFileIcon from '@mui/icons-material/UploadFile';
import { motion } from 'framer-motion';

import type { KnowledgeBase, KnowledgeBaseStatus } from '@/types/knowledge';

const STATUS_COLOR: Record<KnowledgeBaseStatus, 'success' | 'warning' | 'error'> = {
  Ready: 'success',
  Indexing: 'warning',
  Error: 'error',
};

export interface KnowledgeBaseCardProps {
  knowledgeBase: KnowledgeBase;
  index?: number;
  busy?: boolean;
  onOpen?: (knowledgeBaseId: string) => void;
  onUpload?: (knowledgeBaseId: string) => void;
  onEdit?: (knowledgeBaseId: string) => void;
  onDelete?: (knowledgeBaseId: string) => void;
}

/**
 * Summary of one knowledge base.
 *
 * The headline number is embedded-vs-total chunks: a base can hold documents
 * that never made it into the vector index, and those are invisible to search.
 */
export default function KnowledgeBaseCard({
  knowledgeBase: kb,
  index = 0,
  busy = false,
  onOpen,
  onUpload,
  onEdit,
  onDelete,
}: KnowledgeBaseCardProps) {
  const coverage = kb.chunkCount > 0 ? Math.round((kb.vectorCount / kb.chunkCount) * 100) : 0;

  return (
    <Card
      component={motion.div}
      layout
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, delay: Math.min(index * 0.05, 0.3) }}
      sx={{
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        '&:hover': { borderColor: 'primary.main' },
      }}
    >
      <CardContent sx={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 1.5 }}>
        <Stack direction="row" spacing={1} alignItems="flex-start">
          <Box sx={{ flex: 1, minWidth: 0 }}>
            <Typography variant="subtitle1" sx={{ fontWeight: 700, lineHeight: 1.35 }} noWrap>
              {kb.name}
            </Typography>
            <Typography variant="caption" sx={{ color: 'text.secondary' }}>
              {kb.provider} · {kb.vectorStore}
            </Typography>
          </Box>
          <Chip
            size="small"
            variant="outlined"
            color={STATUS_COLOR[kb.status]}
            label={kb.status}
          />
        </Stack>

        <Typography
          variant="body2"
          sx={{
            color: 'text.secondary',
            display: '-webkit-box',
            WebkitLineClamp: 2,
            WebkitBoxOrient: 'vertical',
            overflow: 'hidden',
            minHeight: 40,
          }}
        >
          {kb.description || 'No description.'}
        </Typography>

        <Stack direction="row" spacing={0.75} flexWrap="wrap" useFlexGap>
          <Chip size="small" variant="outlined" label={`${kb.documentCount} docs`} />
          <Chip size="small" variant="outlined" label={`${kb.chunkCount} chunks`} />
          <Tooltip title="Characters per chunk, with overlap carried between them">
            <Chip
              size="small"
              variant="outlined"
              label={`${kb.chunkSize}/${kb.chunkOverlap}`}
              sx={{ opacity: 0.8 }}
            />
          </Tooltip>
          {kb.embeddingModel && (
            <Chip size="small" variant="outlined" label={kb.embeddingModel} sx={{ opacity: 0.8 }} />
          )}
        </Stack>

        <Box>
          <Stack direction="row" justifyContent="space-between" sx={{ mb: 0.5 }}>
            <Typography variant="caption" sx={{ color: 'text.disabled' }}>
              Indexed
            </Typography>
            <Typography variant="caption" sx={{ fontWeight: 650, color: 'text.disabled' }}>
              {kb.chunkCount ? `${kb.vectorCount}/${kb.chunkCount} chunks` : 'no content yet'}
            </Typography>
          </Stack>
          <LinearProgress
            variant="determinate"
            value={coverage}
            color={coverage === 100 ? 'success' : coverage >= 80 ? 'warning' : 'error'}
          />
        </Box>

        <Box sx={{ flex: 1 }} />
        <Divider />

        <Stack direction="row" spacing={1}>
          <Button
            fullWidth
            size="small"
            startIcon={<FolderOpenIcon />}
            disabled={busy}
            onClick={() => onOpen?.(kb.knowledgeBaseId)}
          >
            Open
          </Button>
          <Button
            fullWidth
            size="small"
            variant="outlined"
            startIcon={<UploadFileIcon />}
            disabled={busy}
            onClick={() => onUpload?.(kb.knowledgeBaseId)}
          >
            Upload
          </Button>
          {onEdit && (
            <Tooltip title="Edit settings">
              <span>
                <Button
                  size="small"
                  variant="outlined"
                  disabled={busy}
                  onClick={() => onEdit(kb.knowledgeBaseId)}
                  sx={{ minWidth: 40, px: 1 }}
                >
                  <EditIcon fontSize="small" />
                </Button>
              </span>
            </Tooltip>
          )}
          {onDelete && (
            <Tooltip title="Delete base and its vectors">
              <span>
                <Button
                  size="small"
                  variant="outlined"
                  color="error"
                  disabled={busy}
                  onClick={() => onDelete(kb.knowledgeBaseId)}
                  sx={{ minWidth: 40, px: 1 }}
                >
                  <DeleteOutlineIcon fontSize="small" />
                </Button>
              </span>
            </Tooltip>
          )}
        </Stack>
      </CardContent>
    </Card>
  );
}
