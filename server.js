const express = require("express");
const cors = require("cors");
const mysql = require("mysql2/promise");
const { promisify } = require("node:util");
const { randomBytes, scrypt: scryptCallback } = require("node:crypto");
const path = require("node:path");

const scrypt = promisify(scryptCallback);
const app = express();
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const publicDirectory = __dirname;

const port = Number(process.env.PORT || 3000);
const allowedCorsOrigins = new Set([
  `http://localhost:${port}`,
  `http://127.0.0.1:${port}`,
  "http://localhost:5500",
  "http://127.0.0.1:5500",
  ...(process.env.CORS_ORIGIN || "")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean),
]);
const databaseName = process.env.DB_NAME || "crud_task";
const mysqlConfig = {
  host: process.env.DB_HOST || "localhost",
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER || "root",
  password: process.env.DB_PASSWORD || "",
};
const pool = mysql.createPool({
  ...mysqlConfig,
  database: databaseName,
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0,
});

app.use(
  cors({
    origin(origin, callback) {
      callback(null, !origin || allowedCorsOrigins.has(origin));
    },
  }),
);
app.use(express.json({ limit: "10kb" }));

function quoteIdentifier(identifier) {
  if (
    typeof identifier !== "string" ||
    identifier.length < 1 ||
    identifier.length > 64
  ) {
    throw new Error("DB_NAME must be between 1 and 64 characters.");
  }
  return `\`${identifier.replace(/`/g, "``")}\``;
}

async function ensureDatabase() {
  try {
    await pool.query("SELECT 1");
    return;
  } catch (error) {
    if (error.code !== "ER_BAD_DB_ERROR") throw error;
  }

  const connection = await mysql.createConnection(mysqlConfig);
  try {
    await connection.query(
      `CREATE DATABASE IF NOT EXISTS ${quoteIdentifier(databaseName)} CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`,
    );
  } finally {
    await connection.end();
  }
}

function validateUser(body, { passwordRequired }) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { error: "Send the member details as a JSON object." };
  }

  const firstname = typeof body.firstname === "string" ? body.firstname.trim() : "";
  const lastname =
    typeof body.lastname === "string" ? body.lastname.trim() : "";
  const email =
    typeof body.email === "string" ? body.email.trim().toLowerCase() : "";

  if (!firstname || firstname.length > 80) {
    return {
      error: "First name is required and must be 80 characters or fewer.",
    };
  }
  if (!lastname || lastname.length > 80) {
    return {
      error: "Last name is required and must be 80 characters or fewer.",
    };
  }
  if (!email || email.length > 254 || !emailPattern.test(email)) {
    return { error: "Enter a valid email address (maximum 254 characters)." };
  }

  const input = { firstname, lastname, email };
  if (body.password !== undefined) {
    if (typeof body.password !== "string") {
      return { error: "Password must be text." };
    }
    if (body.password.length > 128) {
      return { error: "Password must be 128 characters or fewer." };
    }
    if (body.password.length > 0) {
      if (body.password.length < 8 || !body.password.trim()) {
        return {
          error:
            "Password must contain at least 8 characters and cannot be all whitespace.",
        };
      }
      input.password = body.password;
    }
  } else if (passwordRequired) {
    return { error: "Password is required and must be at least 8 characters." };
  }

  if (passwordRequired && !input.password) {
    return { error: "Password is required and must be at least 8 characters." };
  }
  return { value: input };
}

async function hashPassword(password) {
  const salt = randomBytes(16);
  const hash = await scrypt(password, salt, 64);
  return `${salt.toString("hex")}:${hash.toString("hex")}`;
}

async function migrateLegacyPasswords(database = pool) {
  const [columns] = await database.query("SHOW COLUMNS FROM users");
  let columnNames = new Set(columns.map((column) => column.Field));
  const hasLegacyPassword = columnNames.has("password");

  if (!columnNames.has("password_hash")) {
    if (!hasLegacyPassword) {
      throw new Error("The users table needs a password or password_hash column.");
    }
    await database.query(
      "ALTER TABLE users ADD COLUMN password_hash VARCHAR(161) NULL AFTER email",
    );
    columnNames.add("password_hash");
  }

  if (hasLegacyPassword) {
    const [users] = await database.query(
      "SELECT id, `password`, password_hash FROM users WHERE password_hash IS NULL OR password_hash = ''",
    );
    for (const user of users) {
      const passwordHash = await hashPassword(String(user.password ?? ""));
      await database.execute("UPDATE users SET password_hash = ? WHERE id = ?", [
        passwordHash,
        user.id,
      ]);
    }
  }

  const passwordHashColumn = columns.find(
    (column) => column.Field === "password_hash",
  );
  if (
    !passwordHashColumn ||
    passwordHashColumn.Null === "YES" ||
    passwordHashColumn.Type.toLowerCase() !== "varchar(161)"
  ) {
    await database.query(
      "ALTER TABLE users MODIFY COLUMN password_hash VARCHAR(161) NOT NULL",
    );
  }

  if (hasLegacyPassword) {
    await database.query("ALTER TABLE users DROP COLUMN `password`");
  }
}

function toPublicUser(row) {
  return {
    id: row.id,
    firstname: row.firstname,
    lastname: row.lastname,
    email: row.email,
  };
}

function asyncRoute(handler) {
  return (request, response, next) => {
    Promise.resolve(handler(request, response, next)).catch(next);
  };
}

