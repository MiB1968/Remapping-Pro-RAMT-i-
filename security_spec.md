# RAMTi Security Specification (Firestore Rules TDD)

## 1. Data Invariants

1. **Strict Owner Isolation**: Every document lives under `/users/{userId}/...` and may only be read or written by the authenticated, email-verified user whose `request.auth.uid == userId`.
2. **PII Isolation**: User email addresses are stored exclusively inside `/users/{userId}/private/profile` and are never readable by other users.
3. **Immutable Ownership & Timestamps**: `ownerId` and `createdAt` cannot change after creation. `createdAt` on create and `updatedAt` on update must equal `request.time`.
4. **No Shadow Fields**: Every create checks both `hasAll(...)` and `hasOnly(...)`. Every update uses `affectedKeys().hasOnly(...)` wrapped inside `isValid[Entity](incoming())`.
5. **Bounded Sizes & Arrays**: All strings have explicit `.size()` caps matching `firebase-blueprint.json`, and arrays (`folderNames`, `fileHashes`) enforce strict `.size() <= MAX` plus element-type checks.
6. **Immutable Checksum Logs**: Verification entries in `checksumLogs` are append-only (no client updates allowed once written).
7. **Reviewed Report Terminal Lock**: Once a `TechnicalReport` transitions to `verificationStatus: 'reviewed'`, subsequent client updates are denied.
8. **Query Enforcement**: Every `allow list` verifies `resource.data.ownerId == request.auth.uid` (and owner path match) or `isSuperAdmin()` rather than delegating filtering to the client.
9. **Server-Timestamped 1-Hour Free Trial**: On `/registrations/{userId}`, `trialStartedAt` must equal `request.time` at create and is strictly immutable thereafter; `extraTrialMs` starts at `0` and may only be changed by the Super Admin.
10. **No Plaintext Registration PINs**: Only `pinHash` (64-char lowercase hex UID-salted SHA-256) and `pinLast4` (`^[0-9]{4}$`) are allowed on `/registrations/{userId}`; shadow fields like `pin` or `plainPin` are denied by `hasOnly(...)`.
11. **Exclusive Super Admin Approval**: Only verified `rubenllego12@gmail.com` (`request.auth.token.email_verified == true && request.auth.token.email == 'rubenllego12@gmail.com'`) may `list` `/registrations`, set `status` to `approved`/`rejected`/`revoked`, or grant `extraTrialMs`.
12. **Workspace Write Gate**: Cloud writes to `ecuRecords`, `mapPacks`, `reports`, and `checksumLogs` require either `isSuperAdmin()`, an `approved` registration, or an active unexpired `trial`/`pending` window (`request.time < trialStartedAt + 1h + extraTrialMs`).

## 2. The "Dirty Dozen" Adversarial Payloads

1. **Unauthenticated read** of `/users/alice/private/profile` -> `PERMISSION_DENIED`.
2. **Cross-user read** of `/users/alice/ecuRecords/rec1` or `/registrations/alice` by `bob` -> `PERMISSION_DENIED`.
3. **Unverified email write** creating `/users/alice/ecuRecords/rec1` or claiming Super Admin with `email_verified: false` -> `PERMISSION_DENIED`.
4. **Identity spoofing** creating `/registrations/alice` with `ownerId: "bob"` or mismatched `email` -> `PERMISSION_DENIED`.
5. **Shadow field injection** adding `isAdmin: true` on `UserProfile` or plaintext `pin: "12345678"` on `Registration` -> `PERMISSION_DENIED`.
6. **Forged client timestamp** setting `trialStartedAt: "2099-01-01T00:00:00Z"` instead of `serverTimestamp()` -> `PERMISSION_DENIED`.
7. **Self-approval privilege escalation** updating `/registrations/alice` `status: "approved"` as `alice` -> `PERMISSION_DENIED`.
8. **Trial extension bypass** updating `/registrations/alice` `extraTrialMs: 86400000` as `alice` -> `PERMISSION_DENIED`.
9. **Array overflow** submitting 65 entries in `MapPackSummary.folderNames` (max 60) -> `PERMISSION_DENIED`.
10. **Invalid PIN hash format** submitting `pinHash: "12345678"` or `pinLast4: "abcd"` on `Registration` -> `PERMISSION_DENIED`.
11. **Non-admin queue scraping** attempting `list` on `/registrations` as `alice` -> `PERMISSION_DENIED`.
12. **Terminal state bypass** attempting `update` on a `TechnicalReport` already marked `verificationStatus: "reviewed"` -> `PERMISSION_DENIED`.

## 3. Red Team Audit Summary

- **Shadow Update Test**: Every `create` enforces `hasAll` + `hasOnly`; every `update` enforces `affectedKeys().hasOnly(...)` and `isValid[Entity](incoming())`.
- **Email Spoofing Test**: Super Admin check explicitly requires `request.auth.token.email_verified == true && request.auth.token.email == 'rubenllego12@gmail.com'`.
- **PII Blanket Test**: `/users/{userId}/private/profile` allows `get` only for `isOwner(userId)` — zero `list` access granted; `/registrations/{userId}` allows `get` only for owner or Super Admin and `list` only for Super Admin.
- **Query Trust Test**: All owner `allow list` rules explicitly enforce `isOwner(userId) && existing().ownerId == request.auth.uid`; `/registrations` `allow list` strictly requires `isSuperAdmin()`.
- **Value Poisoning Test**: Every `allow update` begins with `isValid[Entity](incoming())` checking exact types, enums, regex patterns, and max lengths.

