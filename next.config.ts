import type { NextConfig } from 'next';
const nextConfig: NextConfig = {
  devIndicators: false,
  serverExternalPackages: ['pg'],
  poweredByHeader: false,
  async headers() { return [{ source: '/(.*)', headers: [
    { key: 'X-Content-Type-Options', value: 'nosniff' },
    { key: 'Referrer-Policy', value: 'same-origin' },
    { key: 'X-Frame-Options', value: 'DENY' }
  ] }]; }
};
export default nextConfig;
