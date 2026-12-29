# Security policy

## Reporting a concern

Use **Security → Report a vulnerability** on the GitHub repository if available. If that option is unavailable, open a minimal issue asking the maintainer for a private contact channel. Share technical details only after agreeing on a private channel. Keep credentials, business data, exploit details and logs out of public issues.

Include the affected tag or commit, demo or team mode, relevant roles, observed impact and steps using synthetic data. If credentials may have leaked, revoke or rotate them immediately. Removing a file from Git does not invalidate credentials.

## Deployment boundaries

- The demo uses local browser storage and simulated roles. Use fictitious data only.
- The latest team pilot is the target for fixes. Run a single instance on a trusted host. For remote access use a trusted HTTPS reverse proxy, restrict direct access to the application port and set `ISTRA_SECURE=1`.
- Give each operator a separate account. Restrict administration and workflow publishing to trusted people. Test permissions with a low-privilege account before onboarding staff.
- Keep SQLite files, backups, attachments, SQL, HTTP and mail configuration outside the checkout and web root. Restrict filesystem access. Use the deployment secret manager for passwords.
- Allow only trusted outbound HTTPS destinations. Restrict network egress, environment credentials and approved form fields. Treat scheduled forms, dashboard filters and downloaded reports as sensitive. Check the receiver before taking action on an uncertain webhook delivery.
- Give each integration the smallest database privileges it needs. Use dedicated test tables before enabling writes. Check the external record before retrying any uncertain operation.
- Test backup restoration before upgrades. Review the [operator guide](docs/team.md) for session limits, access checks, write review and mail delivery.
