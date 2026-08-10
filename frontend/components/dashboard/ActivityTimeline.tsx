'use client';

import { Box, Stack, Typography } from '@mui/material';
import AccountTreeIcon from '@mui/icons-material/AccountTree';
import AssignmentTurnedInIcon from '@mui/icons-material/AssignmentTurnedIn';
import HubIcon from '@mui/icons-material/Hub';
import SchemaIcon from '@mui/icons-material/Schema';
import SmartToyIcon from '@mui/icons-material/SmartToy';
import type { SvgIconComponent } from '@mui/icons-material';
import { motion } from 'framer-motion';

import type { StatusTone, TimelineEvent } from '@/types/dashboard';

const META: Record<TimelineEvent['type'], { icon: SvgIconComponent; tone: StatusTone }> = {
  crew: { icon: HubIcon, tone: 'secondary' },
  approval: { icon: AssignmentTurnedInIcon, tone: 'warning' },
  graph: { icon: SchemaIcon, tone: 'success' },
  agent: { icon: SmartToyIcon, tone: 'primary' },
  workflow: { icon: AccountTreeIcon, tone: 'info' },
};

export default function ActivityTimeline({ events }: { events: TimelineEvent[] }) {
  if (!events.length) {
    return (
      <Stack sx={{ py: 4 }} alignItems="center" spacing={0.75}>
        <Typography variant="body2" color="text.secondary">
          No events yet
        </Typography>
        <Typography variant="caption" color="text.disabled" sx={{ textAlign: 'center' }}>
          Run a workflow, crew or agent and activity appears here.
        </Typography>
      </Stack>
    );
  }

  return (
    <Stack sx={{ position: 'relative' }}>
      {/* Continuous rail behind the nodes */}
      <Box
        sx={{
          position: 'absolute',
          left: 15,
          top: 16,
          bottom: 16,
          width: '2px',
          bgcolor: 'divider',
        }}
      />

      {events.map((event, i) => {
        const { icon: Icon, tone } = META[event.type] ?? META.workflow;
        return (
          <Stack
            key={event.id}
            component={motion.div}
            initial={{ opacity: 0, x: -10 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.34, delay: i * 0.08 }}
            direction="row"
            spacing={1.75}
            sx={{ py: 1.25, position: 'relative' }}
          >
            <Box
              sx={(t) => ({
                width: 32,
                height: 32,
                flexShrink: 0,
                borderRadius: '50%',
                display: 'grid',
                placeItems: 'center',
                color: t.vars.palette[tone].main,
                bgcolor: t.vars.palette.background.paper,
                border: 2,
                borderColor: `rgba(${t.vars.palette[tone].mainChannel} / 0.28)`,
                zIndex: 1,
              })}
            >
              <Icon sx={{ fontSize: 15 }} />
            </Box>

            <Box sx={{ minWidth: 0, pt: 0.375 }}>
              <Typography variant="body2" sx={{ fontWeight: 550, lineHeight: 1.45 }}>
                {event.label}
              </Typography>
              <Typography variant="caption" sx={{ color: 'text.disabled' }}>
                {event.at}
              </Typography>
            </Box>
          </Stack>
        );
      })}
    </Stack>
  );
}
