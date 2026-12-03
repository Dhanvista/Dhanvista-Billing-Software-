"use strict";

const crypto = require("node:crypto");
const { initializeApp } = require("firebase-admin/app");
const { getAuth } = require("firebase-admin/auth");
const { getFirestore, Timestamp } = require("firebase-admin/firestore");
const { defineSecret } = require("firebase-functions/params");
const { onRequest } = require("firebase-functions/v2/https");
const logger = require("firebase-functions/logger");

initializeApp();

const adminPassword = defineSecret("ADMIN_PASSWORD");
const db = getFirestore();
const REGION = "us-central1";
const SESSION_MS = 4 * 60 * 60 * 1000;
const RATE_WINDOW_MS = 5 * 60 * 1000;
const RATE_LIMIT = 5;
const ALLOWED_ORIGINS = [
  "https://software-dff38.web.app",
  "https://software-dff38.firebaseapp.com",
  "null"
];

function json(res, status, data) {
  res.status(status).set("Content-Type", "application/json; charset=utf-8").send(data);
}

function digest(value) {
  return crypto.createHash("sha256").update(value).digest("hex");
}

function readToken(req) {
  const authorization = req.get("authorization") || "";
  const bearer = authorization.startsWith("Bearer ") ? authorization.slice(7).trim() : "";
  const bodyToken = req.body && typeof req.body.token === "string" ? req.body.token : "";
  return bearer || bodyToken;
}

async function findSession(req) {
  const token = readToken(req);
  if (!token) return null;
  const ref = db.collection("adminSessions").doc(digest(token));
  const session = await ref.get();
  if (!session.exists) return null;
  const expiresAt = session.get("expiresAt");
  if (!expiresAt || expiresAt.toMillis() <= Date.now()) {
    await ref.delete();
    return null;
  }
  return { ref: ref, token: token };
}

async function withinLoginLimit(req) {
  const clientIp = req.ip || "unknown";
  const ref = db.collection("adminLoginRateLimits").doc(digest(clientIp));
  return db.runTransaction(async function (transaction) {
    const snapshot = await transaction.get(ref);
    const now = Date.now();
    const resetAt = snapshot.exists && snapshot.get("resetAt")
      ? snapshot.get("resetAt").toMillis()
      : 0;
    const count = resetAt > now ? snapshot.get("count") || 0 : 0;
    if (count >= RATE_LIMIT) return false;
    transaction.set(ref, {
      count: count + 1,
      resetAt: Timestamp.fromMillis(resetAt > now ? resetAt : now + RATE_WINDOW_MS)
    });
    return true;
  });
}

exports.adminLogin = onRequest(
  { region: REGION, cors: ALLOWED_ORIGINS, secrets: [adminPassword] },
  async function (req, res) {
    if (req.method !== "POST") return json(res, 405, { detail: "POST required" });
    const configuredPassword = adminPassword.value();
    if (!configuredPassword) return json(res, 503, { detail: "Admin password is not configured." });
    const suppliedPassword = req.body && typeof req.body.password === "string"
      ? req.body.password
      : "";

    try {
      if (!await withinLoginLimit(req)) {
        return json(res, 429, { detail: "Too many login attempts. Try again later." });
      }
      const supplied = Buffer.from(suppliedPassword);
      const expected = Buffer.from(configuredPassword);
      if (supplied.length !== expected.length || !crypto.timingSafeEqual(supplied, expected)) {
        return json(res, 401, { detail: "Incorrect password" });
      }
      await db.collection("adminLoginRateLimits").doc(digest(req.ip || "unknown")).delete();
      const token = crypto.randomBytes(32).toString("hex");
      await db.collection("adminSessions").doc(digest(token)).set({
        expiresAt: Timestamp.fromMillis(Date.now() + SESSION_MS),
        createdAt: Timestamp.now()
      });
      return json(res, 200, { token: token });
    } catch (error) {
      logger.error("Admin login failed", error);
      return json(res, 500, { detail: "Admin login service failed." });
    }
  }
);

exports.adminSession = onRequest({ region: REGION, cors: ALLOWED_ORIGINS }, async function (req, res) {
  if (req.method !== "POST") return json(res, 405, { detail: "POST required" });
  try {
    const session = await findSession(req);
    return session
      ? json(res, 200, { authenticated: true })
      : json(res, 401, { detail: "Admin session expired. Sign in again." });
  } catch (error) {
    logger.error("Admin session check failed", error);
    return json(res, 500, { detail: "Admin session check failed." });
  }
});

exports.adminUsers = onRequest({ region: REGION, cors: ALLOWED_ORIGINS }, async function (req, res) {
  if (req.method !== "POST") return json(res, 405, { detail: "POST required" });
  try {
    if (!await findSession(req)) return json(res, 401, { detail: "Admin session expired. Sign in again." });
    const users = [];
    let pageToken;
    do {
      const page = await getAuth().listUsers(1000, pageToken);
      const profiles = page.users.length
        ? await db.getAll(...page.users.map(function (user) {
            return db.collection("users").doc(user.uid);
          }))
        : [];
      page.users.forEach(function (account, index) {
        const profile = profiles[index].exists ? profiles[index].data() : {};
        const createdAt = profile.createdAt && typeof profile.createdAt.toDate === "function"
          ? profile.createdAt.toDate().toISOString()
          : account.metadata.creationTime || "";
        users.push({
          uid: account.uid,
          name: profile.name || account.displayName || "",
          business: profile.business || "",
          email: profile.email || account.email || "",
          phone: profile.phone || account.phoneNumber || "",
          createdAt: createdAt
        });
      });
      pageToken = page.pageToken;
    } while (pageToken);
    return json(res, 200, { users: users });
  } catch (error) {
    logger.error("Firebase user list failed", error);
    return json(res, 500, { detail: "Could not read Firebase users." });
  }
});

exports.adminLogout = onRequest({ region: REGION, cors: ALLOWED_ORIGINS }, async function (req, res) {
  if (req.method !== "POST") return json(res, 405, { detail: "POST required" });
  try {
    const session = await findSession(req);
    if (session) await session.ref.delete();
    return json(res, 200, { signedOut: true });
  } catch (error) {
    logger.error("Admin logout failed", error);
    return json(res, 500, { detail: "Admin logout failed." });
  }
});
