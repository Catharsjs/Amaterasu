import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

const db = new PGlite();
const ownerEmail = "dmytro.tarnavskyi.pro@gmail.com";
try {
  // Existing accounts and references must survive the migration unchanged.
  await db.exec(`
    CREATE TABLE users (id serial PRIMARY KEY, email text NOT NULL UNIQUE);
    CREATE TABLE account_references (user_id integer REFERENCES users(id));
    INSERT INTO users (email) VALUES ('existing@example.com'), ('${ownerEmail}');
    INSERT INTO account_references VALUES (1), (2);
  `);
  const migration = await readFile("drizzle-pg/0013_next_manta.sql", "utf8");
  await db.exec(migration);
  const existing = (await db.query("SELECT * FROM users ORDER BY id")).rows;
  assert.match(existing[0].public_id, /^[0-9]{8}$/);
  assert.notEqual(existing[0].public_id, "00000000");
  assert.equal(existing[1].public_id, "00000000");
  assert.deepEqual(
    (await db.query("SELECT user_id FROM account_references ORDER BY user_id")).rows,
    [{ user_id: 1 }, { user_id: 2 }],
  );

  await db.exec(`INSERT INTO users (email)
    SELECT 'random-' || n || '@example.com' FROM generate_series(1, 1000) n;`);
  const rows = (await db.query("SELECT public_id FROM users")).rows;
  assert.equal(new Set(rows.map((row) => row.public_id)).size, 1002);
  assert.ok(rows.every((row) => /^[0-9]{8}$/.test(row.public_id)));
  await db.exec("UPDATE users SET email = email");
  assert.deepEqual((await db.query("SELECT * FROM users ORDER BY id LIMIT 2")).rows, existing);
  await assert.rejects(
    db.exec("UPDATE users SET public_id = '12345678' WHERE id = 1"),
    /immutable/,
  );
  await assert.rejects(
    db.exec("UPDATE users SET email = 'other@example.com' WHERE id = 2"),
    /users_reserved_public_id/,
  );

  // Supplying a public ID cannot claim another account's ID or the reserved ID.
  const supplied = (
    await db.query(`INSERT INTO users (email, public_id)
    VALUES ('supplied@example.com', '00000000') RETURNING public_id`)
  ).rows[0].public_id;
  assert.notEqual(supplied, "00000000");
  const before = (await db.query("SELECT count(*)::integer AS count FROM user_public_ids")).rows[0]
    .count;
  await db.exec(`INSERT INTO users (email) VALUES ('supplied@example.com')
    ON CONFLICT (email) DO UPDATE SET email = excluded.email`);
  assert.equal(
    (await db.query("SELECT count(*)::integer AS count FROM user_public_ids")).rows[0].count,
    before,
  );
  await db.exec("DELETE FROM users WHERE email = 'supplied@example.com'");
  assert.equal(
    (await db.query("SELECT public_id FROM user_public_ids WHERE public_id = $1", [supplied])).rows
      .length,
    1,
  );
  const recreated = (
    await db.query(`INSERT INTO users (email)
    VALUES ('supplied@example.com') RETURNING public_id`)
  ).rows[0].public_id;
  assert.notEqual(recreated, supplied);

  // Force a collision with the deleted account's ID, then a free candidate.
  // Only the random source is replaced in this isolated database.
  const definition = (
    await db.query(
      "SELECT pg_get_functiondef('public.assign_user_public_id()'::regprocedure) AS sql",
    )
  ).rows[0].sql;
  const freeId = (
    await db.query(`SELECT lpad(n::text, 8, '0') AS id FROM generate_series(1, 2000) n
      WHERE NOT EXISTS (SELECT 1 FROM user_public_ids WHERE public_id = lpad(n::text, 8, '0'))
      LIMIT 1`)
  ).rows[0].id;
  const uuidForId = (id) =>
    `${(Number(id) - 1).toString(16).padStart(8, "0")}-0000-4000-8000-000000000000`;
  await db.exec(`CREATE SEQUENCE test_uuid_calls;
    CREATE FUNCTION public.test_user_id_uuid() RETURNS uuid LANGUAGE sql VOLATILE AS $$
      SELECT CASE WHEN nextval('public.test_uuid_calls') = 1
        THEN '${uuidForId(supplied)}' ELSE '${uuidForId(freeId)}' END::uuid;
    $$;`);
  const controlled = definition.replace("gen_random_uuid()", "public.test_user_id_uuid()");
  assert.notEqual(controlled, definition);
  await db.exec(controlled);
  assert.equal(
    (
      await db.query(
        "INSERT INTO users (email) VALUES ('collision@example.com') RETURNING public_id",
      )
    ).rows[0].public_id,
    freeId,
  );
  assert.equal((await db.query("SELECT last_value FROM test_uuid_calls")).rows[0].last_value, 2);
  await db.exec(definition);
  await db.exec("DROP FUNCTION public.test_user_id_uuid(); DROP SEQUENCE test_uuid_calls;");

  // Runtime permissions protect allocations, while the trigger can still allocate.
  await db.exec(`CREATE ROLE test_runtime;
    GRANT USAGE ON SCHEMA public TO test_runtime;
    GRANT SELECT, INSERT, UPDATE, DELETE ON users TO test_runtime;
    GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO test_runtime;
    SET ROLE test_runtime;`);
  await db.exec("INSERT INTO users (email) VALUES ('runtime@example.com')");
  await assert.rejects(db.exec("DELETE FROM user_public_ids"), /permission denied/);
  await assert.rejects(db.exec("TRUNCATE user_public_ids"), /permission denied/);
  await db.exec("RESET ROLE");

  // Reservation works even when the owner does not exist yet.
  await db.exec(
    "DELETE FROM account_references WHERE user_id = 2; DELETE FROM users WHERE id = 2;",
  );
  await db.exec(`INSERT INTO users (email) VALUES ('${ownerEmail}')`);
  assert.equal(
    (await db.query("SELECT public_id FROM users WHERE email = $1", [ownerEmail])).rows[0]
      .public_id,
    "00000000",
  );
  console.info(
    "Public user IDs: migration, uniqueness, collision retry, no reuse, immutability, reservation and runtime permissions passed.",
  );
} finally {
  await db.close();
}
