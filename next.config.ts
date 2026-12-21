import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // `next dev` would write an AGENTS.md at the root (agent rules, upgrade reminders); this repo's
  // instructions for agents are CLAUDE.md and .claude/
  agentRules: false,
  experimental: { agentUpgrade: false },
  // moilolon.com/index.html was the page while the site was a folder served as it is, and links
  // to it may be out there: it stays the same page as /, rewritten (not redirected). Vercel serves
  // the rewrite from its routes, so the page is still static, with no function.
  async rewrites() {
    return [{ source: '/index.html', destination: '/' }];
  },
};

export default nextConfig;
