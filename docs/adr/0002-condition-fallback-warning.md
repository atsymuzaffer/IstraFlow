# Missing Condition fallback is a validation warning

Condition branches are boolean routing outcomes: exactly one non-`otherwise` branch is the match path, and at most one `otherwise` branch is the fallback. A missing fallback is not treated as a blocking workflow-validation error; it is a warning because the MVP domain explicitly requires an unmatched Condition without a default to fail the Execution with a `failed` history event rather than hang.

## Considered Options

- **Require an `otherwise` fallback as a blocking error**: rejected — it would make the specified "no match and no default → failed" execution behavior unreachable for newly submitted requests.
- **Allow multiple non-`otherwise` branches**: rejected — a boolean Condition cannot choose meaningfully between several match branches; the first-match rule would be order-dependent and surprising.

## Consequences

Structurally invalid branch topology (unlabeled branches, zero or multiple match branches, multiple fallbacks) blocks submission. A missing fallback alone remains executable, is surfaced as a warning in the designer and request form, and can produce the documented terminal `failed` Execution state.
