import test from 'node:test';
import assert from 'node:assert/strict';
import { ROLE_PERMISSION_MATRIX, type ResourceGroup, type UserRole } from '../src/domain/auth_rbac.ts';

test('RBAC permission matrix: enforces consistent read/write boundaries across all 4 roles', () => {
  const roles: UserRole[] = ['ADMIN', 'ACCOUNTANT', 'SALES', 'VIEWER'];
  const groups: ResourceGroup[] = ['journals', 'crm', 'expenses', 'reports', 'settings', 'backup', 'users'];

  for (const r of roles) {
    for (const g of groups) {
      const perm = ROLE_PERMISSION_MATRIX[r][g];
      assert.equal(typeof perm.read, 'boolean');
      assert.equal(typeof perm.write, 'boolean');
      if (perm.write) assert.equal(perm.read, true, `${r} has write without read on ${g}`);
    }
  }

  assert.equal(ROLE_PERMISSION_MATRIX.VIEWER.journals.write, false);
  assert.equal(ROLE_PERMISSION_MATRIX.VIEWER.backup.read, false);
  assert.equal(ROLE_PERMISSION_MATRIX.SALES.journals.read, false);
  assert.equal(ROLE_PERMISSION_MATRIX.ACCOUNTANT.users.read, false);
  assert.equal(ROLE_PERMISSION_MATRIX.ADMIN.backup.write, true);
});

