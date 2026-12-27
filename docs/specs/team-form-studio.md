# Team form studio — phase 1, first increment

The designer arranges fields in flow order. Relative widths and explicit line
breaks survive publishing and snapshotting. Absolute coordinates would overlap
when conditional fields disappear, labels wrap or the form runs on a phone.
Keep legacy half-width metadata readable. No workspace migration is needed.

- Editing, preview, simulation, submission and approval must use the same
  layout rules. In detail views keep all tabs visible. Preserve the legacy
  two-column detail fallback for unconfigured forms.
- A pointer resize is one undo step. Provide keyboard equivalents. Support
  group selection, in-studio copy/paste and deferred cut. Moving fields retains
  their keys. Copies must use fresh keys and rebind references inside the copy.
- Named runs of fields form collapsible sections. Invalid fields on other
  pages must be reachable after validation even when a section was closed.
- Conditional requirements use the same safe predicates as visibility and
  are checked against canonical data on the server, including approval edits.
- Use disposable HTTP and browser fixtures. Check old layouts, malformed
  metadata, a saved and reopened draft, resize, clipboard, narrow forms,
  submitted data and immutable execution snapshots.

## Structured input tools

Date range inserts two half-width date fields as one undoable action. Preserve
independent keys for SQL and reporting. Link the end to an earlier visible
start. If either value is supplied require both, and reject a reverse range.
Use ISO calendar dates without time zone conversions. The designer can
unlink the dates or bind a different start. Rebind the link when duplicating
a pair or renaming the start.

Masked input is a text field with a bounded, digit-only template. Each #
accepts one decimal digit. Supported separators are spaces, parentheses,
dots, slashes and hyphens. Keep leading zeroes and separators in storage.
Display extra digits as invalid instead of silently changing the identifier.
Revalidate canonical values on submission and approval. No user code runs.