app.get(
  "/api/users",
  asyncRoute(async (_request, response) => {
    const [rows] = await pool.execute(
      "SELECT id, firstname, lastname, email FROM users ORDER BY id DESC",
    );
    response.json({ data: rows.map(toPublicUser) });
  }),
);

app.get(
  "/api/users/:id",
  asyncRoute(async (request, response) => {
    const userId = Number(request.params.id);
    if (!Number.isSafeInteger(userId) || userId < 1) {
      return response
        .status(400)
        .json({ message: "Member ID must be a positive integer." });
    }
    const [rows] = await pool.execute(
      "SELECT id, firstname, lastname, email FROM users WHERE id = ?",
      [userId],
    );
    if (rows.length === 0) {
      return response.status(404).json({ message: "Member not found." });
    }
    response.json({ data: toPublicUser(rows[0]) });
  }),
);
app.post(
  "/api/users",
  asyncRoute(async (request, response) => {
    const validation = validateUser(request.body, { passwordRequired: true });

    if (validation.error)
      return response.status(400).json({ message: validation.error });

    const { firstname, lastname, email, password } = validation.value;
    const passwordHash = await hashPassword(password);
    const [result] = await pool.execute(
      "INSERT INTO users (firstname, lastname, email, password_hash) VALUES (?, ?, ?, ?)",
      [firstname, lastname, email, passwordHash],
    );

    response.status(201).json({
      message: "Member added successfully.",
      data: { id: result.insertId, firstname, lastname, email },
    });
  }),
);

app.put(
  "/api/users/:id",
  asyncRoute(async (request, response) => {
    const userId = Number(request.params.id);
    if (!Number.isSafeInteger(userId) || userId < 1) {
      return response
        .status(400)
        .json({ message: "Member ID must be a positive integer." });
    }
    const validation = validateUser(request.body, { passwordRequired: false });
    if (validation.error)
      return response.status(400).json({ message: validation.error });

    const { firstname, lastname, email, password } = validation.value;
    const values = [firstname, lastname, email];
    let updateSql = "UPDATE users SET firstname = ?, lastname = ?, email = ?";
    if (password) {
      updateSql += ", password_hash = ?";
      values.push(await hashPassword(password));
    }
    updateSql += " WHERE id = ?";
    values.push(userId);

    const [result] = await pool.execute(updateSql, values);
    if (result.affectedRows === 0) {
      const [existing] = await pool.execute(
        "SELECT id FROM users WHERE id = ?",
        [userId],
      );
      if (existing.length === 0) {
        return response.status(404).json({ message: "Member not found." });
      }
    }

    response.json({
      message: "Member updated successfully.",
      data: { id: userId, firstname, lastname, email },
    });
  }),
);

app.delete(
  "/api/users/:id",
  asyncRoute(async (request, response) => {
    const userId = Number(request.params.id);
    if (!Number.isSafeInteger(userId) || userId < 1) {
      return response
        .status(400)
        .json({ message: "Member ID must be a positive integer." });
    }
    const [result] = await pool.execute("DELETE FROM users WHERE id = ?", [
      userId,
    ]);
    if (result.affectedRows === 0) {
      return response.status(404).json({ message: "Member not found." });
    }
    response.json({
      message: "Member deleted successfully.",
      data: { id: userId },
    });
  }),
);

app.use("/api", (_request, response) => {
  response.status(404).json({ message: "API endpoint not found." });
});
app.get(["/", "/index.html"], (_request, response) => {
  response.sendFile(path.join(publicDirectory, "index.html"));
});
app.get("/styles.css", (_request, response) => {
  response.sendFile(path.join(publicDirectory, "styles.css"));
});
app.get("/script.js", (_request, response) => {
  response.sendFile(path.join(publicDirectory, "script.js"));
});
app.use((error, _request, response, _next) => {
  if (error.type === "entity.too.large") {
    return response.status(413).json({ message: "Request body is too large." });
  }
  if (error instanceof SyntaxError && error.status === 400 && "body" in error) {
    return response
      .status(400)
      .json({ message: "Request body must contain valid JSON." });
  }

  console.error("Request failed:", error.code || "UNEXPECTED_ERROR");
  if (error.code === "ER_DUP_ENTRY") {
    return response
      .status(409)
      .json({ message: "That email address is already registered." });
  }
  response
    .status(500)
    .json({ message: "The server could not complete the request." });
});

async function start() {
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error("PORT must be an integer between 1 and 65535.");
  }
  await ensureDatabase();
  await pool.query(`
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
    )
  `);
  await migrateLegacyPasswords();
  await pool.query("SELECT 1");
  app.listen(port, () => {
    console.log(`Member directory running at http://localhost:${port}`);
  });
}

if (require.main === module) {
  start().catch((error) => {
    console.error(
      "Could not start the server. Check MySQL is running, DB_* settings are correct, and the MySQL account can create the configured database and table.",
    );
    console.error(error.code || error.message);
    process.exitCode = 1;
    pool.end().catch((shutdownError) => {
      console.error(
        "Could not close the MySQL connection pool:",
        shutdownError.code || "UNKNOWN_ERROR",
      );
    });
  });
}

module.exports = {
  app,
  validateUser,
  hashPassword,
  migrateLegacyPasswords,
  quoteIdentifier,
};
