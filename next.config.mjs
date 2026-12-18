/** @type {import('next').NextConfig} */
const nextConfig = {
  allowedDevOrigins: ['192.168.0.101'],
  reactStrictMode: true,
  headers: async () => [
    // Keep account, payment and API responses private. Next manages public
    // static pages, revalidation and fingerprinted framework assets.
    ...[
      'api', 'admin', 'auth', 'profile', 'checkout', 'login', 'register',
      'signup', 'forgot-password', 'reset-password', 'reset-password-sent', 'verify-email',
    ].map(route => ({
      source: '/' + route + '/:path*',
      headers: [{ key: 'Cache-Control', value: 'private, no-store, max-age=0' }],
    })),
    {
      source: '/home-art/:path*',
      headers: [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }],
    },
    {
      source: '/:path*',
      headers: [
        {
          key: 'X-Content-Type-Options',
          value: 'nosniff',
        },
        {
          key: 'X-Frame-Options',
          value: 'DENY',
        },
        {
          key: 'Referrer-Policy',
          value: 'strict-origin-when-cross-origin',
        },
        {
          key: 'Permissions-Policy',
          value: 'camera=(), microphone=(), geolocation=()',
        },
      ],
    },
  ],
};

export default nextConfig;
