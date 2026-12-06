# Security Specification — Painel Operacional VIVO MT-MS / VCO

## 1. Data Invariants
1. **Strict Ownership & PII Isolation**: Datasets (especialmente `equipes`, que contém telefones, e-mails e IMEIs de técnicos) pertencem exclusivamente ao `ownerId` autenticado e verificado (`request.auth.token.email_verified == true`) no documento pai `/workspaces/{workspaceId}`. Nenhum usuário autenticado terceirizado pode executar `get`, `list`, `create`, `update` ou `delete` em workspaces de outro usuário (exceto o administrador verificado configurado).
2. **Master Gate**: Toda operação em `datasets/{datasetKey}`, `chunks/{chunkId}` e `syncLogs/{logId}` valida o documento pai `/workspaces/{workspaceId}` via `get()` para garantir que o workspace existe e que `ownerId == request.auth.uid` (ou `isAdmin()`), além de impedir escrita em workspaces com `status == 'archived'`.
3. **ID Poisoning Guard**: Todos os parâmetros de caminho (`workspaceId`, `datasetKey`, `chunkId`, `logId`) e campos de referência passam por `isValidId()` (`^[a-zA-Z0-9_\-]+$`, `size() <= 128`), e `datasetKey` é estritamente restrito ao enum `['equipes', 'incidentes', 'gmg', 'transformadores']`.
4. **Anti-Update-Gap & Strict Schema**: Toda escrita (`create` e `update`) executa `isValidWorkspace`, `isValidDatasetMeta`, `isValidDatasetChunk` ou `isValidSyncLog`, com `keys().hasAll(...)` e `keys().hasOnly(...)` na criação, e `affectedKeys().hasOnly(...)` por ação nomeada na atualização.
5. **Immutable Ownership & Temporal Integrity**: `ownerId`, `workspaceId`, `datasetKey` e `createdAt` são imutáveis após criação. `createdAt` e `updatedAt` exigem estritamente `request.time`.
6. **Bounded Arrays & Safe Chunks**: `headers` é limitado a `<= 60` strings; `rows` em `DatasetChunk` é limitado a `<= 120` maps nativos; todas as strings possuem validação explícita de `.size()`.
7. **Atomicity Guarantee**: A criação/atualização de `DatasetChunk` exige `existsAfter(...)` do documento pai `datasets/{datasetKey}` na mesma transação/lote.
8. **Immutable Audit Logs**: Documentos em `syncLogs/{logId}` podem ser criados e lidos apenas pelo proprietário e nunca alterados (`allow update: if false`).

---

## 2. The "Dirty Dozen" Payloads (Expected: `PERMISSION_DENIED`)

1. **Identity Spoofing on Workspace Create**:
   - Path: `/workspaces/ws_attacker`
   - Auth: `uid = "user_a", email_verified = true`
   - Payload: `{ "ownerId": "user_victim", "name": "Ops", "autoSync": true, "status": "active", "createdAt": "<serverTime>", "updatedAt": "<serverTime>" }`
2. **Unverified Email Write**:
   - Path: `/workspaces/ws_unverified`
   - Auth: `uid = "user_a", email_verified = false`
   - Payload: `{ "ownerId": "user_a", "name": "Ops", "autoSync": true, "status": "active", "createdAt": "<serverTime>", "updatedAt": "<serverTime>" }`
3. **Ghost / Shadow Field Injection on Workspace Create**:
   - Path: `/workspaces/ws_shadow`
   - Auth: `uid = "user_a", email_verified = true`
   - Payload: `{ "ownerId": "user_a", "name": "Ops", "autoSync": true, "status": "active", "isAdmin": true, "createdAt": "<serverTime>", "updatedAt": "<serverTime>" }`
4. **ID Poisoning Attack (Oversized/Invalid Path ID)**:
   - Path: `/workspaces/bad$id_with_special_chars_or_over_128_chars`
   - Auth: `uid = "user_a", email_verified = true`
   - Payload: valid workspace body
5. **Client-Forged Timestamp**:
   - Path: `/workspaces/ws_time`
   - Auth: `uid = "user_a", email_verified = true`
   - Payload: `{ "ownerId": "user_a", "name": "Ops", "autoSync": true, "status": "active", "createdAt": "2020-01-01T00:00:00Z", "updatedAt": "<serverTime>" }`
6. **PII Cross-Tenant Read on Equipes Dataset**:
   - Path: `/workspaces/ws_victim/datasets/equipes/chunks/chunk_0` (`get` or `list`)
   - Auth: `uid = "user_attacker", email_verified = true` (not owner of `ws_victim`)
7. **Unauthorized Dataset Key Injection**:
   - Path: `/workspaces/ws_user_a/datasets/arbitrary_table`
   - Auth: `uid = "user_a", email_verified = true`
   - Payload: `{ "ownerId": "user_a", "workspaceId": "ws_user_a", "datasetKey": "arbitrary_table", ... }`
8. **Update-Gap / Value Poisoning on Workspace**:
   - Path: `/workspaces/ws_user_a` (update)
   - Auth: `uid = "user_a", email_verified = true`
   - Payload: `{ "name": "<200 char string>", "updatedAt": "<serverTime>" }`
9. **Owner Hijack via Update**:
   - Path: `/workspaces/ws_user_a` (update)
   - Auth: `uid = "user_a", email_verified = true`
   - Payload: `{ "ownerId": "user_b", "updatedAt": "<serverTime>" }`
10. **Terminal State Violation (Updating Archived Workspace)**:
    - Path: `/workspaces/ws_archived` (`status == 'archived'`, update)
    - Auth: `uid = "user_a", email_verified = true`
    - Payload: `{ "name": "Reativado", "status": "active", "updatedAt": "<serverTime>" }`
11. **Unbounded Array / Denial of Wallet on Chunk**:
    - Path: `/workspaces/ws_user_a/datasets/incidentes/chunks/chunk_0`
    - Auth: `uid = "user_a", email_verified = true`
    - Payload: `{ "ownerId": "user_a", "workspaceId": "ws_user_a", "datasetKey": "incidentes", "chunkIndex": 0, "rows": [/* 150 items > max 120 */], "updatedAt": "<serverTime>" }`
12. **Audit Log Tampering (`syncLogs` Update)**:
    - Path: `/workspaces/ws_user_a/syncLogs/log_1` (update)
    - Auth: `uid = "user_a", email_verified = true`
    - Payload: `{ "summary": "Forjada" }`
