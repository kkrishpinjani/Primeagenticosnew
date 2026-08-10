'use client';

import * as React from 'react';
import { Box } from '@mui/material';
import { motion } from 'framer-motion';

/**
 * Login-panel backdrop: three slow-drifting gradient blobs over a grid, plus a
 * sparse constellation of drifting nodes. Positions are seeded deterministically
 * so server and client render identically (Math.random would hydrate-mismatch).
 */

/**
 * Integer LCG (Numerical Recipes constants). Deliberately not Math.sin-based:
 * transcendental functions are allowed to differ in the last bit between
 * engines, so a sin-seeded layout renders at slightly different sizes under
 * Node than under the browser and hydration mismatches. Integer math and
 * rounded output are bit-identical everywhere.
 */
function lcg(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

const round2 = (n: number) => Math.round(n * 100) / 100;

const NODES = (() => {
  const rand = lcg(20260808);
  return Array.from({ length: 22 }, (_, i) => ({
    left: round2(rand() * 100),
    top: round2(rand() * 100),
    size: round2(2 + rand() * 3),
    delay: (i % 7) * 0.6,
    duration: 7 + (i % 5) * 1.6,
  }));
})();

const BLOBS = [
  { color: '#6366F1', size: 460, top: '-12%', left: '-8%', dx: 60, dy: 40, duration: 19 },
  { color: '#8B5CF6', size: 400, top: '38%', left: '52%', dx: -50, dy: 55, duration: 23 },
  { color: '#06B6D4', size: 340, top: '68%', left: '4%', dx: 70, dy: -40, duration: 27 },
];

export default function AuroraBackdrop() {
  return (
    <Box sx={{ position: 'absolute', inset: 0, overflow: 'hidden' }} aria-hidden>
      {/* Base wash */}
      <Box
        sx={{
          position: 'absolute',
          inset: 0,
          background: 'linear-gradient(145deg,#0B1020 0%,#151A35 48%,#1A1246 100%)',
        }}
      />

      {/* Drifting colour blobs */}
      {BLOBS.map((blob, i) => (
        <Box
          key={i}
          component={motion.div}
          animate={{ x: [0, blob.dx, 0], y: [0, blob.dy, 0], scale: [1, 1.12, 1] }}
          transition={{ duration: blob.duration, repeat: Infinity, ease: 'easeInOut' }}
          sx={{
            position: 'absolute',
            top: blob.top,
            left: blob.left,
            width: blob.size,
            height: blob.size,
            borderRadius: '50%',
            background: `radial-gradient(circle, ${blob.color}66 0%, ${blob.color}00 68%)`,
            filter: 'blur(46px)',
          }}
        />
      ))}

      {/* Engineering grid */}
      <Box
        sx={{
          position: 'absolute',
          inset: 0,
          backgroundImage:
            'linear-gradient(rgba(255,255,255,.05) 1px, transparent 1px),' +
            'linear-gradient(90deg, rgba(255,255,255,.05) 1px, transparent 1px)',
          backgroundSize: '52px 52px',
          maskImage: 'radial-gradient(ellipse at 50% 40%, #000 25%, transparent 78%)',
          WebkitMaskImage: 'radial-gradient(ellipse at 50% 40%, #000 25%, transparent 78%)',
        }}
      />

      {/* Constellation */}
      {NODES.map((node, i) => (
        <Box
          key={i}
          component={motion.span}
          animate={{ y: [0, -18, 0], opacity: [0.15, 0.75, 0.15] }}
          transition={{
            duration: node.duration,
            repeat: Infinity,
            delay: node.delay,
            ease: 'easeInOut',
          }}
          sx={{
            position: 'absolute',
            left: `${node.left}%`,
            top: `${node.top}%`,
            width: node.size,
            height: node.size,
            borderRadius: '50%',
            bgcolor: '#A5B4FC',
            boxShadow: '0 0 10px rgba(165,180,252,.85)',
          }}
        />
      ))}
    </Box>
  );
}
