# Phase 6 — Team forms and documents

1. Add barcode and QR capture to the field palette. Decode still images and live camera frames locally. Start the camera only on request and release it on stop, success or unmount. Retain keyboard entry for scanners and manual input.
2. Upload PDF, PNG and JPEG files from a form. Validate size, content, owner and access on the server. Keep binary data outside the workflow state. Show a paged, read-only PDF preview and an explicit download to authorized viewers.
3. Capture handwritten strokes on touch or pointer input with undo and clear. Store bounded coordinates, validate them on the server and render in read-only and print views. This is a visual acknowledgment without cryptographic identity guarantees.
4. Support one configurable child grid per detail column. Keep old line-item details compatible. Enforce the parent column's access, row limits and child schema on the server.
5. Design print layouts for drafts using drag and drop or accessible buttons. Support ordering, headings, text, full and half widths, fields, tables, preview and browser print to PDF. Preserve published layouts. Only render values from the viewer's authorized request snapshot.
6. Add parameterized reports and two-axis pivot tables to the existing dashboard. Bind parameters to exposed columns of registered read sources before their limit. Preserve profile filters. Include totals, persist settings and enforce the same parameters and access checks on Excel and PDF downloads.
7. Cover invalid input and access boundaries in automated tests. Exercise the real team UI using isolated accounts and synthetic files. Check existing reports, forms, designer and standalone demo.
