# Security Specification — Observatório Brasil

## 1. Data Invariants
1. **Public Read / Admin Write Separation**: Statistical aggregates (`/meta/manifest`, `/brasil_years/{yearId}`, `/uf_chunks/{chunkId}`) contain zero PII and are intentionally public for read/list so visitors can explore the interactive map without logging in. All mutations (`create`, `update`, `delete`) require a verified administrator (`request.auth.token.email_verified == true` and either membership in `/admins/{uid}` or the bootstrapped owner email).
2. **PII Isolation**: `/admins/{uid}` and `/upload_logs/{logId}` contain email addresses and operational history. Public reads are strictly denied; only verified admins (or the owning admin on `/admins/{uid}`) may read them.
3. **ID Poisoning Guard**: Every single-document operation (`get`, `create`, `update`, `delete`) validates the document ID against strict regex and length limits (`^[a-zA-Z0-9_\\-]+$`, max 128 chars).
4. **Strict Keys & Anti-Update-Gap**: All `create` and `update` operations validate payloads via standalone `isValid*()` helpers enforcing required keys, allowed keys (`hasOnly`), type safety, string lengths, array bounds, and server timestamps (`request.time`).
5. **Identity Integrity**: `updatedBy`, `grantedBy`, and `uploadedBy` must strictly equal `request.auth.uid` on write.

## 2. The "Dirty Dozen" Attack Payloads
1. Unauthenticated write to `/meta/manifest`.
2. Non-admin verified Google user writing to `/brasil_years/2022`.
3. Email-spoofing attack: email matches owner, `email_verified: false`.
4. Shadow field injection on `/meta/manifest` (e.g. `isPublicAdmin: true`).
5. Oversized ID poisoning on `/uf_chunks/{2000-char-id}`.
6. Invalid UF code on `/uf_chunks/XX_2022_0` (`uf: "ABC"`).
7. Forged `uploadedBy` UID on `/upload_logs/{logId}`.
8. Fake client timestamp (`updatedAt: "2020-01-01"`) instead of `request.time`.
9. Public `get` or `list` on `/admins/{uid}`.
10. Public `list` on `/upload_logs`.
11. Unbounded `years` array (`> 60` entries) on `/meta/manifest`.
12. Value poisoning on `/brasil_years/2022` update (`year: "not-a-number"`).
