const crypto = require("crypto");
const fs = require("fs");
const path = require("path");

const os = require("os");
const KEYS_DIR = process.env.VERCEL
  ? path.join(os.tmpdir(), ".keys")
  : path.resolve(__dirname, "../.keys");
const PRIVATE_KEY_PATH = path.join(KEYS_DIR, "rsa_private.pem");
const PUBLIC_KEY_PATH = path.join(KEYS_DIR, "rsa_public.pem");

let keyPair = null;

function ensureKeyPair() {
  if (keyPair) return keyPair;

  if (!fs.existsSync(KEYS_DIR)) {
    fs.mkdirSync(KEYS_DIR, { recursive: true });
  }

  if (fs.existsSync(PRIVATE_KEY_PATH) && fs.existsSync(PUBLIC_KEY_PATH)) {
    keyPair = {
      privateKey: fs.readFileSync(PRIVATE_KEY_PATH, "utf-8"),
      publicKey: fs.readFileSync(PUBLIC_KEY_PATH, "utf-8"),
    };
    return keyPair;
  }

  const generated = crypto.generateKeyPairSync("rsa", {
    modulusLength: 2048,
    publicKeyEncoding: { type: "spki", format: "pem" },
    privateKeyEncoding: { type: "pkcs8", format: "pem" },
  });

  fs.writeFileSync(PRIVATE_KEY_PATH, generated.privateKey, "utf-8");
  fs.writeFileSync(PUBLIC_KEY_PATH, generated.publicKey, "utf-8");
  keyPair = generated;
  return keyPair;
}

function canonicalPayload(credential) {
  return JSON.stringify({
    member_id: credential.member_id,
    name: credential.name,
    role: credential.role,
    checks: credential.checks,
    timestamp: credential.timestamp,
    issuer: credential.issuer,
    algorithm: credential.algorithm,
  });
}

function issueVerifiableCredential({ member_id, name, role, checks }) {
  const { privateKey, publicKey } = ensureKeyPair();
  const credential = {
    member_id,
    name,
    role,
    checks: {
      id_verified: Boolean(checks?.id_verified),
      address_verified: Boolean(checks?.address_verified),
      income_verified: Boolean(checks?.income_verified),
      age_over_18: checks?.age_over_18 !== false,
    },
    timestamp: new Date().toISOString(),
    issuer: "FinChain-Forge-2K26-Identity-Authority",
    algorithm: "RSA-2048-SHA256",
  };

  const signer = crypto.createSign("SHA256");
  signer.update(canonicalPayload(credential));
  signer.end();
  const rsaSignature = signer.sign(privateKey, "base64");

  return {
    ...credential,
    rsaSignature,
    publicKeyFingerprint: crypto
      .createHash("sha256")
      .update(publicKey)
      .digest("hex")
      .slice(0, 16),
  };
}

function verifyVerifiableCredential(credentialInput) {
  try {
    if (!credentialInput || typeof credentialInput !== "object") {
      return { valid: false, reason: "Invalid credential JSON object" };
    }
    const required = ["member_id", "name", "role", "checks", "timestamp", "rsaSignature"];
    for (const field of required) {
      if (credentialInput[field] === undefined || credentialInput[field] === null) {
        return { valid: false, reason: `Missing required field: ${field}` };
      }
    }

    const { publicKey } = ensureKeyPair();
    const normalized = {
      member_id: credentialInput.member_id,
      name: credentialInput.name,
      role: credentialInput.role,
      checks: credentialInput.checks,
      timestamp: credentialInput.timestamp,
      issuer: credentialInput.issuer || "FinChain-Forge-2K26-Identity-Authority",
      algorithm: credentialInput.algorithm || "RSA-2048-SHA256",
    };

    const verifier = crypto.createVerify("SHA256");
    verifier.update(canonicalPayload(normalized));
    verifier.end();

    const valid = verifier.verify(publicKey, credentialInput.rsaSignature, "base64");
    return {
      valid,
      reason: valid
        ? "RSA-2048 SHA-256 signature verified against FinChain Identity Authority public key."
        : "RSA signature mismatch — credential has been tampered with or forged.",
      issuer: normalized.issuer,
      member_id: normalized.member_id,
      timestamp: normalized.timestamp,
    };
  } catch (err) {
    return { valid: false, reason: `Verification failed: ${err.message}` };
  }
}

function getPublicKeyInfo() {
  const { publicKey } = ensureKeyPair();
  return {
    algorithm: "RSA-2048-SHA256",
    issuer: "FinChain-Forge-2K26-Identity-Authority",
    fingerprint: crypto
      .createHash("sha256")
      .update(publicKey)
      .digest("hex")
      .slice(0, 16),
    publicKeyPem: publicKey,
  };
}

module.exports = {
  ensureKeyPair,
  issueVerifiableCredential,
  verifyVerifiableCredential,
  getPublicKeyInfo,
};
