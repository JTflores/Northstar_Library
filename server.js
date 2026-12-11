'use strict';

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { promisify } = require('node:util');
const { URL } = require('node:url');
const { DatabaseSync } = require('node:sqlite');

const scryptAsync = promisify(crypto.scrypt);
const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || '0.0.0.0';
const PUBLIC_DIR = path.join(__dirname, 'public');

const DB_PATH = process.env.DATA_DIR
  ? path.join(process.env.DATA_DIR, 'northstar-library.sqlite')
  : path.join(__dirname, 'northstar-library.sqlite');

const CURRENT_YEAR = new Date().getFullYear();
const SESSION_COOKIE = 'northstar_session';
const SESSION_LIFETIME_SECONDS = 14 * 24 * 60 * 60;

const db = new DatabaseSync(DB_PATH);

db.exec(`
  PRAGMA foreign_keys = ON;
  PRAGMA journal_mode = WAL;

  CREATE TABLE IF NOT EXISTS members (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    full_name TEXT NOT NULL,
    grade_section TEXT NOT NULL,
    registration_year INTEGER NOT NULL,
    serial_number INTEGER NOT NULL,
    membership_id TEXT NOT NULL UNIQUE,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(registration_year, serial_number)
  );

  CREATE TABLE IF NOT EXISTS books (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    author TEXT NOT NULL,
    category TEXT NOT NULL,
    total_copies INTEGER NOT NULL CHECK(total_copies >= 0),
    available_copies INTEGER NOT NULL CHECK(available_copies >= 0)
  );

  CREATE TABLE IF NOT EXISTS loans (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    member_id INTEGER NOT NULL REFERENCES members(id),
    book_id INTEGER NOT NULL REFERENCES books(id),
    borrow_date TEXT NOT NULL,
    due_date TEXT NOT NULL,
    return_date TEXT
  );

  CREATE TABLE IF NOT EXISTS accounts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    member_id INTEGER NOT NULL UNIQUE REFERENCES members(id) ON DELETE CASCADE,
    email TEXT NOT NULL COLLATE NOCASE UNIQUE,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'student',
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS sessions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    account_id INTEGER NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    token_hash TEXT NOT NULL UNIQUE,
    expires_at INTEGER NOT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );

  CREATE INDEX IF NOT EXISTS idx_sessions_expiry
  ON sessions(expires_at);

  CREATE INDEX IF NOT EXISTS idx_sessions_account
  ON sessions(account_id);
`);

// Migrate account tables created by the earlier student-only server.
const accountColumns = new Set(
  db.prepare('PRAGMA table_info(accounts)').all().map(column => column.name)
);

if (!accountColumns.has('role')) {
  db.exec(
    "ALTER TABLE accounts ADD COLUMN role TEXT NOT NULL DEFAULT 'student'"
  );
}


// ==========================================
// MEMBERSHIP ID
// ==========================================

function makeMembershipId(year, serial) {
  const yearText = String(year).padStart(4, '0');
  const serialText = String(serial).padStart(4, '0');
  const digits = `${yearText}${serialText}`;

  const sum = [...digits].reduce(
    (total, digit) => total + Number(digit),
    0
  );

  return `LIB-${yearText}-${serialText}-${sum % 10}`;
}

function getCheckDigitDetails(yearText, serialText) {
  const digitsText = `${yearText}${serialText}`;
  const digits = [...digitsText].map(Number);

  const sum = digits.reduce(
    (total, digit) => total + digit,
    0
  );

  return {
    digits,
    sum,
    quotient: Math.floor(sum / 10),
    remainder: sum % 10,
    digitsText
  };
}

function verifyMembershipId(input) {
  const value = String(input || '').trim().toUpperCase();

  const match = /^LIB-(\d{4})-(\d{4})-(\d)$/.exec(value);

  if (!match) {
    return {
      formatValid: false,
      checksumValid: false,
      registered: false,
      valid: false,
      message: 'The format must be LIB-YYYY-0001-C (for example, LIB-2026-0001-1).'
    };
  }

  const [, yearText, serialText, enteredText] = match;

  const serial = Number(serialText);
  const enteredCheckDigit = Number(enteredText);

  const details = getCheckDigitDetails(yearText, serialText);

  const expectedId =
    `LIB-${yearText}-${serialText}-${details.remainder}`;

  const checksumValid =
    serial > 0 &&
    enteredCheckDigit === details.remainder;

  const member = checksumValid
    ? db.prepare(`
        SELECT
          id,
          full_name,
          grade_section,
          membership_id
        FROM members
        WHERE membership_id = ?
      `).get(expectedId)
    : null;

  const registered = Boolean(member);

  let message;

  if (serial === 0) {
    message = 'The serial number must be greater than 0000.';
  } else if (!checksumValid) {
    message =
      `Invalid check digit. The calculation gives ${details.remainder}, not ${enteredCheckDigit}.`;
  } else if (!registered) {
    message =
      'The check digit is correct, but this ID is not in the registered member database.';
  } else {
    message =
      'Valid ID. The check digit is correct and this member is registered.';
  }

  return {
    formatValid: true,
    checksumValid,
    registered,
    valid: checksumValid && registered,
    enteredId: value,
    expectedId,
    enteredCheckDigit,
    ...details,
    message,
    member: member || null
  };
}


