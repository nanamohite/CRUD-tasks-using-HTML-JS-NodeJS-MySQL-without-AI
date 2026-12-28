# Database Guide

This document covers the MySQL schema, startup initialization, legacy migration, and every database operation used by the CRUD API. The browser never connects directly to MySQL; `server.js` uses `mysql2/promise` from the backend.

## Database connection

The default connection is to database `crud_task` on `localhost:3306`:

| Environment variable | Default | Used for |
| --- | --- | --- |
| `DB_HOST` | `localhost` | MySQL host |
| `DB_PORT` | `3306` | MySQL port |
| `DB_USER` | `root` | MySQL account |
| `DB_PASSWORD` | empty | MySQL account password |
| `DB_NAME` | `crud_task` | Database used by the application |

Set these in the environment where Node is started. The application does not load `.env` files itself. Keep database credentials out of source control and use a least-privilege account outside local development.

## Schema

`schema.sql` creates the database and table for manual setup. The server creates them at startup when they are missing.

```sql
CREATE DATABASE IF NOT EXISTS crud_task
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE crud_task;

CREATE TABLE IF NOT EXISTS users (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  firstname VARCHAR(80) NOT NULL,
  lastname VARCHAR(80) NOT NULL,
  email VARCHAR(254) NOT NULL,
  password_hash VARCHAR(161) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY users_email_unique (email)
);
```

### Column reference

| Column | Type | Purpose |
| --- | --- | --- |
| `id` | `INT UNSIGNED AUTO_INCREMENT` | Primary key assigned by MySQL |
| `firstname` | `VARCHAR(80)` | Required, trimmed first name |
| `lastname` | `VARCHAR(80)` | Required, trimmed last name |
| `email` | `VARCHAR(254)` | Required, normalized to lowercase, unique |
| `password_hash` | `VARCHAR(161)` | Salted scrypt hash; never returned from the API |
| `created_at` | `TIMESTAMP` | Set automatically at insertion |
| `updated_at` | `TIMESTAMP` | Set at insertion and refreshed on update |

The primary key supports direct lookup and deletion by ID. The unique index on `email` prevents two rows from registering the same normalized email address. `utf8mb4` supports the full range of Unicode text.

## Startup database initialization

At startup, `server.js`:

1. Connects through a `mysql2/promise` connection pool.
2. Checks that the configured database is reachable.
3. If MySQL reports `ER_BAD_DB_ERROR`, opens a connection without selecting a database and creates the configured database. The database name is validated and quoted as an identifier.
4. Creates the `users` table if it does not exist.
5. Migrates the legacy password column, when present.
6. Only then starts Express listening on the configured HTTP port.

The MySQL account needs privileges to create the database/table and alter the table for migration. If a database administrator provisions the schema, make sure the application account still has the table privileges required by the CRUD statements.

## Legacy password migration

Older versions of the project used a plain `password` column. The startup migration:

1. Inspects the `users` columns with `SHOW COLUMNS FROM users`.
2. Adds a nullable `password_hash` column if it is missing and a legacy `password` column exists.
3. Selects rows whose hash is empty or `NULL`.
4. Uses Node.js `crypto.scrypt` with a fresh random salt for each password and updates that row’s `password_hash`.
5. Changes `password_hash` to `NOT NULL` and drops the old plaintext `password` column.

The migration can resume after an interruption: rows already hashed are skipped on the next startup. The old plaintext value is not recoverable from the resulting one-way hash. Back up the database before upgrading if you need to preserve the original schema or values for historical reasons.

## CRUD queries

Every query in `server.js` uses placeholders for user-supplied values. `mysql2` binds the values separately from the SQL text; do not build query text by concatenating a submitted name, email, ID, or password.

### Create

The API first validates the fields and hashes the submitted password. Only the hash is inserted:

```sql
INSERT INTO users (firstname, lastname, email, password_hash)
VALUES (?, ?, ?, ?);
```

The `?` markers are bound to `[firstname, lastname, email, passwordHash]`. MySQL supplies `id`, `created_at`, and `updated_at` through defaults.

### Retrieve all members

```sql
SELECT id, firstname, lastname, email
FROM users
ORDER BY id DESC;
```

The select list intentionally excludes `password_hash`. Results are mapped to public response objects before serialization.

### Retrieve one member

```sql
SELECT id, firstname, lastname, email
FROM users
WHERE id = ?;
```

The server validates `:id` as a positive safe integer before binding it. No matching row produces HTTP `404`.

### Update

Without a new password:

```sql
UPDATE users
SET firstname = ?, lastname = ?, email = ?
WHERE id = ?;
```

When a non-empty replacement password is submitted, the server hashes it and adds `password_hash = ?` to the update. A blank password from the edit form means “keep the current password hash.”

The email unique index can reject an update that conflicts with another member. MySQL error `ER_DUP_ENTRY` is returned by the API as HTTP `409`.

### Delete

```sql
DELETE FROM users
WHERE id = ?;
```

The bound ID is validated first. If MySQL reports no affected row, the API returns HTTP `404`.

## Data validation and error mapping

The backend validates before executing a write:

- Names are strings, trimmed, non-empty, and at most 80 characters.
- Email is a string with a basic address-format check, at most 254 characters, then normalized to lowercase.
- A new password is a string, at least 8 characters, not all whitespace, and no more than 128 characters.
- Update accepts an empty password to retain the existing hash.

Parameterized statements prevent SQL injection through values. Invalid request data returns `400`, a duplicate email returns `409`, a missing member returns `404`, and unexpected database failures are logged on the Node process and return a generic JSON `500` response.

## Manual database setup and backup

To run `schema.sql` manually from Windows Command Prompt:

```cmd
mysql -u root -p < schema.sql
```

For a custom `DB_NAME`, update both the `CREATE DATABASE` and `USE` statements in `schema.sql` to match.

Before a migration or schema change, make a backup with the MySQL tooling available in your environment. For example, from a shell with `mysqldump` installed:

```sh
mysqldump -u root -p crud_task > crud_task_backup.sql
```
