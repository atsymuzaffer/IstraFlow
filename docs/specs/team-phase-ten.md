# Phase 10 — ERP purchase order pilot

River item 26 extends the Team HTTP step with an explicit purchaseOrder operation.
Require an operator-approved HTTPS POST with a server bearer token. Bind product,
quantity and unitPrice from the latest approved form. Only allow the step directly
between approval and end. Reserve one durable delivery per request before I/O.
Accept a confirmed order reference or stop for manual reconciliation. Never repeat
an ambiguous send. Expose the result in request history without secrets or raw
response content. Test concurrency, invalid layouts, timeouts and editor selection
using local fixtures only.
