const fs = require("node:fs");
const http = require("node:http");
const https = require("node:https");
const net = require("node:net");
const { randomBytes, scryptSync, timingSafeEqual } = require("node:crypto");

const host = process.env.BINGO_HTTPS_BIND_HOST || "127.0.0.1";
const port = Number(process.env.BINGO_HTTPS_PORT || 18767);
const origin = process.env.BINGO_HTTPS_ORIGIN;
const subnet = process.env.BINGO_HTTPS_SUBNET;
const certPath = process.env.BINGO_TLS_CERT;
const keyPath = process.env.BINGO_TLS_KEY;
const authPath = process.env.BINGO_AUTH_FILE;
const upstreamPort = Number(process.env.BINGO_ADMIN_PORT || 18766);
if (net.isIP(host) !== 4 || !Number.isInteger(port) || port < 1024 || port > 65535 ||
    !Number.isInteger(upstreamPort) || upstreamPort < 1 || upstreamPort > 65535 ||
    !origin || origin !== `https://${host}:${port}` || !certPath || !keyPath || !authPath) {
  throw new Error("Invalid secure Bingo admin configuration");
}
const match = subnet?.match(/^(\d{1,3}(?:\.\d{1,3}){3})\/(\d{1,2})$/);
if (!match || net.isIP(match[1]) !== 4 || Number(match[2]) > 32) {
  throw new Error("BINGO_HTTPS_SUBNET must be an IPv4 CIDR");
}
const allowedSources = new net.BlockList();
allowedSources.addSubnet(match[1], Number(match[2]), "ipv4");
const cert = fs.readFileSync(certPath);
const key = fs.readFileSync(keyPath);
const auth = JSON.parse(fs.readFileSync(authPath, "utf8"));
if (auth.version !== 1 || auth.algorithm !== "scrypt" ||
    !/^[a-f0-9]{32}$/.test(auth.salt) || !/^[a-f0-9]{128}$/.test(auth.hash)) {
  throw new Error("Invalid Bingo auth verifier");
}
const expectedHash = Buffer.from(auth.hash, "hex");
const sessions = new Map();
const loginTokens = new Map();
const failures = new Map();
const sessionMs = 8 * 60 * 60_000;
const headers = {
  "Cache-Control": "no-store",
  "Content-Security-Policy": "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY"
};

function send(res, status, body = "", type = "text/plain; charset=utf-8", extra = {}) {
  res.writeHead(status, { ...headers, "Content-Type": type, ...extra });
  res.end(body);
}

function redirect(res, location, cookie) {
  send(res, 303, "", undefined, { Location: location, ...(cookie ? { "Set-Cookie": cookie } : {}) });
}

function loginHtml(token) {
  return `<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>Bingo admin sign in</title><style>body{font:1rem system-ui;background:#111827;color:#fff;max-width:28rem;margin:12vh auto;padding:1rem}label,input,button{display:block;width:100%;box-sizing:border-box;margin:.8rem 0}input,button{font:inherit;padding:.8rem;border-radius:.4rem}button{background:#3b82f6;color:#fff;border:0}</style></head><body><h1>Bingo Admin</h1><p>Sign in to call numbers.</p><form method="post" action="/login"><input type="hidden" name="token" value="${token}"><label for="password">Passphrase</label><input id="password" name="password" type="password" autocomplete="current-password" required><button type="submit">Sign in</button></form></body></html>`;
}

function sessionToken(req) {
  return /(?:^|;\s*)__Host-bingo_admin=([a-f0-9]{64})(?:;|$)/.exec(req.headers.cookie || "")?.[1];
}

function currentSession(req) {
  const token = sessionToken(req);
  const session = token && sessions.get(token);
  if (!session) return null;
  if (session.expiresAt <= Date.now()) {
    sessions.delete(token);
    return null;
  }
  return session;
}

