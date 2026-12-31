# Phase 9 — corporate sign-in

Implement River plan item 25. Add optional single-tenant Microsoft Entra ID
sign-in to the Team server using OpenID Connect authorization code flow, PKCE,
state, nonce, a short-lived browser binding and signed ID tokens. Require a
server-managed one-to-one mapping from tenant and object ID to an active local
account and membership in an allowed group for that mapping. Keep permissions
and task authorization local. Block local password entry for mapped accounts.
Preserve local sign-in when disabled and for designated unmapped users.
Provide setup, recovery and mock-provider checks without real credentials.
