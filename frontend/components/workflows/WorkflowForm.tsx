'use client';

import * as React from 'react';
import {
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  Grid,
  MenuItem,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import { zodResolver } from '@hookform/resolvers/zod';
import { Controller, useForm } from 'react-hook-form';
import { z } from 'zod';

import type { Workflow, WorkflowEngine, WorkflowFormData, WorkflowStatus } from '@/types/workflow';

/**
 * Structural subset of the backend's engine descriptor. Kept local rather than
 * reusing `EngineOption`, whose `value` is narrowed to crew engines.
 */
export interface WorkflowEngineOption {
  value: string;
  label: string;
  available: boolean;
}

const schema = z.object({
  name: z.string().min(2, 'Name must be at least 2 characters').max(140),
  description: z.string().max(2000),
  trigger: z.string().min(1, 'A trigger is required').max(120),
  status: z.enum(['Draft', 'Published', 'Archived']),
  engine: z.enum(['native', 'langgraph']),
});

/** Metadata only — nodes and edges are carried through untouched by the canvas. */
type MetadataFields = z.infer<typeof schema>;

const STATUSES: WorkflowStatus[] = ['Draft', 'Published', 'Archived'];

const TRIGGERS = ['manual', 'schedule', 'webhook', 'event'];

const EMPTY: MetadataFields = {
  name: '',
  description: '',
  trigger: 'manual',
  status: 'Draft',
  engine: 'native',
};

interface WorkflowFormProps {
  open: boolean;
  workflow: Workflow | null;
  /** Engines advertised by the backend; falls back to native-only when empty. */
  engines?: WorkflowEngineOption[];
  onClose: () => void;
  onSubmit: (data: WorkflowFormData) => Promise<void>;
}

/**
 * Create/edit dialog for workflow metadata.
 *
 * Deliberately does not edit the graph — that belongs to the React Flow canvas
 * in the Studio. On edit, the existing nodes and edges are passed straight back
 * out so saving metadata never clobbers the design.
 */
export default function WorkflowForm({
  open,
  workflow,
  engines = [],
  onClose,
  onSubmit,
}: WorkflowFormProps) {
  const {
    control,
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<MetadataFields>({
    resolver: zodResolver(schema),
    defaultValues: EMPTY,
  });

  React.useEffect(() => {
    if (!open) return;
    reset(
      workflow
        ? {
            name: workflow.name,
            description: workflow.description,
            trigger: workflow.trigger,
            status: workflow.status,
            engine: workflow.engine,
          }
        : EMPTY,
    );
  }, [open, workflow, reset]);

  const submit = handleSubmit(async (data) => {
    await onSubmit({
      ...data,
      nodes: workflow?.nodes ?? [],
      edges: workflow?.edges ?? [],
    });
  });

  const engineOptions: WorkflowEngineOption[] =
    engines.length > 0
      ? engines
      : ([
          { value: 'native', label: 'Native runtime', available: true },
          { value: 'langgraph', label: 'LangGraph StateGraph', available: true },
        ] satisfies { value: WorkflowEngine; label: string; available: boolean }[]);

  return (
    <Dialog open={open} onClose={isSubmitting ? undefined : onClose} maxWidth="sm" fullWidth>
      <DialogTitle component="div">
        <Typography variant="h6">{workflow ? 'Edit workflow' : 'New workflow'}</Typography>
        <Typography variant="caption" sx={{ color: 'text.secondary' }}>
          {workflow
            ? 'Metadata only — the graph is edited on the canvas.'
            : 'Set it up here, then compose the graph on the canvas.'}
        </Typography>
      </DialogTitle>
      <Divider />

      <form onSubmit={submit} noValidate>
        <DialogContent>
          <Stack spacing={2} sx={{ pt: 1 }}>
            <TextField
              label="Name"
              fullWidth
              autoFocus
              {...register('name')}
              error={Boolean(errors.name)}
              helperText={errors.name?.message}
            />

            <TextField
              label="Description"
              fullWidth
              multiline
              rows={3}
              placeholder="What does this workflow do, and when should it run?"
              {...register('description')}
              error={Boolean(errors.description)}
              helperText={errors.description?.message}
            />

            <Grid container spacing={2}>
              <Grid size={{ xs: 12, sm: 6 }}>
                <Controller
                  control={control}
                  name="trigger"
                  render={({ field }) => (
                    <TextField
                      {...field}
                      select
                      fullWidth
                      label="Trigger"
                      error={Boolean(errors.trigger)}
                      helperText={errors.trigger?.message}
                    >
                      {TRIGGERS.map((t) => (
                        <MenuItem key={t} value={t}>
                          {t}
                        </MenuItem>
                      ))}
                    </TextField>
                  )}
                />
              </Grid>

              <Grid size={{ xs: 12, sm: 6 }}>
                <Controller
                  control={control}
                  name="status"
                  render={({ field }) => (
                    <TextField {...field} select fullWidth label="Status">
                      {STATUSES.map((s) => (
                        <MenuItem key={s} value={s}>
                          {s}
                        </MenuItem>
                      ))}
                    </TextField>
                  )}
                />
              </Grid>

              <Grid size={{ xs: 12 }}>
                <Controller
                  control={control}
                  name="engine"
                  render={({ field }) => (
                    <TextField
                      {...field}
                      select
                      fullWidth
                      label="Execution engine"
                      helperText="LangGraph compiles the graph into a real StateGraph."
                    >
                      {engineOptions.map((e) => (
                        <MenuItem key={e.value} value={e.value} disabled={!e.available}>
                          {e.label}
                          {!e.available && ' — unavailable'}
                        </MenuItem>
                      ))}
                    </TextField>
                  )}
                />
              </Grid>
            </Grid>
          </Stack>
        </DialogContent>

        <Divider />
        <DialogActions sx={{ px: 3, py: 2 }}>
          <Button variant="text" onClick={onClose} disabled={isSubmitting}>
            Cancel
          </Button>
          <Button type="submit" disabled={isSubmitting}>
            {isSubmitting ? 'Saving…' : workflow ? 'Save changes' : 'Create workflow'}
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  );
}
