import type { Metadata, Viewport } from 'next';
import InitColorSchemeScript from '@mui/material/InitColorSchemeScript';

import AppProviders from '@/providers/AppProviders';

export const metadata: Metadata = {
  title: {
    default: 'PrimeAgenticOS',
    template: '%s · PrimeAgenticOS',
  },
  description:
    'Enterprise control plane for creating, orchestrating, monitoring and governing AI agents, crews, workflows, memory and knowledge graphs.',
  applicationName: 'PrimeAgenticOS',
  keywords: ['Agentic AI', 'CrewAI', 'GraphRAG', 'Dify', 'n8n', 'LLM Ops', 'AI Agents'],
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#F7F8FC' },
    { media: '(prefers-color-scheme: dark)', color: '#080B16' },
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=JetBrains+Mono:wght@400;500&display=swap"
        />
      </head>
      <body>
        {/*
          Stamps data-theme onto <html> before first paint from MUI's stored
          preference, so a dark-mode reload never flashes light. Must match the
          theme's colorSchemeSelector.
        */}
        <InitColorSchemeScript attribute="data-theme" defaultMode="light" />
        <AppProviders>{children}</AppProviders>
      </body>
    </html>
  );
}