// ==========================================
// SAMPLE DATABASE DATA
// ==========================================

function seedDatabase() {
  const memberCount = db.prepare(
    'SELECT COUNT(*) AS count FROM members'
  ).get().count;

  if (memberCount === 0) {
    const names = [
      'Alex Santos',
      'Jamie Cruz',
      'Taylor Reyes',
      'Morgan Garcia',
      'Casey Flores',
      'Jordan Ramos',
      'Avery Lopez',
      'Riley Torres',
      'Cameron Diaz',
      'Skyler Mendoza'
    ];

    const insert = db.prepare(`
      INSERT INTO members
        (full_name, grade_section, registration_year,
         serial_number, membership_id)
      VALUES (?, ?, 2026, ?, ?)
    `);

    names.forEach((name, index) => {
      const serial = index + 1;

      insert.run(
        name,
        'Grade 10 - Sample Section',
        serial,
        makeMembershipId(2026, serial)
      );
    });
  }

  const bookCount = db.prepare(
    'SELECT COUNT(*) AS count FROM books'
  ).get().count;

  if (bookCount === 0) {
    const books = [
      ['Noli Me Tangere', 'Jose Rizal', 'Filipino Literature', 4],
      ['El Filibusterismo', 'Jose Rizal', 'Filipino Literature', 3],
      ['Florante at Laura', 'Francisco Balagtas', 'Filipino Literature', 2],
      ['The Little Prince', 'Antoine de Saint-Exupery', 'Fiction', 3],
      ['The Hobbit', 'J.R.R. Tolkien', 'Fantasy', 2],
      ['Matilda', 'Roald Dahl', 'Fiction', 3],
      ["Charlotte's Web", 'E. B. White', 'Fiction', 2]
    ];

    const insert = db.prepare(`
      INSERT INTO books
        (title, author, category, total_copies, available_copies)
      VALUES (?, ?, ?, ?, ?)
    `);

    books.forEach(([title, author, category, copies]) => {
      insert.run(title, author, category, copies, copies);
    });
  }
}

seedDatabase();


// ==========================================
// SERVER HELPERS
// ==========================================

function sendJson(res, statusCode, payload) {
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff'
  });

  res.end(JSON.stringify(payload));
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    let body = '';

    req.on('data', chunk => {
      body += chunk;

      if (body.length > 100_000) {
        reject(new Error('Request body is too large.'));
        req.destroy();
      }
    });

    req.on('end', () => {
      if (!body) return resolve({});

      try {
        resolve(JSON.parse(body));
      } catch {
        reject(new Error('Request body must contain valid JSON.'));
      }
    });

    req.on('error', reject);
  });
}

function normalizeEmail(value) {
  return String(value || '').trim().toLowerCase();
}

function hashToken(token) {
  return crypto
    .createHash('sha256')
    .update(token)
    .digest('hex');
}


// ==========================================
// PASSWORD SECURITY
// ==========================================

async function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');

  const derived = await scryptAsync(password, salt, 64);

  return `scrypt$${salt}$${derived.toString('hex')}`;
}

async function verifyPassword(password, storedHash) {
  try {
    const [algorithm, salt, storedHex] =
      String(storedHash || '').split('$');

    if (
      algorithm !== 'scrypt' ||
      !salt ||
      !storedHex ||
      !/^[a-f0-9]+$/i.test(storedHex)
    ) {
      return false;
    }

    const expected = Buffer.from(storedHex, 'hex');

    const actual = await scryptAsync(
      password,
      salt,
      expected.length
    );

    return (
      expected.length === actual.length &&
      crypto.timingSafeEqual(expected, actual)
    );

  } catch {
    return false;
  }
}


// ==========================================
// SESSION MANAGEMENT
// ==========================================

function readCookie(req, name) {
  for (const part of (req.headers.cookie || '').split(';')) {
    const item = part.trim();
    const at = item.indexOf('=');

    if (at >= 0 && item.slice(0, at) === name) {
      return item.slice(at + 1);
    }
  }

  return '';
}

function secureRequest(req) {
  const proto = String(
    req.headers['x-forwarded-proto'] || ''
  )
    .split(',')[0]
    .trim()
    .toLowerCase();

  return Boolean(req.socket.encrypted) || proto === 'https';
}

