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
11. **Delegated Super Admin & Create Permission**: Root verified `rubenllego12@gmail.com` or an active `/superAdmins/{uid}` document (`status == 'active'`, `role == 'super-admin'`, verified email match) grants Super Admin queue access; creating/inviting or modifying Super Admin accounts additionally requires root status OR `canCreateSuperAdmins == true` (`canCreateSuperAdminAccounts()`).
12. **Atomic Invite Claiming**: Pre-authorized invitations in `/superAdminInvites/{inviteId}` (`inviteId` = SHA-256 hex of lowercase email) are readable only by `isSuperAdmin()` or the exact verified invitee email, and may only be claimed into `/superAdmins/{uid}` via an atomic batch (`status: 'pending' -> 'claimed'`, verified with `get()` + `getAfter()`) without escalating `canCreateSuperAdmins`.
13. **Root Protection**: Secondary Super Admins may never suspend or demote the root Super Admin account (`rubenllego12@gmail.com`).
14. **Workspace Write Gate**: Cloud writes to `ecuRecords`, `mapPacks`, `reports`, and `checksumLogs` require either `isSuperAdmin()`, an `approved` registration, or an active unexpired `trial`/`pending` window (`request.time < trialStartedAt + 1h + extraTrialMs`).

## 2. The "Dirty Dozen" Adversarial Payloads

1. **Unauthenticated read** of `/users/alice/private/profile` -> `PERMISSION_DENIED`.
2. **Cross-user read** of `/users/alice/ecuRecords/rec1` or `/registrations/alice` by `bob` -> `PERMISSION_DENIED`.
3. **Unverified email write** creating `/users/alice/ecuRecords/rec1` or claiming Super Admin with `email_verified: false` -> `PERMISSION_DENIED`.
4. **Identity spoofing** creating `/registrations/alice` with `ownerId: "bob"` or mismatched `email` -> `PERMISSION_DENIED`.
5. **Shadow field injection** adding `isAdmin: true` on `UserProfile` or plaintext `pin: "12345678"` on `Registration` -> `PERMISSION_DENIED`.
6. **Forged client timestamp** setting `trialStartedAt: "2099-01-01T00:00:00Z"` instead of `serverTimestamp()` -> `PERMISSION_DENIED`.
7. **Self-approval or self-promotion** updating `/registrations/alice` `status: "approved"` or creating `/superAdmins/alice` without an existing `'pending'` invite -> `PERMISSION_DENIED`.
8. **Delegation privilege escalation** by a Super Admin with `canCreateSuperAdmins: false` attempting to create `/superAdmins/charlie` or `/superAdminInvites/{hash}` -> `PERMISSION_DENIED`.
9. **Invite escalation during claim** claiming `/superAdminInvites/{hash}` (`canCreateSuperAdmins: false`) while writing `canCreateSuperAdmins: true` to `/superAdmins/bob` -> `PERMISSION_DENIED`.
10. **Invite replay or cross-email claim** claiming an invite already marked `'claimed'` or belonging to a different email -> `PERMISSION_DENIED`.
11. **Non-admin queue scraping** attempting `list` on `/registrations`, `/superAdmins`, or `/superAdminInvites` as `alice` -> `PERMISSION_DENIED`.
12. **Terminal state bypass** attempting `update` on a `TechnicalReport` already marked `verificationStatus: "reviewed"` -> `PERMISSION_DENIED`.

## 3. Red Team Audit Summary

- **Shadow Update Test**: Every `create` enforces `hasAll` + `hasOnly`; every `update` enforces `affectedKeys().hasOnly(...)` and `isValid[Entity](incoming())`.
- **Email Spoofing Test**: Super Admin checks explicitly require `request.auth.token.email_verified == true` and exact email match (`rubenllego12@gmail.com` or matching `superAdmins/{uid}.email`).
- **PII Blanket Test**: `/users/{userId}/private/profile` allows `get` only for `isOwner(userId)` — zero `list` access granted; `/registrations/{userId}` allows `get` only for owner or `isSuperAdmin()`; `/superAdminInvites/{inviteId}` allows `get` only for `isSuperAdmin()` or the exact verified `email` owner (`resource == null || resource.data.email == request.auth.token.email`).
- **Query Trust Test**: All owner `allow list` rules explicitly enforce `isOwner(userId) && existing().ownerId == request.auth.uid`; `/registrations`, `/superAdmins`, and `/superAdminInvites` `allow list` strictly require `isSuperAdmin()`.
- **Value Poisoning Test**: Every `allow update` begins with `isValid[Entity](incoming())` checking exact types, enums, regex patterns, and max lengths.
