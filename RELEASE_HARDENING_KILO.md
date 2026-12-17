# RELEASE_HARDENING_KILO.md

## Dependency audit
- Initial: 2 high-severity findings in ws (GHSA-37g9-w4hg-h9qr) via engine.io-client (socket.io-client dependency path).
- Action: `npm audit fix` (no --force). Removed 1 package, changed 1 package.
- Result: 0 vulnerabilities.

## Compatibility
- Frontend build succeeded after update (Vite build, 2137 modules).
- Backend tests could not run because MySQL was unavailable (ECONNREFUSED 127.0.0.1:3307), not due to dependency change.

## Security review (no source changes)
- Auth: bcrypt + JWT issuer/audience; deactivation checked per request.
- Refresh-token rotation implemented and tested when DB available.
- Socket.IO: JWT handshake; unauthenticated sockets rejected.
- Remaining risks: JWT in localStorage, in-memory rate limiting, no CSP hardening, demo credentials.

## Unresolved risks
- DB unavailable during this run; rerun tests once MySQL is up.
- No CI pipeline; dependency updates should be validated in CI.
