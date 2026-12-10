<!-- © 2026 Dtwo, Inc. -->

# Transforms: composition, redaction and precedence

### Transform Composition

Multiple policies attached to the same pipeline direction may each define a `transform` rule. The aggregator collects every defined transform into an ordered `transforms` list and applies them **sequentially in pipeline attachment order** (the order returned by `dtwo-get-gateway-pipelines`).

Semantics authors should know when composing transforms:

- **Order matters.** Later transforms operate on the output of earlier ones, so `transformed_payload` in an earlier policy replaces the payload wholesale and subsequent transforms see the replacement.
- **Atomic chain.** If any transform in the chain fails, the entire chain fails (no partial-redaction data leaks). `transformation_fail_open` applies to the chain as a whole, not per-step.
- **Per-step size check.** Payload size is validated after each transform, so a policy that inflates the payload mid-chain is caught immediately.
- **Hard cap.** The chain is bounded to 50 transforms per direction; realistic compositions are far below this.
- Ingress and egress chains are independent — transforms attached to ingress do not interact with transforms attached to egress.

Policies still produce a singular `transform` object; the aggregator is what turns N policies' transforms into the ordered list.

### `redact_fields` vs `redact_patterns`

`redact_fields` operates on **structured JSON field names** (keys in objects), not on plain-text labels. For example, `"redact_fields": ["password"]` will redact the value of a JSON key named `password`, but will **not** match the plain text `password: hunter2` in a string. To catch plain-text `key: value` patterns, add a corresponding `redact_patterns` regex such as `"(?i)password\\s*[:=]\\s*\\S+"`.

When writing redaction policies, use both mechanisms together: `redact_fields` for structured data and `redact_patterns` for unstructured text.

### `redact_patterns` caveats

A few non-obvious behaviors to know about regex-based redaction:

- **Patterns are applied byte-level, not JSON-aware.** `redact_patterns` operates on the serialized response payload and the post-redaction bytes are re-emitted without re-encoding. A pattern that matches across a JSON string boundary (e.g., a regex that eats one or more `"` quote characters) can leave the response slightly malformed — e.g., `"text": "[REDACTED]` with no closing quote. Most lenient JSON parsers tolerate this, but strict validators may reject it. Anchor patterns inside the expected content shape (e.g., `\b...\b` word boundaries) and avoid greedy `.*`-style matches.
- **Patterns can over-match into structural identifiers.** A credit-card-style pattern `\d{4}[- ]?\d{4}[- ]?\d{4}[- ]?\d{4}` will also match the four hyphenated digit groups in the middle of a UUID; an email-style pattern `[\w.-]+@[\w.-]+\.[\w.-]+` will match embedded `user:password@host` substrings inside connection strings. These are the cost of general-purpose regex over arbitrary tool output — not policy bugs, just real-world false positives. Test against representative sample data before publishing.

### Transform Precedence

1. **`transformed_payload`** — If set, bypasses all other transforms.
2. **`redact_patterns`** — Applied first. Regex patterns matched against text content.
3. **`redact_fields`** — Applied second. Entire fields redacted by name.

Both `redact_patterns` and `redact_fields` can be combined when `transformed_payload` is not set.
