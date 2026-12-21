import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // `next dev` would write an AGENTS.md at the root (agent rules, upgrade reminders); this repo's
  // instructions for agents are CLAUDE.md and .claude/
  agentRules: false,
  experimental: { agentUpgrade: false },
};

export default nextConfig;
