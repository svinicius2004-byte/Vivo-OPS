/**
 * Adversarial Security Rules Verification Suite (Dirty Dozen)
 * Run against Firebase Emulator Suite with @firebase/rules-unit-testing when emulators are active.
 */
import fs from 'node:fs';

export interface DirtyDozenCase {
  id: number;
  name: string;
  operation: 'create' | 'update' | 'get' | 'list' | 'delete';
  path: string;
  auth: { uid: string; email: string; email_verified: boolean } | null;
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_CASES: DirtyDozenCase[] = [
  {
    id: 1,
    name: 'Identity Spoofing on Workspace Create',
    operation: 'create',
    path: 'workspaces/ws_attacker',
    auth: { uid: 'user_a', email: 'a@example.com', email_verified: true },
    payload: {
      ownerId: 'user_victim',
      name: 'Ops',
      autoSync: true,
      status: 'active',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Unverified Email Write',
    operation: 'create',
    path: 'workspaces/ws_unverified',
    auth: { uid: 'user_a', email: 'a@example.com', email_verified: false },
    payload: {
      ownerId: 'user_a',
      name: 'Ops',
      autoSync: true,
      status: 'active',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'Shadow / Ghost Field Injection on Workspace Create',
    operation: 'create',
    path: 'workspaces/ws_shadow',
    auth: { uid: 'user_a', email: 'a@example.com', email_verified: true },
    payload: {
      ownerId: 'user_a',
      name: 'Ops',
      autoSync: true,
      status: 'active',
      isAdmin: true,
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'ID Poisoning Attack (Invalid Path Characters)',
    operation: 'create',
    path: 'workspaces/bad$id_with_invalid_chars',
    auth: { uid: 'user_a', email: 'a@example.com', email_verified: true },
    payload: {
      ownerId: 'user_a',
      name: 'Ops',
      autoSync: true,
      status: 'active',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'Client-Forged Timestamp',
    operation: 'create',
    path: 'workspaces/ws_time',
    auth: { uid: 'user_a', email: 'a@example.com', email_verified: true },
    payload: {
      ownerId: 'user_a',
      name: 'Ops',
      autoSync: true,
      status: 'active',
      createdAt: new Date('2020-01-01T00:00:00Z'),
      updatedAt: new Date('2020-01-01T00:00:00Z'),
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'PII Cross-Tenant Read on Equipes Chunk',
    operation: 'get',
    path: 'workspaces/ws_victim/datasets/equipes/chunks/chunk_0',
    auth: { uid: 'user_attacker', email: 'atk@example.com', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'Unauthorized Dataset Key Injection',
    operation: 'create',
    path: 'workspaces/ws_user_a/datasets/arbitrary_table',
    auth: { uid: 'user_a', email: 'a@example.com', email_verified: true },
    payload: {
      ownerId: 'user_a',
      workspaceId: 'ws_user_a',
      datasetKey: 'arbitrary_table',
      sourceName: 'test.csv',
      sourceType: 'upload',
      sourceHash: 'abc123',
      externalUrl: '',
      rowCount: 1,
      chunkCount: 1,
      headers: ['col1'],
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'Value Poisoning (Oversized Name on Update)',
    operation: 'update',
    path: 'workspaces/ws_user_a',
    auth: { uid: 'user_a', email: 'a@example.com', email_verified: true },
    payload: {
      name: 'X'.repeat(200),
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    name: 'Owner Hijack via Update',
    operation: 'update',
    path: 'workspaces/ws_user_a',
    auth: { uid: 'user_a', email: 'a@example.com', email_verified: true },
    payload: {
      ownerId: 'user_b',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'Terminal State Violation (Updating Archived Workspace)',
    operation: 'update',
    path: 'workspaces/ws_archived',
    auth: { uid: 'user_a', email: 'a@example.com', email_verified: true },
    payload: {
      name: 'Reativado',
      status: 'active',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'Unbounded Array on Chunk (> 120 rows)',
    operation: 'create',
    path: 'workspaces/ws_user_a/datasets/incidentes/chunks/chunk_0',
    auth: { uid: 'user_a', email: 'a@example.com', email_verified: true },
    payload: {
      ownerId: 'user_a',
      workspaceId: 'ws_user_a',
      datasetKey: 'incidentes',
      chunkIndex: 0,
      rows: Array.from({ length: 150 }, (_, i) => ({ id: i })),
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'Audit Log Tampering (syncLogs Update)',
    operation: 'update',
    path: 'workspaces/ws_user_a/syncLogs/log_1',
    auth: { uid: 'user_a', email: 'a@example.com', email_verified: true },
    payload: {
      summary: 'Forjada',
    },
    expected: 'PERMISSION_DENIED',
  },
];

export function verifyRulesStructuralAssertions(rulesPath = 'firestore.rules'): void {
  const content = fs.readFileSync(rulesPath, 'utf8');
  const requiredSnippets = [
    "rules_version = '2';",
    'allow read, write: if false;',
    'request.auth.token.email_verified == true',
    'function isValidId(id)',
    'function isValidWorkspace(data)',
    'function isValidDatasetMeta(',
    'function isValidDatasetChunk(',
    'function isValidSyncLog(',
    'affectedKeys().hasOnly',
    'existsAfter(',
  ];

  for (const snippet of requiredSnippets) {
    if (!content.includes(snippet)) {
      throw new Error(`Security assertion failed: missing "${snippet}" in ${rulesPath}`);
    }
  }
}