async function bodyText(req) {
  const chunks = [];
  let length = 0;
  for await (const chunk of req) {
    length += chunk.length;
    if (length > 4096) throw new Error("Request too large");
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString("utf8");
}

function proxy(req, res) {
  const upstream = http.request({
    hostname: "127.0.0.1",
    port: upstreamPort,
    method: req.method,
    path: req.url,
    headers: { ...req.headers, host: `127.0.0.1:${upstreamPort}`, cookie: "" }
  }, (upstreamResponse) => {
    res.writeHead(upstreamResponse.statusCode || 502, { ...headers, ...upstreamResponse.headers });
    upstreamResponse.pipe(res);
  });
  upstream.on("error", () => send(res, 502, "Bingo admin unavailable"));
  req.pipe(upstream);
}

https.createServer({ cert, key, minVersion: "TLSv1.2" }, async (req, res) => {
  if (!allowedSources.check(req.socket.remoteAddress || "", "ipv4")) {
    req.socket.destroy();
    return;
  }
  if (req.headers.host !== new URL(origin).host) return send(res, 421, "Wrong host");
  let path;
  try { path = new URL(req.url, origin).pathname; }
  catch { return send(res, 400, "Bad request"); }
  if (path === "/healthz" && req.method === "GET") return send(res, 200, '{"serving":true}', "application/json; charset=utf-8");
  if (path === "/login" && req.method === "GET") {
    for (const [value, expires] of loginTokens) if (expires <= Date.now()) loginTokens.delete(value);
    if (loginTokens.size >= 1000) loginTokens.delete(loginTokens.keys().next().value);
    const token = randomBytes(32).toString("hex");
    loginTokens.set(token, Date.now() + 10 * 60_000);
    return send(res, 200, loginHtml(token), "text/html; charset=utf-8");
  }
  if (path === "/login" && req.method === "POST") {
    if ((req.headers.origin && req.headers.origin !== origin && req.headers.origin !== "null") ||
        !req.headers["content-type"]?.startsWith("application/x-www-form-urlencoded")) {
      return send(res, 403, "Sign in rejected");
    }
    const ip = req.socket.remoteAddress || "";
    const record = failures.get(ip) || { count: 0, until: 0 };
    if (record.until > Date.now()) return send(res, 429, "Try again later");
    let form;
    try { form = new URLSearchParams(await bodyText(req)); }
    catch { return send(res, 413, "Request too large"); }
    const formToken = form.get("token") || "";
    if (!/^[a-f0-9]{64}$/.test(formToken) || (loginTokens.get(formToken) || 0) <= Date.now()) {
      return send(res, 403, "Sign in rejected");
    }
    const actual = scryptSync(form.get("password") || "", Buffer.from(auth.salt, "hex"), 64,
      { N: 16384, r: 8, p: 1 });
    if (!timingSafeEqual(actual, expectedHash)) {
      record.count += 1;
      if (record.count >= 5) { record.count = 0; record.until = Date.now() + 10 * 60_000; }
      failures.set(ip, record);
      return send(res, 401, "Sign in failed");
    }
    failures.delete(ip);
    loginTokens.delete(formToken);
    const token = randomBytes(32).toString("hex");
    sessions.set(token, { expiresAt: Date.now() + sessionMs });
    return redirect(res, "/admin", `__Host-bingo_admin=${token}; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=28800`);
  }

  const session = currentSession(req);
  if (!session) return redirect(res, "/login");
  if (path === "/logout" && req.method === "POST") {
    if (req.headers.origin !== origin) return send(res, 403, "Invalid origin");
    sessions.delete(sessionToken(req));
    return redirect(res, "/login", "__Host-bingo_admin=; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=0");
  }
  if (req.method === "POST" && req.headers.origin !== origin) return send(res, 403, "Invalid origin");
  if (req.method !== "GET" && req.method !== "HEAD" && req.method !== "POST") return send(res, 405, "Method not allowed");
  if (!new Set(["/admin", "/admin.html", "/admin.js", "/styles.css", "/bingo-audio.js", "/socket.io/socket.io.js"]).has(path) &&
      !path.startsWith("/socket.io/")) return send(res, 404, "Not found");
  if (req.method === "POST" && !path.startsWith("/socket.io/")) return send(res, 405, "Method not allowed");
  proxy(req, res);
}).listen(port, host, () => {
  console.log(`Authenticated Bingo admin listening on ${host}:${port}`);
});