function setSessionCookie(req, res, token) {
  const secure = secureRequest(req) ? '; Secure' : '';

  res.setHeader(
    'Set-Cookie',
    `northstar_session=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_LIFETIME_SECONDS}${secure}`
  );
}

function clearSessionCookie(req, res) {
  const secure = secureRequest(req) ? '; Secure' : '';

  res.setHeader(
    'Set-Cookie',
    `northstar_session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure}`
  );
}

function createSession(accountId) {
  const token = crypto.randomBytes(32).toString('hex');

  const expires =
    Math.floor(Date.now() / 1000) +
    SESSION_LIFETIME_SECONDS;

  db.prepare(`
    INSERT INTO sessions
      (account_id, token_hash, expires_at)
    VALUES (?, ?, ?)
  `).run(
    accountId,
    hashToken(token),
    expires
  );

  return token;
}

function getSessionUser(req) {
  const token = readCookie(req, SESSION_COOKIE);

  if (!/^[a-f0-9]{64}$/i.test(token)) {
    return null;
  }

  const row = db.prepare(`
    SELECT
      accounts.id AS account_id,
      accounts.email,
      accounts.role,
      members.id AS member_id,
      members.full_name,
      members.grade_section,
      members.membership_id,
      members.created_at AS member_since
    FROM sessions
    JOIN accounts
      ON accounts.id = sessions.account_id
    JOIN members
      ON members.id = accounts.member_id
    WHERE sessions.token_hash = ?
      AND sessions.expires_at > ?
  `).get(
    hashToken(token),
    Math.floor(Date.now() / 1000)
  );

  if (!row) return null;

  return {
    id: Number(row.member_id),
    memberId: Number(row.member_id),
    accountId: Number(row.account_id),
    fullName: row.full_name,
    gradeSection: row.grade_section,
    membershipId: row.membership_id,
    email: row.email,
    role: row.role,
    memberSince: row.member_since
  };
}

function requireRole(user, role, res) {
  if (!user || user.role !== role) {
    sendJson(res, 403, {
      error: 'You do not have permission to use this section.'
    });

    return false;
  }

  return true;
}


// ==========================================
// MEMBER ID GENERATION
// ==========================================

function nextMemberIdentity(year) {
  const serial = db.prepare(`
    SELECT COALESCE(MAX(serial_number), 0) + 1 AS n
    FROM members
    WHERE registration_year = ?
  `).get(year).n;

  if (serial > 9999) {
    throw new Error(
      'No more membership numbers are available for this year.'
    );
  }

  return {
    serial,
    membershipId: makeMembershipId(year, serial)
  };
}

function dateOnly(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');

  return `${y}-${m}-${d}`;
}


// ==========================================
// CAESAR CIPHER
// ==========================================

function caesarCipher(input, shift, mode) {
  const direction = mode === 'decrypt' ? -shift : shift;

  const steps = [];
  let result = '';

  for (const character of input) {
    if (!/[a-z]/i.test(character)) {
      result += character;
      continue;
    }

    const base =
      character === character.toUpperCase() ? 65 : 97;

    const originalValue = character.charCodeAt(0) - base;

    const outputValue =
      ((originalValue + direction) % 26 + 26) % 26;

    const output = String.fromCharCode(base + outputValue);

    result += output;

    steps.push({
      input: character,
      inputValue: originalValue,
      calculation: mode === 'decrypt'
        ? `(${originalValue} - ${shift}) mod 26 = ${outputValue}`
        : `(${originalValue} + ${shift}) mod 26 = ${outputValue}`,
      outputValue,
      output
    });
  }

  return { result, steps };
}


// ==========================================
// CREATE THE LIBRARIAN ACCOUNT
// ==========================================

