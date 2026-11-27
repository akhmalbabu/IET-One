const { test } = require('node:test');
const assert = require('node:assert/strict');
const { bootstrapProductionDb } = require('../bootstrap');

test('requires an administrator password before bootstrapping a clean database', () => {
  const previousAdminPassword = process.env.ADMIN_PASSWORD;
  const previousInitialPassword = process.env.ADMIN_INITIAL_PASSWORD;
  delete process.env.ADMIN_PASSWORD;
  delete process.env.ADMIN_INITIAL_PASSWORD;

  try {
    assert.throws(
      () => bootstrapProductionDb({}),
      /Set ADMIN_PASSWORD or ADMIN_INITIAL_PASSWORD before bootstrapping/
    );
  } finally {
    if (previousAdminPassword === undefined) delete process.env.ADMIN_PASSWORD;
    else process.env.ADMIN_PASSWORD = previousAdminPassword;
    if (previousInitialPassword === undefined) delete process.env.ADMIN_INITIAL_PASSWORD;
    else process.env.ADMIN_INITIAL_PASSWORD = previousInitialPassword;
  }
});
