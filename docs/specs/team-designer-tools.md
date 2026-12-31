# Designer usability and responsive form controls

## Connecting steps

- Keep the 8px visible handles. Extend the pointer area so a near miss can start a connection without moving a node. Keep the two condition outputs distinct. A port click must never open the node inspector or block the second click on a phone.
- Accept a drop on the destination card body when dragging from an output. Reuse the handle connection rules. Ignore empty space, the source itself, the start node and explicit wrong-handle drops. Show the selected condition's rule in the editor.
- Offer named source, output and target choices without a drag. Omit end sources, start targets, self-links and duplicate targets. Confirm a change to an occupied output. Preserve its ID, source and branch key in a single draft edit so route references remain valid.
- Keep existing published versions read-only. Test a near miss, a replacement, condition branches, persisted edits and keyboard access with disposable data.

## Form studio

- Keep search visible while browsing the toolbox. Group related controls with icons, keep keyboard and drag support, and show matches even inside collapsed groups.
- Insert a row from a 12-column template or apply it to adjacent fields in the same section and tab. One action uses one undo step. Never reorder data dependencies.
- Support tablet and phone widths in addition to the base width. Unconfigured phones stack. Use the form container size in every renderer.
- Provide additional editors for existing values. Keep layout, control-specific validation and choices through draft edits, publishing, submission and review. Reject incompatible control settings and out-of-range values on the server.
- Use the existing React controls and tokens. No external runtime, scripts, untrusted HTML or license keys.
