import test from "node:test";
import assert from "node:assert/strict";
import { hashPassword, verifyPassword } from "../lib/password.ts";

test("manual password hashes verify only the original password", async () => {
  const hash = await hashPassword("khidmat-test-password");

  assert.match(hash, /^scrypt\$131072\$8\$1\$/);
  assert.equal(await verifyPassword("khidmat-test-password", hash), true);
  assert.equal(await verifyPassword("different-password", hash), false);
  assert.equal(await verifyPassword("khidmat-test-password", "invalid"), false);
});