async function bootstrapLibrarian() {
  const email = normalizeEmail(process.env.LIBRARIAN_EMAIL);

  const password = String(
    process.env.LIBRARIAN_PASSWORD || ''
  );

  const name = String(
    process.env.LIBRARIAN_NAME || 'Northstar Librarian'
  ).trim().slice(0, 80);

  if (!email && !password) return;

  if (!email || password.length < 12) {
    console.warn(
      'Librarian bootstrap skipped: set LIBRARIAN_EMAIL and a LIBRARIAN_PASSWORD of at least 12 characters.'
    );
    return;
  }

  const existing = db.prepare(`
    SELECT id, role
    FROM accounts
    WHERE email = ?
  `).get(email);

  if (existing) {
    if (existing.role !== 'librarian') {
      console.warn(
        'Librarian bootstrap not applied because this email already belongs to a non-librarian account.'
      );
    }

    return;
  }

  const year = CURRENT_YEAR;

  const { serial, membershipId } = nextMemberIdentity(year);

  const passwordHash = await hashPassword(password);

  db.exec('BEGIN IMMEDIATE');

  try {
    const member = db.prepare(`
      INSERT INTO members
        (full_name, grade_section, registration_year,
         serial_number, membership_id)
      VALUES (?, ?, ?, ?, ?)
    `).run(
      name || 'Northstar Librarian',
      'Library Staff',
      year,
      serial,
      membershipId
    );

    db.prepare(`
      INSERT INTO accounts
        (member_id, email, password_hash, role)
      VALUES (?, ?, ?, 'librarian')
    `).run(
      Number(member.lastInsertRowid),
      email,
      passwordHash
    );

    db.exec('COMMIT');

    console.log(`Librarian account created for ${email}.`);

  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}


// ==========================================
// STUDENT SIGN UP
// ==========================================

async function handleSignup(req, res) {
  const body = await readJson(req);

  const fullName = String(body.fullName || '')
    .trim()
    .replace(/\s+/g, ' ');

  const gradeSection = String(body.gradeSection || '')
    .trim()
    .replace(/\s+/g, ' ');

  const email = normalizeEmail(body.email);
  const password = String(body.password || '');

  if (fullName.length < 2 || fullName.length > 80) {
    return sendJson(res, 400, {
      error: 'Enter a student name between 2 and 80 characters.'
    });
  }

  if (gradeSection.length < 2 || gradeSection.length > 50) {
    return sendJson(res, 400, {
      error: 'Enter a grade and section between 2 and 50 characters.'
    });
  }

  if (
    email.length > 254 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
  ) {
    return sendJson(res, 400, {
      error: 'Enter a valid email address.'
    });
  }

  if (password.length < 8 || password.length > 128) {
    return sendJson(res, 400, {
      error: 'Your password must contain 8 to 128 characters.'
    });
  }

  if (
    db.prepare('SELECT id FROM accounts WHERE email = ?').get(email)
  ) {
    return sendJson(res, 409, {
      error: 'An account with this email already exists. Please sign in.'
    });
  }

  const passwordHash = await hashPassword(password);

  const token = crypto.randomBytes(32).toString('hex');

  const expires =
    Math.floor(Date.now() / 1000) +
    SESSION_LIFETIME_SECONDS;

  db.exec('BEGIN IMMEDIATE');

  try {
    const year = CURRENT_YEAR;

    const { serial, membershipId } = nextMemberIdentity(year);

    const member = db.prepare(`
      INSERT INTO members
        (full_name, grade_section, registration_year,
         serial_number, membership_id)
      VALUES (?, ?, ?, ?, ?)
    `).run(
      fullName,
      gradeSection,
      year,
      serial,
      membershipId
    );

    const account = db.prepare(`
      INSERT INTO accounts
        (member_id, email, password_hash, role)
      VALUES (?, ?, ?, 'student')
    `).run(
      Number(member.lastInsertRowid),
      email,
      passwordHash
    );

    db.prepare(`
      INSERT INTO sessions
        (account_id, token_hash, expires_at)
      VALUES (?, ?, ?)
    `).run(
      Number(account.lastInsertRowid),
      hashToken(token),
      expires
    );

    db.exec('COMMIT');

    setSessionCookie(req, res, token);

    return sendJson(res, 201, {
      ok: true,
      membershipId
    });

  } catch (error) {
    db.exec('ROLLBACK');

    if (
      String(error.message).includes(
        'UNIQUE constraint failed: accounts.email'
      )
    ) {
      return sendJson(res, 409, {
        error: 'An account with this email already exists. Please sign in.'
      });
    }

    throw error;
  }
}


// ==========================================
// SIGN IN
// ==========================================

async function handleLogin(req, res) {
  const body = await readJson(req);

  const email = normalizeEmail(body.email);
  const password = String(body.password || '');

  const portal =
    body.portal === 'librarian' ? 'librarian' : 'student';

  if (!email || !password) {
    return sendJson(res, 400, {
      error: 'Enter your email address and password.'
    });
  }

  const account = db.prepare(`
    SELECT id, password_hash, role
    FROM accounts
    WHERE email = ?
  `).get(email);

  const matches = account
    ? await verifyPassword(password, account.password_hash)
    : false;

  if (!matches || account.role !== portal) {
    return sendJson(res, 401, {
      error: `Email or password is incorrect for the ${portal} portal.`
    });
  }

  const token = createSession(Number(account.id));

  setSessionCookie(req, res, token);

  return sendJson(res, 200, {
    ok: true
  });
}


// ==========================================
// SIGN OUT
// ==========================================

function handleLogout(req, res) {
  const token = readCookie(req, SESSION_COOKIE);

  if (/^[a-f0-9]{64}$/i.test(token)) {
    db.prepare(`
      DELETE FROM sessions
      WHERE token_hash = ?
    `).run(hashToken(token));
  }

  clearSessionCookie(req, res);

  return sendJson(res, 200, {
    ok: true
  });
}


// ==========================================
// BOOKS AND LOANS
// ==========================================

function getBooks() {
  return db.prepare(`
    SELECT *
    FROM books
    ORDER BY title COLLATE NOCASE
  `).all();
}

function getStudentLoans(memberId) {
  return db.prepare(`
    SELECT
      loans.id,
      loans.borrow_date,
      loans.due_date,
      loans.return_date,
      books.id AS book_id,
      books.title AS book_title,
      books.author AS book_author,
      members.id AS member_id,
      members.full_name,
      members.membership_id
    FROM loans
    JOIN books
      ON books.id = loans.book_id
    JOIN members
      ON members.id = loans.member_id
    WHERE loans.member_id = ?
    ORDER BY loans.id DESC
  `).all(memberId);
}

function getAllLoans() {
  return db.prepare(`
    SELECT
      loans.id,
      loans.borrow_date,
      loans.due_date,
      loans.return_date,
      members.id AS member_id,
      members.full_name,
      members.membership_id,
      books.id AS book_id,
      books.title AS book_title,
      books.author AS book_author
    FROM loans
    JOIN members
      ON members.id = loans.member_id
    JOIN books
      ON books.id = loans.book_id
    ORDER BY loans.id DESC
  `).all();
}

function createLoan(memberId, bookId) {
  const member = db.prepare(`
    SELECT *
    FROM members
    WHERE id = ?
  `).get(memberId);

  const book = db.prepare(`
    SELECT *
    FROM books
    WHERE id = ?
  `).get(bookId);

  if (!member) {
    return {
      status: 404,
      error: 'Select a registered library member.'
    };
  }

  if (!book) {
    return {
      status: 404,
      error: 'Select a book from the catalog.'
    };
  }

  if (book.available_copies < 1) {
    return {
      status: 409,
      error: 'No copies of this book are currently available.'
    };
  }

  const verification = verifyMembershipId(member.membership_id);

  if (!verification.valid) {
    return {
      status: 409,
      error: 'The selected member ID did not pass verification.'
    };
  }

  const borrowDate = new Date();
  const dueDate = new Date(borrowDate);

  dueDate.setDate(dueDate.getDate() + 14);

  db.exec('BEGIN IMMEDIATE');

  try {
    const inserted = db.prepare(`
      INSERT INTO loans
        (member_id, book_id, borrow_date, due_date)
      VALUES (?, ?, ?, ?)
    `).run(
      memberId,
      bookId,
      dateOnly(borrowDate),
      dateOnly(dueDate)
    );

    const updated = db.prepare(`
      UPDATE books
      SET available_copies = available_copies - 1
      WHERE id = ?
        AND available_copies > 0
    `).run(bookId);

    if (Number(updated.changes) !== 1) {
      throw new Error(
        'The selected copy is no longer available.'
      );
    }

    db.exec('COMMIT');

    return {
      status: 201,
      message: 'Borrowing successfully recorded.',
      loanId: Number(inserted.lastInsertRowid),
      dueDate: dateOnly(dueDate),
      verifiedMemberId: member.membership_id
    };

  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

function returnLoan(loanId, memberId = null) {
  const loan = db.prepare(`
    SELECT *
    FROM loans
    WHERE id = ?
  `).get(loanId);

  if (
    !loan ||
    (
      memberId !== null &&
      Number(loan.member_id) !== Number(memberId)
    )
  ) {
    return {
      status: 404,
      error: 'Borrowing record not found.'
    };
  }

  if (loan.return_date) {
    return {
      status: 409,
      error: 'This book has already been returned.'
    };
  }

  db.exec('BEGIN IMMEDIATE');

  try {
    const changed = db.prepare(`
      UPDATE loans
      SET return_date = ?
      WHERE id = ?
        AND return_date IS NULL
    `).run(
      dateOnly(new Date()),
      loanId
    );

    if (Number(changed.changes) !== 1) {
      throw new Error(
        'This borrowing record has already been returned.'
      );
    }

    db.prepare(`
      UPDATE books
      SET available_copies = MIN(total_copies, available_copies + 1)
      WHERE id = ?
    `).run(loan.book_id);

    db.exec('COMMIT');

    return {
      status: 200,
      message: 'Book return successfully recorded.'
    };

  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}


// ==========================================
// API ROUTES
// ==========================================

async function handleApi(req, res, url) {
  const route = url.pathname;

  // Authentication routes.

  if (
    req.method === 'POST' &&
    route === '/api/auth/signup'
  ) {
    return handleSignup(req, res);
  }

  if (
    req.method === 'POST' &&
    route === '/api/auth/login'
  ) {
    return handleLogin(req, res);
  }

  if (
    req.method === 'POST' &&
    route === '/api/auth/logout'
  ) {
    return handleLogout(req, res);
  }

  if (
    req.method === 'GET' &&
    route === '/api/auth/me'
  ) {
    const user = getSessionUser(req);

    return sendJson(res, 200, {
      authenticated: Boolean(user),
      user
    });
  }

  if (route.startsWith('/api/auth/')) {
    return sendJson(res, 404, {
      error: 'Authentication endpoint not found.'
    });
  }

  if (
    req.method === 'GET' &&
    route === '/api/health'
  ) {
    return sendJson(res, 200, {
      ok: true,
      database: 'SQLite',
      year: CURRENT_YEAR
    });
  }

  const user = getSessionUser(req);

  if (!user) {
    return sendJson(res, 401, {
      error: 'Please sign in to access the library.'
    });
  }

  if (
    req.method === 'GET' &&
    route === '/api/profile'
  ) {
    return sendJson(res, 200, { user });
  }

  if (
    req.method === 'GET' &&
    route === '/api/books'
  ) {
    return sendJson(res, 200, getBooks());
  }

  // Student dashboard.

  if (
    req.method === 'GET' &&
    route === '/api/dashboard'
  ) {
    if (!requireRole(user, 'student', res)) return;

    const loans = getStudentLoans(user.memberId);

    const availableCopies = db.prepare(`
      SELECT COALESCE(SUM(available_copies), 0) AS n
      FROM books
    `).get().n;

    const bookTitles = db.prepare(`
      SELECT COUNT(*) AS n
      FROM books
    `).get().n;

    return sendJson(res, 200, {
      bookTitles,
      availableCopies,
      activeLoans: loans.filter(loan => !loan.return_date).length,
      recentLoans: loans.slice(0, 5)
    });
  }

  // Student borrowing records.

  if (
    req.method === 'GET' &&
    route === '/api/loans'
  ) {
    if (!requireRole(user, 'student', res)) return;

    return sendJson(
      res,
      200,
      getStudentLoans(user.memberId)
    );
  }

  if (
    req.method === 'POST' &&
    route === '/api/loans'
  ) {
    if (!requireRole(user, 'student', res)) return;

    const body = await readJson(req);

    const result = createLoan(
      user.memberId,
      Number(body.bookId)
    );

    return sendJson(res, result.status, result);
  }

  if (
    req.method === 'POST' &&
    route === '/api/returns'
  ) {
    if (!requireRole(user, 'student', res)) return;

    const body = await readJson(req);

    const result = returnLoan(
      Number(body.loanId),
      user.memberId
    );

    return sendJson(res, result.status, result);
  }

  // LIBRARIAN-ONLY ROUTES.

  if (route.startsWith('/api/librarian/')) {
    if (!requireRole(user, 'librarian', res)) return;

    // Librarian dashboard.

    if (
      req.method === 'GET' &&
      route === '/api/librarian/dashboard'
    ) {
      const counts = {
        members: db.prepare(`
          SELECT COUNT(*) AS n
          FROM members m
          LEFT JOIN accounts a ON a.member_id = m.id
          WHERE a.role IS NULL OR a.role = 'student'
        `).get().n,

        bookTitles: db.prepare(`
          SELECT COUNT(*) AS n
          FROM books
        `).get().n,

        totalCopies: db.prepare(`
          SELECT COALESCE(SUM(total_copies), 0) AS n
          FROM books
        `).get().n,

        availableCopies: db.prepare(`
          SELECT COALESCE(SUM(available_copies), 0) AS n
          FROM books
        `).get().n,

        activeLoans: db.prepare(`
          SELECT COUNT(*) AS n
          FROM loans
          WHERE return_date IS NULL
        `).get().n,

        overdueLoans: db.prepare(`
          SELECT COUNT(*) AS n
          FROM loans
          WHERE return_date IS NULL
            AND due_date < date('now', 'localtime')
        `).get().n
      };

      return sendJson(res, 200, {
        ...counts,
        recentLoans: getAllLoans().slice(0, 8)
      });
    }

    // Member directory.

    if (
      req.method === 'GET' &&
      route === '/api/librarian/members'
    ) {
      const members = db.prepare(`
        SELECT
          m.id,
          m.full_name,
          m.grade_section,
          m.registration_year,
          m.serial_number,
          m.membership_id,
          m.created_at,
          a.email,
          (
            SELECT COUNT(*)
            FROM loans l
            WHERE l.member_id = m.id
              AND l.return_date IS NULL
          ) AS active_loans
        FROM members m
        LEFT JOIN accounts a
          ON a.member_id = m.id
        WHERE a.role IS NULL OR a.role = 'student'
        ORDER BY m.id DESC
      `).all();

      return sendJson(res, 200, members);
    }

    // Register a new member.

    if (
      req.method === 'POST' &&
      route === '/api/librarian/members'
    ) {
      const body = await readJson(req);

      const fullName = String(body.fullName || '')
        .trim()
        .replace(/\s+/g, ' ');

      const gradeSection = String(body.gradeSection || '')
        .trim()
        .replace(/\s+/g, ' ');

      if (fullName.length < 2 || fullName.length > 80) {
        return sendJson(res, 400, {
          error: 'Enter a name between 2 and 80 characters.'
        });
      }

      if (gradeSection.length < 2 || gradeSection.length > 50) {
        return sendJson(res, 400, {
          error: 'Enter a grade and section between 2 and 50 characters.'
        });
      }

      db.exec('BEGIN IMMEDIATE');

      try {
        const {
          serial,
          membershipId
        } = nextMemberIdentity(CURRENT_YEAR);

        const inserted = db.prepare(`
          INSERT INTO members
            (full_name, grade_section, registration_year,
             serial_number, membership_id)
          VALUES (?, ?, ?, ?, ?)
        `).run(
          fullName,
          gradeSection,
          CURRENT_YEAR,
          serial,
          membershipId
        );

        db.exec('COMMIT');

        const member = db.prepare(`
          SELECT *
          FROM members
          WHERE id = ?
        `).get(Number(inserted.lastInsertRowid));

        return sendJson(res, 201, {
          member,
          membershipId
        });

      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    }

    // Book inventory.

    if (
      req.method === 'GET' &&
      route === '/api/librarian/books'
    ) {
      return sendJson(res, 200, getBooks());
    }

    if (
      req.method === 'POST' &&
      route === '/api/librarian/books'
    ) {
      const body = await readJson(req);

      const title = String(body.title || '').trim();
      const author = String(body.author || '').trim();
      const category = String(body.category || '').trim();
      const copies = Number(body.totalCopies);

      if (
        !title ||
        title.length > 160 ||
        !author ||
        author.length > 120 ||
        !category ||
        category.length > 80
      ) {
        return sendJson(res, 400, {
          error: 'Enter valid book title, author, and category.'
        });
      }

      if (
        !Number.isInteger(copies) ||
        copies < 0 ||
        copies > 10000
      ) {
        return sendJson(res, 400, {
          error: 'Copies must be a whole number from 0 to 10000.'
        });
      }

      const inserted = db.prepare(`
        INSERT INTO books
          (title, author, category, total_copies, available_copies)
        VALUES (?, ?, ?, ?, ?)
      `).run(
        title,
        author,
        category,
        copies,
        copies
      );

      return sendJson(res, 201, {
        book: db.prepare(`
          SELECT *
          FROM books
          WHERE id = ?
        `).get(Number(inserted.lastInsertRowid))
      });
    }

    // Edit an existing book.

    if (
      req.method === 'POST' &&
      route === '/api/librarian/books/update'
    ) {
      const body = await readJson(req);

      const id = Number(body.id);
      const title = String(body.title || '').trim();
      const author = String(body.author || '').trim();
      const category = String(body.category || '').trim();
      const totalCopies = Number(body.totalCopies);

      const current = db.prepare(`
        SELECT *
        FROM books
        WHERE id = ?
      `).get(id);

      if (!current) {
        return sendJson(res, 404, {
          error: 'Book not found.'
        });
      }

      if (
        !title ||
        !author ||
        !category ||
        !Number.isInteger(totalCopies) ||
        totalCopies < 0 ||
        totalCopies > 10000
      ) {
        return sendJson(res, 400, {
          error: 'Enter valid book details and a non-negative whole-number copy count.'
        });
      }

      const borrowed =
        current.total_copies - current.available_copies;

      if (totalCopies < borrowed) {
        return sendJson(res, 409, {
          error: `At least ${borrowed} copies are currently borrowed. Total copies cannot be lower.`
        });
      }

      db.prepare(`
        UPDATE books
        SET title = ?,
            author = ?,
            category = ?,
            total_copies = ?,
            available_copies = ?
        WHERE id = ?
      `).run(
        title,
        author,
        category,
        totalCopies,
        totalCopies - borrowed,
        id
      );

      return sendJson(res, 200, {
        book: db.prepare(`
          SELECT *
          FROM books
          WHERE id = ?
        `).get(id)
      });
    }

    // All borrowing records.

    if (
      req.method === 'GET' &&
      route === '/api/librarian/loans'
    ) {
      return sendJson(res, 200, getAllLoans());
    }

    // Librarian records a borrowing.

    if (
      req.method === 'POST' &&
      route === '/api/librarian/loans'
    ) {
      const body = await readJson(req);

      const result = createLoan(
        Number(body.memberId),
        Number(body.bookId)
      );

      return sendJson(res, result.status, result);
    }

    // Librarian records a return.

    if (
      req.method === 'POST' &&
      route === '/api/librarian/returns'
    ) {
      const body = await readJson(req);

      const result = returnLoan(
        Number(body.loanId)
      );

      return sendJson(res, result.status, result);
    }

    return sendJson(res, 404, {
      error: 'Librarian endpoint not found.'
    });
  }

  // Membership verification is librarian-only.

  if (
    req.method === 'POST' &&
    route === '/api/verify'
  ) {
    if (!requireRole(user, 'librarian', res)) return;

    const body = await readJson(req);

    return sendJson(
      res,
      200,
      verifyMembershipId(body.membershipId)
    );
  }

  // Caesar cipher is librarian-only.

  if (
    req.method === 'POST' &&
    route === '/api/cipher'
  ) {
    if (!requireRole(user, 'librarian', res)) return;

    const body = await readJson(req);

    const input = String(body.text ?? '');
    const mode = body.mode === 'decrypt' ? 'decrypt' : 'encrypt';
    const shift = Number(body.shift ?? 3);

    if (
      !Number.isInteger(shift) ||
      shift < 0 ||
      shift > 25
    ) {
      return sendJson(res, 400, {
        error: 'The shift key must be a whole number from 0 to 25.'
      });
    }

    if (input.length > 300) {
      return sendJson(res, 400, {
        error: 'Keep the message at 300 characters or fewer.'
      });
    }

    return sendJson(res, 200, {
      ...caesarCipher(input, shift, mode),
      mode,
      shift,
      formula: mode === 'decrypt'
        ? 'D(x) = (x - k) mod 26'
        : 'E(x) = (x + k) mod 26'
    });
  }

  return sendJson(res, 404, {
    error: 'API endpoint not found.'
  });
}


// ==========================================
// STATIC WEBSITE FILES
// ==========================================

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.mp4': 'video/mp4'
};

function serveStatic(req, res, url) {
  let pathname;

  try {
    pathname = decodeURIComponent(url.pathname);
  } catch {
    res.writeHead(400);
    return res.end('Bad request.');
  }

  if (pathname === '/') {
    pathname = '/index.html';
  }

  const filePath = path.resolve(
    PUBLIC_DIR,
    `.${pathname}`
  );

  if (
    filePath !== PUBLIC_DIR &&
    !filePath.startsWith(PUBLIC_DIR + path.sep)
  ) {
    res.writeHead(403);
    return res.end('Forbidden.');
  }

  fs.readFile(filePath, (error, contents) => {
    if (error) {
      res.writeHead(404, {
        'Content-Type': 'text/plain; charset=utf-8'
      });

      return res.end(
        'File not found. Check the public folder.'
      );
    }

    res.writeHead(200, {
      'Content-Type':
        MIME_TYPES[path.extname(filePath)] ||
        'application/octet-stream',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'same-origin',
      'Cache-Control': 'no-cache'
    });

    res.end(contents);
  });
}


// ==========================================
// START SERVER
// ==========================================

const server = http.createServer(async (req, res) => {
  const url = new URL(
    req.url,
    `http://${req.headers.host || 'localhost'}`
  );

  try {
    if (url.pathname.startsWith('/api/')) {
      if (
        req.method !== 'GET' &&
        req.method !== 'POST'
      ) {
        return sendJson(res, 405, {
          error: 'Method not allowed.'
        });
      }

      await handleApi(req, res, url);

    } else if (req.method === 'GET') {
      serveStatic(req, res, url);

    } else {
      sendJson(res, 405, {
        error: 'Method not allowed.'
      });
    }

  } catch (error) {
    console.error('[server error]', error);

    if (!res.headersSent) {
      sendJson(res, 500, {
        error: 'Server error. Check the server terminal for details.'
      });
    }
  }
});

async function start() {
  await bootstrapLibrarian();

  server.listen(PORT, HOST, () => {
    console.log('');
    console.log('  NORTHSTAR LIBRARY');
    console.log(`  Open http://localhost:${PORT}`);
    console.log(`  Database: ${DB_PATH}`);
    console.log(
      '  Librarian bootstrap: set LIBRARIAN_EMAIL and LIBRARIAN_PASSWORD before starting.'
    );
    console.log('  Press Ctrl+C to stop the server.');
    console.log('');
  });
}

start().catch(error => {
  console.error('Could not start Northstar Library:', error);
  process.exit(1);
});

function shutdown() {
  server.close(() => {
    db.close();
    process.exit(0);
  });
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);