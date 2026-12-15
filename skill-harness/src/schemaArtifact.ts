/**
 * Loader + TypeScript shape for the gateway-config schema artifact.
 *
 * The artifact lives at `dtwo/skills/dtwo-gateway-config/schema-reference.json`
 * inside this plugin repo and is a verbatim copy of what the product repo's
 * schema-artifact generator emits. The types below mirror that generator's
 * output shape (`JsonFieldOutput`, `Section`, `reservedKeys`) so harness code
 * can walk it without a Zod runtime schema — drift is caught at the seam by
 * the exact `generatorVersion` equality pin below, not by structural
 * validation.
 *
 * That pin is weaker than it looks: `generatorVersion` is hand-maintained
 * upstream and stayed at 1.0.0 across real content change before the 1.1.0
 * bump. Content movement is caught by two complementary mechanisms:
 * `EXPECTED_SCHEMA_ARTIFACT_SHA256` below is machine-asserted at test time,
 * so any change to the vendored bytes fails a test until the pin is bumped
 * in reviewed source; the digest's embedded artifact sha256 (see
 * `scripts/generate-schema-digest.mjs`) catches one-file drift — an artifact
 * edit without a digest regeneration fails `--check`, and a regeneration
 * surfaces the new sha in the `references/schema-digest.md` diff for reviewers
 * to see.
 */

import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * The harness pins to an exact version string, not a range. A
 * `generatorVersion` bump in the artifact must surface as a loud Tier-1
 * failure so we re-audit the harness's shape assumptions.
 */
export const SCHEMA_ARTIFACT_VERSION = '1.1.0';

/**
 * sha256 of the vendored artifact's bytes. Asserted at test time (beside the
 * validator-bundle byte pin in `__tests__/schemaDigest.test.ts`), not at
 * module load. Bump it together with the digest regeneration when the
 * artifact is re-vendored.
 *
 * What this does and does not catch, mirroring
 * `EXPECTED_VALIDATOR_BUNDLE_SHA256`: without it, hand-editing the artifact
 * and regenerating the digest kept every check green — the digest's embedded
 * sha updates automatically with the regeneration, so nothing machine-asserted
 * a fixed value. This pin makes an artifact swap a deliberate two-place change
 * in reviewed source. It cannot stop a PR that bumps both the artifact and
 * this constant — judging that change is still review's job.
 */
export const EXPECTED_SCHEMA_ARTIFACT_SHA256 = 'd7e5770c131413175a8efee14ef5b84fc59bccffab696ea55917fe86d206d119';

/**
 * `platform` is emitted by the currently vendored artifact (every
 * `gateway.intent.*` field carries it) and was missing from this union — a
 * type-level lie, not new drift. The artifact is loaded via an unchecked
 * `JSON.parse(raw) as SchemaArtifact` below, so this union is a claim about
 * the data, never an enforcement of it.
 */
export type TargetKind = 'envVar' | 'sotwPath' | 'advanced' | 'platform';

export type FieldRecord = {
  name: string;
  required: boolean;
  type: string;
  constraints: string[];
  enumValues: string[] | null;
  audience: 'user' | 'internal';
  rationale?: string;
  schemaDefault: unknown;
  deployDefault: unknown;
  /**
   * Added by generatorVersion 1.1.0: a default the gateway itself applies at
   * runtime when the deployed env leaves the field unset — distinct from
   * `deployDefault`, which deploy-time config writes. Carried today by the
   * four security-posture booleans (`jwt_issuer_verification`,
   * `jwt_audience_verification`, `require_jti`, `require_token_expiration`).
   */
  gatewayDefault?: unknown;
  target: string | null;
  targetKind?: TargetKind;
  description: string;
  literalValue?: unknown;
  secret?: boolean;
};

export type VariantSummary = {
  name: string;
  path: string;
  requiredFields: string[];
};

export type CrossFieldConstraint = {
  message: string;
};

export type Section = {
  path: string;
  title: string;
  description: string | null;
  fields: FieldRecord[];
  variants?: VariantSummary[];
  crossFieldConstraints?: CrossFieldConstraint[];
};

export type ReservedKey = {
  key: string;
  schemaPath?: string;
};

export type SchemaArtifact = {
  generatorVersion: string;
  source: string;
  note: string;
  sections: Section[];
  reservedKeys: ReservedKey[];
};

const HERE = dirname(fileURLToPath(import.meta.url));

/**
 * Default on-disk location: the committed artifact alongside the skill in
 * this plugin repo. Resolved relative to this source file so it works when
 * run via tsx from any cwd.
 *
 *   skill-harness/src/schemaArtifact.ts
 *   dtwo/skills/dtwo-gateway-config/schema-reference.json
 *
 * The `../../dtwo/skills/...` hop matches the layout: from `src/` up through
 * `skill-harness/` to the plugin repo root, then down into `dtwo/skills/`.
 */
export const DEFAULT_SCHEMA_ARTIFACT_PATH = resolve(
  HERE,
  '../../dtwo/skills/dtwo-gateway-config/schema-reference.json',
);

/**
 * Read and return the schema artifact.
 *
 * Throws if `generatorVersion` does not equal `SCHEMA_ARTIFACT_VERSION` exactly
 * — see the comment on the constant for why this is an equality check.
 */
export function loadSchemaArtifact(path: string = DEFAULT_SCHEMA_ARTIFACT_PATH): SchemaArtifact {
  const raw = readFileSync(path, 'utf8');
  const parsed = JSON.parse(raw) as SchemaArtifact;
  if (parsed.generatorVersion !== SCHEMA_ARTIFACT_VERSION) {
    throw new Error(
      `schema-reference.json generatorVersion ${JSON.stringify(parsed.generatorVersion)} ` +
        `!= expected ${JSON.stringify(SCHEMA_ARTIFACT_VERSION)}. A version bump must trigger a harness audit ` +
        '— update SCHEMA_ARTIFACT_VERSION after reviewing shape changes.',
    );
  }
  return parsed;
}
