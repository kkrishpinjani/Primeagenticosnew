'use client';

import * as React from 'react';
import { Box, Card, CardContent, Divider, Stack, Typography } from '@mui/material';
import { motion } from 'framer-motion';

interface PanelCardProps {
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
  children: React.ReactNode;
  delay?: number;
  /** Removes CardContent padding — for edge-to-edge content like charts. */
  flush?: boolean;
}

export default function PanelCard({
  title,
  subtitle,
  action,
  children,
  delay = 0,
  flush = false,
}: PanelCardProps) {
  return (
    <Card
      component={motion.div}
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.45, delay, ease: [0.22, 1, 0.36, 1] }}
      sx={{ height: '100%', display: 'flex', flexDirection: 'column' }}
    >
      <Stack
        direction="row"
        alignItems="center"
        justifyContent="space-between"
        spacing={2}
        sx={{ px: 2.5, py: 2 }}
      >
        <Box sx={{ minWidth: 0 }}>
          <Typography variant="h6" noWrap>
            {title}
          </Typography>
          {subtitle && (
            <Typography variant="caption" sx={{ color: 'text.secondary' }} noWrap>
              {subtitle}
            </Typography>
          )}
        </Box>
        {action}
      </Stack>

      <Divider />

      <CardContent sx={{ flex: 1, ...(flush && { p: 1.5, '&:last-child': { pb: 1.5 } }) }}>
        {children}
      </CardContent>
    </Card>
  );
}
