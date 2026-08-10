'use client';

import { Box, Button, Stack, Typography } from '@mui/material';
import ErrorOutlineIcon from '@mui/icons-material/ErrorOutline';
import InboxIcon from '@mui/icons-material/Inbox';
import RefreshIcon from '@mui/icons-material/Refresh';
import type { SvgIconComponent } from '@mui/icons-material';
import { motion } from 'framer-motion';

interface BaseStateProps {
  title: string;
  description?: string;
  icon?: SvgIconComponent;
  action?: { label: string; onClick: () => void };
  dense?: boolean;
}

function StateFrame({
  title,
  description,
  icon: Icon = InboxIcon,
  action,
  dense = false,
  tone = 'primary',
  actionIcon: ActionIcon,
}: BaseStateProps & { tone?: 'primary' | 'error'; actionIcon?: SvgIconComponent }) {
  return (
    <Stack
      component={motion.div}
      initial={{ opacity: 0, scale: 0.97 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ duration: 0.32 }}
      alignItems="center"
      justifyContent="center"
      spacing={1.5}
      sx={{ py: dense ? 4 : 7, px: 3, textAlign: 'center' }}
    >
      <Box
        sx={(t) => ({
          width: 60,
          height: 60,
          borderRadius: '50%',
          display: 'grid',
          placeItems: 'center',
          color: t.vars.palette[tone].main,
          bgcolor: `rgba(${t.vars.palette[tone].mainChannel} / 0.1)`,
        })}
      >
        <Icon sx={{ fontSize: 28 }} />
      </Box>

      <Typography variant="h6" sx={{ fontWeight: 650 }}>
        {title}
      </Typography>

      {description && (
        <Typography variant="body2" sx={{ color: 'text.secondary', maxWidth: 380 }}>
          {description}
        </Typography>
      )}

      {action && (
        <Button
          variant="outlined"
          size="small"
          onClick={action.onClick}
          startIcon={ActionIcon ? <ActionIcon /> : undefined}
          sx={{ mt: 0.5 }}
        >
          {action.label}
        </Button>
      )}
    </Stack>
  );
}

export function EmptyState(props: BaseStateProps) {
  return <StateFrame {...props} tone="primary" />;
}

export function ErrorState({
  title = 'Something went wrong',
  description,
  onRetry,
  dense,
}: {
  title?: string;
  description?: string;
  onRetry?: () => void;
  dense?: boolean;
}) {
  return (
    <StateFrame
      title={title}
      description={description}
      icon={ErrorOutlineIcon}
      tone="error"
      dense={dense}
      actionIcon={RefreshIcon}
      action={onRetry ? { label: 'Try again', onClick: onRetry } : undefined}
    />
  );
}
