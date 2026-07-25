import { adminJobs } from "./admin.ts";
import type { JobRegistry } from "./registry.ts";

/**
 * Every job in the backend.
 *
 * The "services" of the original sketch — YouTube sweeps, Podcast Index seeding
 * and polling, language confirmation, classification, reachability — are a
 * logical decomposition, not separate deployables (ADR-0009). Each is an entry
 * point registered here, runnable on its own with `npm run job -- <name>`.
 */
export const jobs = {
  ...adminJobs,
} satisfies JobRegistry;

export type Jobs = typeof jobs;
