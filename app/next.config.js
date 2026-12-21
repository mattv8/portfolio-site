const watchPollIntervalMs = Number(process.env.WATCH_POLL_INTERVAL_MS) || undefined;

/** @type {import('next').NextConfig} */
module.exports = {
  outputFileTracingRoot: __dirname,
  reactStrictMode: true,
  poweredByHeader: false,
  output: 'standalone',
  images: { unoptimized: true },
  agentRules: false,
  allowedDevOrigins: ['127.0.0.1'],
  watchOptions: { pollIntervalMs: watchPollIntervalMs },
  experimental: { agentUpgrade: false },
  async headers() {
    return [{ source: '/api/resume', headers: [{ key: 'Cache-Control', value: 'private, no-store' }] }];
  },
};
