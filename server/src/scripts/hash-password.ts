/**
 * Generates the bcrypt hash for ADMIN_PASSWORD_HASH.
 * Usage: npm run hash-password -- "YourStrongPassword"
 */
import bcrypt from "bcryptjs";

const password = process.argv[2];

if (!password || password.length < 8) {
  console.error('Usage: npm run hash-password -- "YourStrongPassword"  (min 8 characters)');
  process.exit(1);
}

const hash = bcrypt.hashSync(password, 12);
console.log(`\nADMIN_PASSWORD_HASH=${hash}\n`);
console.log("Paste that line into server/.env (keep the single quotes off, dotenv reads $ literally).");
