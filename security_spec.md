# Balaji HR Attendance — Firestore Security Specification

## 1. Data Invariants
1. **Allowlisted Verified Google Access Only**: Only the bootstrapped Admin (`dhr44514@gmail.com`) and active users explicitly listed in `/authorized_users/{emailId}` with `request.auth.token.email_verified == true` may read or write `employees`, `report_history`, and `workspace_settings`. Public and unauthorized Gmail access is completely denied.
2. **PII Isolation on Allowlist**: Email addresses are stored exclusively in `/authorized_users/{emailId}`. Only the Admin can `list`, `create`, `update`, or `delete` allowlist entries. Non-admin users may only `get` their own `emailDocId()` record to verify authorization.
3. **Shared Workspace Scoping**: All shared HR documents (`employees`, `report_history`, `workspace_settings/balaji_main`) must carry `workspaceId == 'balaji_main'` and `updatedByUid == request.auth.uid` on every write.
4. **Immutable Identifiers & Timestamps**: On `update`, `workspaceId`, `id`, and `createdAt` cannot be mutated; `syncedAt == request.time` is enforced on every write.
5. **Path Hardening & Schema Strictness**: Every single-document operation validates `isValidId()`, exact `hasAll`/`hasOnly` keys, string size caps, integer bounds, and bounded exception arrays (`<= 500`).

## 2. "Dirty Dozen" Adversarial Payloads (Must Return PERMISSION_DENIED)
1. **Unauthenticated access**: Read `/employees/emp_69676` with `request.auth == null`.
2. **Unverified email access**: Read/write any collection with `email_verified == false`.
3. **Unauthorized Gmail account**: Signed-in verified user whose email is NOT in `/authorized_users` (and not Admin) attempting to read `/employees` or `/workspace_settings/balaji_main`.
4. **Revoked team member**: Signed-in user whose `/authorized_users/{emailId}` has `active: false` attempting to read or write.
5. **Non-admin allowlist escalation**: Non-admin HR user attempting to `create` or `update` `/authorized_users/{emailId}` or `list` `/authorized_users`.
6. **Self-delete Admin lock-out**: Admin attempting to delete their own `/authorized_users/{adminEmailDocId}` doc.
7. **UID impersonation**: Writing `updatedByUid != request.auth.uid` on `employees`, `report_history`, or `workspace_settings`.
8. **Shadow field injection**: Writing an extra undocumented field (e.g., `isAdmin: true`) to any collection.
9. **Wrong workspaceId**: Querying `/employees` without `where('workspaceId', '==', 'balaji_main')` or writing `workspaceId: 'other'`.
10. **Client-forged server timestamp**: Writing `syncedAt` not equal to `request.time`.
11. **Oversized ID poisoning**: Writing document ID > 128 chars or containing invalid characters.
12. **Unbounded array payload**: Writing `exceptionsSnapshot` arrays exceeding 500 elements.
