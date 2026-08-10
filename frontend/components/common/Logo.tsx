'use client';

import { Box, Typography } from '@mui/material';
import { motion } from 'framer-motion';

interface LogoProps {
  size?: number;
  showWordmark?: boolean;
  /** Slow ambient rotation on the outer ring — used on the login screen. */
  animated?: boolean;
}

export default function Logo({ size = 34, showWordmark = true, animated = false }: LogoProps) {
  return (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.25, minWidth: 0 }}>
      <Box
        component={motion.div}
        animate={animated ? { rotate: 360 } : undefined}
        transition={animated ? { duration: 24, repeat: Infinity, ease: 'linear' } : undefined}
        sx={{ width: size, height: size, flexShrink: 0 }}
      >
        <svg viewBox="0 0 40 40" width={size} height={size} aria-hidden>
          <defs>
            <linearGradient id="pa-logo-grad" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#6366F1" />
              <stop offset="55%" stopColor="#8B5CF6" />
              <stop offset="100%" stopColor="#06B6D4" />
            </linearGradient>
          </defs>
          <rect x="1.5" y="1.5" width="37" height="37" rx="11" fill="url(#pa-logo-grad)" />
          {/* Orbit ring + agent nodes: the "operating system for agents" mark */}
          <circle cx="20" cy="20" r="11" fill="none" stroke="rgba(255,255,255,.42)" strokeWidth="1.4" />
          <circle cx="20" cy="20" r="4.1" fill="#fff" />
          <circle cx="20" cy="9" r="2.7" fill="#fff" />
          <circle cx="29.5" cy="25.5" r="2.7" fill="rgba(255,255,255,.9)" />
          <circle cx="10.5" cy="25.5" r="2.7" fill="rgba(255,255,255,.9)" />
        </svg>
      </Box>

      {showWordmark && (
        <Box sx={{ minWidth: 0 }}>
          <Typography
            variant="subtitle1"
            noWrap
            sx={{ fontWeight: 800, letterSpacing: '-0.03em', lineHeight: 1.15 }}
          >
            Prime<Box component="span" sx={{ color: 'primary.main' }}>Agentic</Box>OS
          </Typography>
          <Typography
            variant="caption"
            noWrap
            sx={{ color: 'text.secondary', fontSize: '0.65rem', letterSpacing: '0.04em' }}
          >
            AI OPERATIONS CONSOLE
          </Typography>
        </Box>
      )}
    </Box>
  );
}
