const test = require("node:test");
const assert = require("node:assert/strict");
const {
  validateUser,
  hashPassword,
  migrateLegacyPasswords,
  quoteIdentifier,
} = require("./server");

test("validates and normalizes required member fields", () => {
  const result = validateUser({
    firstname: "  Alex ",
    lastname: " Morgan ",
    email: " ALEX@Example.com ",
    password: " eight chars ",
  }, { passwordRequired: true });

  assert.deepEqual(result, {
    value: {
      firstname: "Alex",
      lastname: "Morgan",
      email: "alex@example.com",
      password: " eight chars ",
    },
  });
});

test("rejects malformed or incomplete registration data", () => {
  assert.match(validateUser(null, { passwordRequired: true }).error, /JSON object/);
  assert.match(validateUser({
    firstname: "Alex",
    lastname: "Morgan",
    email: "not-an-email",
    password: "12345678",
  }, { passwordRequired: true }).error, /valid email/);
  assert.match(validateUser({
    firstname: "Alex",
    lastname: "Morgan",
    email: "alex@example.com",
    password: "short",
  }, { passwordRequired: true }).error, /at least 8/);
});

test("allows an unchanged password on update but validates a replacement", () => {
  const member = {
    firstname: "Alex",
    lastname: "Morgan",
    email: "alex@example.com",
    password: "",
  };
  assert.deepEqual(validateUser(member, { passwordRequired: false }), {
    value: { firstname: "Alex", lastname: "Morgan", email: "alex@example.com" },
  });

  assert.match(validateUser({ ...member, password: "short" }, {
    passwordRequired: false,
  }).error, /at least 8/);
});

test("stores passwords as unique salted scrypt hashes", async () => {
  const firstHash = await hashPassword("some secure password");
  const secondHash = await hashPassword("some secure password");

  assert.equal(firstHash.length, 161);
  assert.notEqual(firstHash, "some secure password");
  assert.notEqual(firstHash, secondHash);
});

test("safely quotes database names and rejects invalid identifier lengths", () => {
  assert.equal(quoteIdentifier("crud_tasks"), "`crud_tasks`");
  assert.equal(quoteIdentifier("member`data"), "`member``data`");
  assert.throws(() => quoteIdentifier(""), /between 1 and 64/);
  assert.throws(() => quoteIdentifier("x".repeat(65)), /between 1 and 64/);
});

test("migrates legacy plaintext passwords to hashes and removes the plaintext column", async () => {
  const columns = [
    { Field: "id", Type: "int(11)", Null: "NO" },
    { Field: "email", Type: "varchar(255)", Null: "NO" },
    { Field: "password", Type: "varchar(255)", Null: "NO" },
  ];
  const migratedUsers = [];
  let legacyPasswordColumnRemoved = false;
  const database = {
    async query(sql) {
      if (sql === "SHOW COLUMNS FROM users") return [columns, []];
      if (sql.startsWith("ALTER TABLE users ADD COLUMN password_hash")) {
        columns.push({ Field: "password_hash", Type: "varchar(161)", Null: "YES" });
        return [{}, []];
      }
      if (sql.startsWith("SELECT id, `password`, password_hash")) {
        return [[{ id: 7, password: "legacy-password", password_hash: null }], []];
      }
      if (sql.startsWith("ALTER TABLE users MODIFY COLUMN password_hash")) {
        columns.find((column) => column.Field === "password_hash").Null = "NO";
        return [{}, []];
      }
      if (sql === "ALTER TABLE users DROP COLUMN `password`") {
        legacyPasswordColumnRemoved = true;
        return [{}, []];
      }
      throw new Error(`Unexpected migration query: ${sql}`);
    },
    async execute(_sql, values) {
      migratedUsers.push({ hash: values[0], id: values[1] });
      return [{ affectedRows: 1 }, []];
    },
  };

  await migrateLegacyPasswords(database);

  assert.equal(migratedUsers.length, 1);
  assert.equal(migratedUsers[0].id, 7);
  assert.equal(migratedUsers[0].hash.length, 161);
  assert.notEqual(migratedUsers[0].hash, "legacy-password");
  assert.equal(legacyPasswordColumnRemoved, true);
});
