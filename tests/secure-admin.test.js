const assert = require("node:assert/strict");
const { spawn, spawnSync } = require("node:child_process");
const { randomBytes, scryptSync } = require("node:crypto");
const fs = require("node:fs");
const http = require("node:http");
const https = require("node:https");
const net = require("node:net");
const os = require("node:os");
const path = require("node:path");
const { test } = require("node:test");

async function freePort() {
  const server = net.createServer();
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = server.address().port;
  await new Promise((resolve) => server.close(resolve));
  return port;
}

function request(port, cert, route, options = {}) {
  return new Promise((resolve, reject) => {
    const req = https.request({
      hostname: "127.0.0.1", port, path: route,
      method: options.method || "GET", ca: cert,
      headers: options.headers || {}
    }, (res) => {
      const chunks = [];
      res.on("data", (chunk) => chunks.push(chunk));
      res.on("end", () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks).toString() }));
    });
    req.on("error", reject);
    req.end(options.body || "");
  });
}

test("church HTTPS admin requires sign-in and checks Socket.IO POST origin", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "bingo-secure-test-"));
  const certPath = path.join(dir, "tls.crt");
  const keyPath = path.join(dir, "tls.key");
  const authPath = path.join(dir, "auth.json");
  const passphrase = "synthetic-bingo-passphrase-for-testing";
  const salt = randomBytes(16);
  const certResult = spawnSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes",
    "-keyout", keyPath, "-out", certPath, "-days", "1", "-subj", "/CN=127.0.0.1",
    "-addext", "subjectAltName=IP:127.0.0.1"], { stdio: "ignore" });
  assert.equal(certResult.status, 0);
  fs.writeFileSync(authPath, JSON.stringify({ version: 1, algorithm: "scrypt", salt: salt.toString("hex"),
    hash: scryptSync(passphrase, salt, 64, { N: 16384, r: 8, p: 1 }).toString("hex") }));
  const cert = fs.readFileSync(certPath);
  const port = await freePort();
  const upstreamPort = await freePort();
  let proxiedPosts = 0;
  const upstream = http.createServer((req, res) => {
    if (req.method === "POST") proxiedPosts += 1;
    res.writeHead(200, { "Content-Type": "text/plain" });
    res.end(`proxied ${req.url}`);
  });
  await new Promise((resolve) => upstream.listen(upstreamPort, "127.0.0.1", resolve));
  const origin = `https://127.0.0.1:${port}`;
  const child = spawn(process.execPath, [path.join(__dirname, "../secure-admin.js")], {
    env: { ...process.env, BINGO_HTTPS_BIND_HOST: "127.0.0.1", BINGO_HTTPS_PORT: String(port),
      BINGO_HTTPS_ORIGIN: origin, BINGO_HTTPS_SUBNET: "127.0.0.0/8",
      BINGO_ADMIN_PORT: String(upstreamPort), BINGO_TLS_CERT: certPath,
      BINGO_TLS_KEY: keyPath, BINGO_AUTH_FILE: authPath }, stdio: "ignore"
  });
  try {
    let ready = false;
    for (let attempt = 0; attempt < 60; attempt += 1) {
      try { ready = (await request(port, cert, "/healthz")).status === 200; if (ready) break; }
      catch { await new Promise((resolve) => setTimeout(resolve, 50)); }
    }
    assert.equal(ready, true);
    const anonymous = await request(port, cert, "/admin");
    assert.equal(anonymous.status, 303);
    assert.equal(anonymous.headers.location, "/login");
    const loginPage = await request(port, cert, "/login");
    const token = /name="token" value="([a-f0-9]{64})"/.exec(loginPage.body)?.[1];
    assert.ok(token);
    const form = (password, formToken = token) => new URLSearchParams({ password, token: formToken }).toString();
    const loginHeaders = { "Content-Type": "application/x-www-form-urlencoded", Origin: origin };
    assert.equal((await request(port, cert, "/login", { method: "POST", headers: loginHeaders, body: form(passphrase, "bad") })).status, 403);
    assert.equal((await request(port, cert, "/login", { method: "POST", headers: loginHeaders, body: form("wrong") })).status, 401);
    const signedIn = await request(port, cert, "/login", { method: "POST", headers: { ...loginHeaders, Origin: "null" }, body: form(passphrase) });
    assert.equal(signedIn.status, 303);
    const cookie = signedIn.headers["set-cookie"][0].split(";")[0];
    assert.match(cookie, /^__Host-bingo_admin=/);
    assert.equal((await request(port, cert, "/admin", { headers: { Cookie: cookie } })).status, 200);
    assert.equal((await request(port, cert, "/socket.io/?EIO=4&transport=polling", { method: "POST", headers: { Cookie: cookie, Origin: "https://wrong.example" }, body: "42[]" })).status, 403);
    assert.equal(proxiedPosts, 0);
    assert.equal((await request(port, cert, "/socket.io/?EIO=4&transport=polling", { method: "POST", headers: { Cookie: cookie, Origin: origin }, body: "42[]" })).status, 200);
    assert.equal(proxiedPosts, 1);
    assert.equal((await request(port, cert, "/logout", { method: "POST", headers: { Cookie: cookie, Origin: origin } })).status, 303);
    assert.equal((await request(port, cert, "/admin", { headers: { Cookie: cookie } })).status, 303);
  } finally {
    child.kill();
    await new Promise((resolve) => upstream.close(resolve));
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("signed-in HTTPS polling can call a Bingo number", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "bingo-https-game-"));
  const certPath = path.join(dir, "tls.crt");
  const keyPath = path.join(dir, "tls.key");
  const authPath = path.join(dir, "auth.json");
  const stateDir = path.join(dir, "state");
  const passphrase = "synthetic-bingo-integration-passphrase";
  const salt = randomBytes(16);
  assert.equal(spawnSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes",
    "-keyout", keyPath, "-out", certPath, "-days", "1", "-subj", "/CN=127.0.0.1",
    "-addext", "subjectAltName=IP:127.0.0.1"], { stdio: "ignore" }).status, 0);
  fs.writeFileSync(authPath, JSON.stringify({ version: 1, algorithm: "scrypt", salt: salt.toString("hex"),
    hash: scryptSync(passphrase, salt, 64, { N: 16384, r: 8, p: 1 }).toString("hex") }));
  const cert = fs.readFileSync(certPath);
  const displayPort = await freePort();
  const adminPort = await freePort();
  const httpsPort = await freePort();
  const origin = `https://127.0.0.1:${httpsPort}`;
  const bingo = spawn(process.execPath, [path.join(__dirname, "../server.js")], {
    env: { ...process.env, BINGO_SPLIT_MODE: "1", BINGO_DISPLAY_HOST: "127.0.0.1",
      BINGO_DISPLAY_SUBNET: "127.0.0.0/8", BINGO_DISPLAY_PORT: String(displayPort),
      BINGO_ADMIN_PORT: String(adminPort), BINGO_DATA_DIR: stateDir }, stdio: "ignore"
  });
  const secure = spawn(process.execPath, [path.join(__dirname, "../secure-admin.js")], {
    env: { ...process.env, BINGO_HTTPS_BIND_HOST: "127.0.0.1", BINGO_HTTPS_PORT: String(httpsPort),
      BINGO_HTTPS_ORIGIN: origin, BINGO_HTTPS_SUBNET: "127.0.0.0/8",
      BINGO_ADMIN_PORT: String(adminPort), BINGO_TLS_CERT: certPath,
      BINGO_TLS_KEY: keyPath, BINGO_AUTH_FILE: authPath }, stdio: "ignore"
  });
  try {
    let ready = false;
    for (let attempt = 0; attempt < 60; attempt += 1) {
      try { ready = (await request(httpsPort, cert, "/healthz")).status === 200; if (ready) break; }
      catch { await new Promise((resolve) => setTimeout(resolve, 50)); }
    }
    assert.equal(ready, true);
    const loginPage = await request(httpsPort, cert, "/login");
    const token = /name="token" value="([a-f0-9]{64})"/.exec(loginPage.body)?.[1];
    const signedIn = await request(httpsPort, cert, "/login", { method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded", Origin: origin },
      body: new URLSearchParams({ password: passphrase, token }).toString() });
    assert.equal(signedIn.status, 303);
    const cookie = signedIn.headers["set-cookie"][0].split(";")[0];
    const pollingPath = "/socket.io/?EIO=4&transport=polling";
    const openPacket = await request(httpsPort, cert, pollingPath, { headers: { Cookie: cookie } });
    assert.equal(openPacket.status, 200);
    const sid = JSON.parse(openPacket.body.slice(1)).sid;
    const sessionPath = `${pollingPath}&sid=${sid}`;
    const post = (body) => request(httpsPort, cert, sessionPath, { method: "POST",
      headers: { Cookie: cookie, Origin: origin, "Content-Type": "text/plain;charset=UTF-8" }, body });
    assert.equal((await post("40")).status, 200);
    const firstState = await request(httpsPort, cert, sessionPath, { headers: { Cookie: cookie } });
    assert.match(firstState.body, /state:update/);
    assert.equal((await post('42["number:call","B7"]')).status, 200);
    const updated = await request(httpsPort, cert, sessionPath, { headers: { Cookie: cookie } });
    assert.match(updated.body, /B7/);
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(stateDir, "game-state.json"))).calledNumbers, ["B7"]);
  } finally {
    bingo.kill();
    secure.kill();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
