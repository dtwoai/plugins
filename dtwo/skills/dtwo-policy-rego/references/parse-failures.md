<!-- © 2026 Dtwo, Inc. -->

# Handling parse and access failures

Rego rules fail **silently** — if any expression in a rule body fails (e.g., `json.unmarshal` on non-JSON text, or accessing a missing key), the entire rule body does not match. No error is raised. This means the policy's behavior on bad data depends on how the rules are structured.

### Fail-open vs fail-closed

- **Fail-open (default for positive checks):** If a rule checks for a specific condition (e.g., `has_confidential_label`) and the parse fails, the condition is `false`, and `not has_confidential_label` is `true` — the response is **allowed**. This is appropriate when the absence of evidence means there's nothing to block.

- **Fail-closed (deny on parse failure):** If you want to **block** when data can't be parsed or verified, structure the `allow` rule so that a successful parse is required for it to fire. If the parse fails, `allow` never becomes `true`, and the default deny takes effect.

### Example: Fail-closed pattern

```rego
# Only allow if we can parse the response AND it passes the check
allow if {
    some text in input.payload.text
    parsed := json.unmarshal(text)
    not contains_sensitive_data(parsed)
}
```

If `json.unmarshal` fails here, `allow` never fires, and the default `deny` holds — the response is blocked.

### Example: Fail-open pattern

```rego
# Block only if we can confirm sensitive data is present
allow if {
    not confirmed_sensitive
}

confirmed_sensitive if {
    some text in input.payload.text
    parsed := json.unmarshal(text)
    contains_sensitive_data(parsed)
}
```

If `json.unmarshal` fails, `confirmed_sensitive` is `false`, so `allow` fires — the response is allowed through.

### Guidelines

- Use **fail-closed** when the policy protects high-sensitivity data and you'd rather block an unparseable response than risk leaking it
- Use **fail-open** when the check targets a specific data pattern (e.g., a label) and non-matching formats are safe to pass through
- Use `object.get(obj, key, default)` instead of direct key access (`obj.key`) to avoid silent failures on missing keys
- When iterating over `input.payload.text` with `some text in ...`, be aware that if *any* entry matches a blocking condition, the rule fires — but if *none* can be parsed, the rule won't fire at all
