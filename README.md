# Member Directory CRUD

A single-page CRUD application built with HTML, CSS, browser JavaScript, Node.js, Express, CORS, MySQL2, and MySQL. Register, list, edit, and delete members without navigating away from the page. Passwords are stored as salted, one-way scrypt hashes.

Related guides:

- [Database schema, queries, migrations, and data handling](./DATABASE.md)
- [Full-stack CRUD interview questions and answers](./INTERVIEW_QUESTIONS.md)

## 1. Architecture at a glance

```text
Browser: index.html + script.js
       | HTTP requests and JSON responses (/api/users)
       v
Node.js + Express: server.js (port 3000)
       | mysql2/promise connection pool
       v
MySQL server (port 3306) -> crud_task.users
```

By default, Express serves both the frontend and API on `http://localhost:3000`. If the page is opened with VS Code Live Server on port 5500, `script.js` targets the Node API on port 3000 and the CORS middleware allows that local origin. A `file://` URL is not supported because it does not provide an HTTP origin for API requests.

## 2. Project files

| File | Responsibility |
| --- | --- |
| `index.html` | Registration form, directory table, edit dialog, and password eye buttons |
| `styles.css` | Responsive layout, forms, table, dialog, and show/hide control styles |
| `script.js` | Form capture, browser validation, API calls, response handling, and safe DOM rendering |
| `server.js` | Express app, CORS, API routes, backend validation, password hashing, database bootstrap, and migration |
| `schema.sql` | Optional manual database/table setup; startup also creates them automatically |
| `package.json` | npm project metadata, dependencies, supported Node version, and runnable commands |
| `package-lock.json` | Exact dependency versions installed by npm |
| `validation.test.js` | Node test-runner coverage for validation, hashing, identifiers, and legacy password migration |

## 3. Requirements and setup

- Node.js 18 or newer and npm
- MySQL 8 or a compatible MySQL server
- A MySQL account that can create/use the configured database and create/alter its table

### Configure the database

The server reads the following environment variables:

| Variable | Default | Description |
| --- | --- | --- |
| `DB_HOST` | `localhost` | MySQL server host |
| `DB_PORT` | `3306` | MySQL server port |
| `DB_USER` | `root` | MySQL account |
| `DB_PASSWORD` | empty | MySQL account password |
| `DB_NAME` | `crud_task` | Database name |
| `PORT` | `3000` | HTTP port for the Node server |
| `CORS_ORIGIN` | local origins | Additional comma-separated frontend origins |

On startup, the app creates the configured database and `users` table if needed. The MySQL account must have the needed privileges. Existing rows are not deleted.

For an existing table with the legacy plaintext `password` column, startup adds `password_hash`, hashes any unmigrated values, then removes the plaintext column. This migration is idempotent and can resume after an interruption. Back up the database before upgrading if you need a historical copy of the old schema.

`schema.sql` can also be run manually with MySQL Workbench, or from Windows Command Prompt:

```cmd
mysql -u root -p < schema.sql
```

The default credentials are for local development only. In PowerShell, configure credentials and run the server in the same terminal:

```powershell
$env:DB_USER = "root"
$env:DB_PASSWORD = "your-local-mysql-password"
$env:DB_NAME = "crud_task"
$env:PORT = "3000"
node server.js
```

The application reads environment variables using `process.env`; it does not automatically load a `.env` file. Do not commit credentials.

### Install and run

From the project directory:

```sh
npm install
node server.js
```

Wait for `Member directory running at http://localhost:3000`, then open **http://localhost:3000/**. Stop Node with `Ctrl+C`.

If using Live Server instead, keep `node server.js` running and open **http://127.0.0.1:5500/** or **http://localhost:5500/**. The frontend recognizes port 5500 and sends API calls to the Node server on port 3000. For a different frontend origin, add its exact origin to `CORS_ORIGIN` (for example, `http://localhost:5173`) and configure the frontend API base URL accordingly.

### How the ports and protocols fit together

- `http://localhost:3000` is the local HTTP origin served by Express. Page assets and API requests use this host and port.
- `http://127.0.0.1:5500` is an optional local development origin served by Live Server. It is a different origin because its port differs, so browser API calls need the configured CORS response.
- MySQL listens separately, typically on port `3306`. Browser JavaScript never connects directly to MySQL; only `server.js` does.
- The local development app uses HTTP. A production deployment should use HTTPS (usually terminated by a reverse proxy) and production-grade database credentials.

## 4. How data is captured and sent

### HTML form

The registration form in `index.html` declares the input types, length limits, autocomplete hints, and required fields:

```html
<input id="firstName" name="firstname" type="text"
       maxlength="80" autocomplete="given-name" required />
<input id="emailId" name="email" type="email"
       maxlength="254" autocomplete="email" required />
<input id="password" name="password" type="password"
       minlength="8" maxlength="128" required />
```

The password eye button changes the input between `type="password"` and `type="text"`; it does not change the value sent to the server. Password inputs are not saved to browser storage. The edit form sends an empty password when no password change is intended.

