// Usage: npm run hash-password  (reads the password from stdin, prints KAYAFAMILY_PASSWORD_HASH)
import { randomBytes, scryptSync } from "node:crypto";
import { createInterface } from "node:readline";

const rl = createInterface({ input: process.stdin, output: process.stderr, terminal: true });
rl.question("Mot de passe KayaFamily : ", (password) => {
  rl.close();
  if (password.length < 12) {
    console.error("12 caractères minimum.");
    process.exit(1);
  }
  const salt = randomBytes(16);
  const hash = scryptSync(password, salt, 64, { N: 16384, r: 8, p: 1 });
  console.log(`scrypt$${salt.toString("base64url")}$${hash.toString("base64url")}`);
});
