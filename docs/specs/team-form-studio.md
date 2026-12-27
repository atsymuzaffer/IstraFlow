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
