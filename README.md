# Northstar Library — Module 5 Project

A runnable school library membership and borrowing prototype aligned with the Module 5 group performance-task instructions. It demonstrates:

- A numerical library ID format with a modulo 10 check digit.
- Ten fictional sample members and automatically generated IDs for new registrations.
- Verification of valid, invalid, and unregistered IDs.
- The limitations of a simple check-digit rule.
- A Caesar-cipher encoding/decoding scheme using modulo 26.
- Three sample message conversions (BOOK, LIBRARY, RETURN), with a visible computation for BOOK.
- A practical library simulation: registration, borrowing, and returning books.
- A real-world security explanation distinguishing identification, verification, encryption, and decryption.

## Requirements

- Node.js 22.13 or newer. Node 24 is suitable.
- No npm packages or separate database installation are needed. The project uses Node's built-in `node:sqlite` module.

## Folder structure

```text
northstar-library-defense/
├── server.js
├── package.json
├── README.md
├── DEFENSE-GUIDE.md
└── public/
    ├── index.html
    ├── styles.css
    └── app.js
```

The SQLite database file (`northstar-library.sqlite`) is automatically created in the project folder the first time the server starts.

## Run it in VS Code on Windows

1. Download and extract the project ZIP into a folder, for example `C:\Math_Website\Northstar-Library`.
2. In VS Code, choose **File → Open Folder** and open the extracted `Northstar-Library` folder. Make sure the Explorer shows `server.js` and the `public` folder at the same level.
3. Open **Terminal → New Terminal**.
4. Check Node.js:

   ```powershell
   node --version
   ```

5. Start the website:

   ```powershell
   node server.js
   ```

6. Keep the terminal open and visit `http://localhost:3000` in your browser.
7. To stop the server, return to the terminal and press `Ctrl + C`.

You do not need to run `npm install`.

## How to use the site

- **Overview:** Shows member, title, available-copy, and active-loan totals.
- **Membership:** Add a fictional student. The server assigns the next serial number and calculates the modulo 10 check digit.
- **Book catalog:** Shows the seeded titles and available copies.
- **Borrow & return:** Select a registered member and available book. A 14-day example due date is recorded. Process a return to restore one available copy.
- **ID verification:** Test a valid ID, an incorrect check digit, or a correctly calculated ID that is not in the member database.
- **Encoding & decoding:** Encrypt or decrypt text with a Caesar shift from 0 to 25. The default demonstration key is 3.
- **Project guide:** Explains the four digital-security operations, the model's limitations, and a suggested demonstration order.

## Important project calculations

### Membership check digit

Format: `LIB-YYYY-SSSS-C`

`C = (sum of all digits in YYYY and SSSS) mod 10`

Example: `LIB-2026-0001-1`

- Sum: `2 + 0 + 2 + 6 + 0 + 0 + 0 + 1 = 11`
- Division: `11 = (10 × 1) + 1`
- Remainder: `11 mod 10 = 1`
- Check digit: `1`

### Caesar cipher

Alphabet values: A = 0, B = 1, ..., Z = 25.

- Encryption: `E(x) = (x + k) mod 26`
- Decryption: `D(x) = (x - k) mod 26`
- Demonstration key: `k = 3`

Samples:

| Plaintext | Ciphertext | Decrypted result |
|---|---|---|
| BOOK | ERRN | BOOK |
| LIBRARY | OLEUDUB | LIBRARY |
| RETURN | UHWXUQ | RETURN |

## Suggested tests

1. Verify `LIB-2026-0001-1` — it should be valid because the check digit is correct and Alex Santos is in the seeded member database.
2. Verify `LIB-2026-0003-8` — it should be rejected because the calculated digit is 3, not 8.
3. Verify `LIB-2026-9999-6` — the check digit is mathematically correct, but the ID is not registered in the database.
4. Encrypt `BOOK` with key 3 — output should be `ERRN`.
5. Decrypt `ERRN` with key 3 — output should be `BOOK`.
6. Register a fictional student, then confirm the new member appears in the directory.
7. Borrow a book and return it. Check the available-copy count before and after the return.

## Reset the demo data

Stop the server with `Ctrl + C`. Delete `northstar-library.sqlite` from the project folder, then start `node server.js` again. The database will be recreated with the ten fictional members and sample books. This permanently deletes any demo members and loan records you added.

## Scope and safety

This is an educational prototype, not a production library system. The names are fictional. The check digit detects some data-entry errors but does not authenticate a person's identity. The Caesar cipher is deliberately weak and must not be used to protect actual student information. A real deployment would need proper user authentication, access controls, secure transport, modern reviewed encryption, privacy safeguards, backups, and operational monitoring.
