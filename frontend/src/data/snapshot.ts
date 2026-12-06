/** Canonical snapshot contract. Optional fields keep older published snapshots readable.
 * Never convert missing evidence into a passing result. Regenerate schemas with npm run schema.
 */
import { z } from 'zod';
const strings = z.array(z.string());
const count = z.number().nonnegative().nullable().optional();
const source = z.object({
  url: z.string(),
  label: z.string(),
  provider: z.string().optional(),
  chain_label: z.string().optional(),
  chain: z.array(z.object({ url: z.string(), label: z.string() })).optional(),
});
const plan = z.object({
  file: z.string().optional(),
  steps: strings.optional(),
  verification: strings.optional(),
  example: z.object({ content: z.string(), language: z.string().optional() }).optional(),
  references: z.array(source).optional(),
});
export const checkSchema = z.object({
  id: z.string(),
  title: z.string(),
  status: z.enum(['pass', 'fail', 'unknown', 'not_applicable']),
  level: z.enum(['required', 'recommended', 'informational', 'not_applicable']).optional(),
  observed: z.string(),
  requirement: z.string().optional(),
  basis: z.string().optional(),
  notes: strings.optional(),
  confidence: z.string().optional(),
  sources: z.array(source).optional(),
  remediation: z.string().optional(),
  remediation_plan: plan.nullable().optional(),
});
export const repositorySchema = z.object({
  name: z.string(),
  full_name: z.string(),
  url: z.string(),
  display_name: z.string().optional(),
  group: z.string().optional(),
  description: z.string().nullable().optional(),
  default_branch: z.string().optional(),
  topics: strings.optional(),
  errors: strings.optional(),
  open_prs: count,
  open_issues: count,
  commit: z
    .object({ sha: z.string(), url: z.string(), date: z.string().nullable(), message: z.string() })
    .nullable()
    .optional(),
  release: z
    .object({ tag: z.string(), url: z.string(), published_at: z.string().nullable() })
    .nullable()
    .optional(),
  ci: z
    .object({
      state: z.string(),
      workflows: z
        .array(
          z.object({
            name: z.string(),
            state: z.string(),
            url: z.string().nullable().optional(),
            conclusion: z.string().nullable().optional(),
          }),
        )
        .optional(),
    })
    .nullable()
    .optional(),
  compatibility: z
    .object({
      supported: z.string().nullable().optional(),
      supported_source: z.string().nullable().optional(),
      tested: strings.optional(),
      tested_sources: strings.optional(),
      notes: strings.optional(),
    })
    .nullable()
    .optional(),
  main_contributors: z
    .object({
      status: z.string(),
      people: z.array(
        z.object({ login: z.string(), name: z.string(), role: z.string(), url: z.string() }),
      ),
      unassigned_roles: strings.optional(),
    })
    .optional(),
  issue_activity: z
    .object({
      new_count: count,
      untriaged_count: count,
      recent: z.array(
        z.object({
          number: z.number(),
          title: z.string(),
          url: z.string(),
          created_at: z.string(),
          comments: z.number(),
          labels: strings,
          needs_triage: z.boolean(),
          triage_reason: z.string().nullable().optional(),
          assignee_count: count,
        }),
      ),
    })
    .nullable()
    .optional(),
  compliance: z
    .object({
      state: z.enum(['compliant', 'non_compliant', 'unknown', 'excluded']),
      tier: z.number().nullable().optional(),
      profile: z.string().optional(),
      minimum_core_version: z.string().optional(),
      checks: z.array(checkSchema).optional(),
      commit_sha: z.string().nullable().optional(),
      discovery_complete: z.boolean().optional(),
      providers: z
        .array(
          z.object({
            name: z.string(),
            sources: z.array(source).optional(),
            notes: strings.optional(),
          }),
        )
        .optional(),
    })
    .nullable()
    .optional(),
});
export const snapshotSchema = z.object({
  preview_notice: z.string().optional(),
  schema_version: z.literal(1),
  title: z.string().optional(),
  generated_at: z.string(),
  refresh_minutes: z.number().positive().optional(),
  groups: strings.optional(),
  repositories: z.array(repositorySchema),
});
export type Snapshot = z.infer<typeof snapshotSchema>;
export type Repository = z.infer<typeof repositorySchema>;
export type Check = z.infer<typeof checkSchema>;
export type Compliance = NonNullable<Repository['compliance']>;
export type Issue = NonNullable<Repository['issue_activity']>['recent'][number] & {
  repo: Repository;
};
export function parseSnapshot(value: unknown): Snapshot {
  return snapshotSchema.parse(value);
}