### Capture and frontend validation

`script.js` intercepts the form submission so the browser does not navigate away. `FormData` reads the named fields, and the frontend trims names and email before JSON serialization:

```js
function formUserData(form) {
  const fields = new FormData(form);
  return {
    firstname: String(fields.get("firstname")).trim(),
    lastname: String(fields.get("lastname")).trim(),
    email: String(fields.get("email")).trim(),
    password: String(fields.get("password") || ""),
  };
}
```

Before calling the API, `validateForm` calls the browser’s `checkValidity()` and `reportValidity()` methods. These enforce required fields, email syntax, and the declared length limits. JavaScript also rejects names containing only whitespace. Frontend validation improves feedback, but it is not trusted as a security boundary: clients can bypass it, so `server.js` validates all input again.

### API helper and error handling

The helper sends JSON, parses the JSON response, and converts non-success status codes into a visible error:

```js
const response = await fetch(url, options);
const result = await response.json();

if (!response.ok) {
  throw new Error(result.message || "The request could not be completed.");
}
return result;
```

Callers use `try/catch/finally`: success updates the status and directory; errors are shown to the user; `finally` restores disabled buttons. This handles validation responses, duplicate email, missing records, server errors, and network failures without redirecting.

### Backend validation and persistence

Express parses JSON with a size limit. `validateUser` verifies the body is an object, trims names, normalizes email to lowercase, enforces field limits, and checks password requirements. Invalid requests receive HTTP `400` with a JSON message. The backend then uses parameterized MySQL2 statements; it never inserts the plaintext password.

For creation, the server hashes the password and inserts the hash:

```js
const passwordHash = await hashPassword(password);
const [result] = await pool.execute(
  "INSERT INTO users (firstname, lastname, email, password_hash) VALUES (?, ?, ?, ?)",
  [firstname, lastname, email, passwordHash],
);
```

The `?` markers keep user input separate from SQL syntax. The API response contains the member’s `id`, first name, last name, and email, but never the password or hash.

## 5. How conditions and loops are used

Conditions (`if`) implement validation guards, password-update behavior, record-not-found handling, duplicate-email handling, and response/error decisions. Invalid input returns early rather than reaching a database write.

The frontend loops over API results to create one table row per member:

```js
users.forEach((user) => {
  const row = document.createElement("tr");
  row.append(
    createCell(user.firstname, "name-cell"),
    createCell(user.lastname, "name-cell"),
    createCell(user.email, "email-cell"),
  );
  tableBody.append(row);
});
```

Values are assigned with `textContent` rather than `innerHTML`, so member-provided text is not interpreted as markup. During startup migration, a `for...of` loop hashes each legacy password that still needs migration and stores its hash before the old column is removed.

## 6. API contract

All API routes start with `/api/users`. A successful JSON response has a `data` field and a human-readable `message` where applicable. Errors have `{ "message": "..." }`.

| Method | Route | Purpose | Typical success |
| --- | --- | --- | --- |
| `POST` | `/api/users` | Create a member | `201 Created` |
| `GET` | `/api/users` | Retrieve all members | `200 OK` |
| `GET` | `/api/users/:id` | Retrieve one member | `200 OK` |
| `PUT` | `/api/users/:id` | Update name/email; optionally change password | `200 OK` |
| `DELETE` | `/api/users/:id` | Delete a member | `200 OK` |

Example create request:

```http
POST /api/users HTTP/1.1
Content-Type: application/json

{
  "firstname": "Ari",
  "lastname": "Shah",
  "email": "ari@example.com",
  "password": "example-password"
}
```

Example response:

```json
{
  "message": "Member added successfully.",
  "data": {
    "id": 12,
    "firstname": "Ari",
    "lastname": "Shah",
    "email": "ari@example.com"
  }
}
```

Passwords must be at least 8 characters, cannot be all whitespace, and cannot exceed 128 characters. Names are trimmed and limited to 80 characters. Email is validated, limited to 254 characters, and normalized to lowercase. Duplicate emails return `409`; invalid data returns `400`; missing IDs return `404`.

## 7. Why `package.json` matters

`package.json` is npm’s project manifest:

- `dependencies` declares Express, CORS, and MySQL2 so `npm install` can install the runtime packages.
- `scripts.start` defines `npm start` as `node server.js`.
- `scripts.test` defines `npm test` as `node --test`.
- `main` identifies `server.js` as the application entry point.
- `type: commonjs` documents the module format used by `require`.
- `engines.node` declares Node.js 18 or newer.

`package-lock.json` records exact resolved package versions. Commit both manifest and lockfile so another machine or CI can recreate the dependency tree consistently. Never place database passwords in either file.

## 8. Testing

Run the built-in Node tests:

```sh
npm test
```

The tests cover validation, unique salted password hashes, safe database-name quoting, and the legacy password migration. The live application also requires a reachable MySQL server at startup.
