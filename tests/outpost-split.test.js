const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const net = require("node:net");
const { test } = require("node:test");

async function freePort() {
  const server = net.createServer();
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = server.address().port;
  await new Promise((resolve) => server.close(resolve));
  return port;
}

async function waitForHttp(url) {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    try {
      return await fetch(url);
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
  }
  throw new Error(`Server did not start: ${url}`);
}

async function connect(port) {
  const ws = new WebSocket(`ws://127.0.0.1:${port}/socket.io/?EIO=4&transport=websocket`);
  const states = [];
  const waiters = [];
  ws.addEventListener("message", (event) => {
    const message = String(event.data);
    if (message.startsWith("0")) ws.send("40");
    if (message.startsWith("2")) ws.send("3");
    if (!message.startsWith('42["state:update",')) return;
    const state = JSON.parse(message.slice(2))[1];
    states.push(state);
    for (const waiter of [...waiters]) {
      if (waiter.predicate(state)) {
        waiters.splice(waiters.indexOf(waiter), 1);
        waiter.resolve(state);
      }
    }
  });
  return {
    send(event, value) { ws.send(`42${JSON.stringify([event, value])}`); },
    waitState(predicate = () => true) {
      const found = states.find(predicate);
      if (found) return Promise.resolve(found);
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error("Timed out waiting for state")), 3000);
        waiters.push({ predicate, resolve: (state) => { clearTimeout(timer); resolve(state); } });
      });
    },
    close() { ws.close(); }
  };
}

test("Outpost display cannot change game; admin changes persist", async () => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "bingo-test-"));
  const displayPort = await freePort();
  const adminPort = await freePort();
  const env = {
    ...process.env,
    BINGO_SPLIT_MODE: "1",
    BINGO_DISPLAY_HOST: "127.0.0.1",
    BINGO_DISPLAY_SUBNET: "127.0.0.0/8",
    BINGO_DISPLAY_PORT: String(displayPort),
    BINGO_ADMIN_PORT: String(adminPort),
    BINGO_DATA_DIR: dataDir
  };
  let server;
  const start = async () => {
    server = spawn(process.execPath, [path.join(__dirname, "../server.js")], { env, stdio: "ignore" });
    await waitForHttp(`http://127.0.0.1:${displayPort}/display`);
  };
  try {
    await start();
    assert.equal((await fetch(`http://127.0.0.1:${displayPort}/admin`)).status, 404);
    assert.equal((await fetch(`http://127.0.0.1:${displayPort}/admin.html`)).status, 404);
    assert.equal((await fetch(`http://127.0.0.1:${displayPort}/admin.js`)).status, 404);
    assert.equal((await fetch(`http://127.0.0.1:${displayPort}/%61dmin.html`)).status, 404);
    assert.equal((await fetch(`http://127.0.0.1:${adminPort}/admin`)).status, 200);

    const display = await connect(displayPort);
    const admin = await connect(adminPort);
    await Promise.all([display.waitState(), admin.waitState()]);
    display.send("number:call", "B7");
    await new Promise((resolve) => setTimeout(resolve, 150));
    assert.equal(fs.existsSync(path.join(dataDir, "game-state.json")), false);

    admin.send("number:call", "B7");
    await display.waitState((state) => state.calledNumbers.includes("B7"));
    display.send("game:reset");
    await new Promise((resolve) => setTimeout(resolve, 150));
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dataDir, "game-state.json"))).calledNumbers, ["B7"]);
    display.close();
    admin.close();

    server.kill();
    await new Promise((resolve) => server.once("exit", resolve));
    await start();
    const restored = await connect(displayPort);
    assert.deepEqual((await restored.waitState()).calledNumbers, ["B7"]);
    restored.close();
  } finally {
    if (server && server.exitCode === null) server.kill();
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
});
