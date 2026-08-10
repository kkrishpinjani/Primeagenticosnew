import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Emits a self-contained server for the Docker runtime stage.
  output: 'standalone',
  // The floating dev badge sits on top of the sidebar footer and shows up in
  // demo recordings; the build output already tells us what we need.
  devIndicators: false,
  // Tree-shake MUI barrel imports so dev compiles stay fast.
  modularizeImports: {
    '@mui/icons-material': {
      transform: '@mui/icons-material/{{member}}',
    },
  },
};

export default nextConfig;
