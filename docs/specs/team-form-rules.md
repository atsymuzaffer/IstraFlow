# Team pilot — form rules and work center

The first release uses existing form definitions, saved SQL lists, request snapshots and task permissions. All new settings are optional. No new script runtime or arbitrary SQL endpoint is involved.

| Item | Acceptance check |
| --- | --- |
| 01 Field and column access | A role with no read grant gets no value in responses, titles, drafts, lookup extras, derived amounts or workbook. A locked edit cannot change the stored value on correction or review. Node grants still apply. |
| 02 Form events | Designers choose an opening hint, field change, named button or submission guard. Reject cycles and validate blocking conditions on the server. |
| 03 Saved reads | A selection can drive a parameterized list and a named button can reload mapped results. Discard stale responses and revalidate against the source on submit. |
| 04 Row checks | Highlight a stock shortfall with text, require a reason and validate imports, submissions and review edits identically. |
| 05 Grid preferences | Configure row controls, Excel and column widths per table. Protect read-only values on the server. |
| 06 Personal history | Filter accessible requests by participation, personal decisions, initiator and date. Delegation never expands request access. |
| 07 Catalog | Organize authorized workflows by folder. Keep search, pins and drafts available. |

Test the maintenance template with synthetic data. Use a saved read-only source for integration checks. Actual factory connections remain outside this test.
