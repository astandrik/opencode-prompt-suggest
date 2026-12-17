const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const path = require("node:path");
const source = fs.readFileSync(path.join(__dirname, "..", "gui", "init.js"), "utf8");
function signal() {
  const listeners = [];
  return {
    Connect: (fn) => listeners.push(fn),
    fire: (data) => listeners.forEach((fn) => fn(data)),
    Fire() {},
  };
}
function fixture(autoSuggest = true) {
  let time = 0,
    queue = [],
    events = {},
    commands = {};
  const f = {
    session: {
      id: "a",
      serverId: "local",
      busy: false,
      status: "idle",
      providerId: "test",
      modelId: "small",
    },
    options: { enabled: true, autoSuggest, model: "auto" },
    calls: 0,
    text: "",
    ghost: "",
    latest: "msg_1",
    outcome: "succeeded",
  };
  const task = {
    delay: (d, fn) => {
      const t = { time: time + d, fn };
      queue.push(t);
      return t;
    },
    spawn: (fn) => task.delay(0, fn),
    defer: (fn) => task.delay(0, fn),
    cancel: (t) => (queue = queue.filter((x) => x !== t)),
  };
  const s = {
    Sessions: { Routed: () => f.session, Changed: signal(), RoutedChanged: signal() },
    Timeline: { Changed: signal(), Turns: () => f.turns || [] },
    Composer: {
      Active: () => true,
      Quotable: () => true,
      Focused: () => true,
      Composing: () => false,
      Text: () => f.text,
      Model: () => null,
      Picker: () => null,
      TextChanged: signal(),
      FocusChanged: signal(),
      PickerChanged: signal(),
      ClearGhostText: () => {
        f.ghost = "";
      },
      SetGhostText: (t) => {
        f.ghost = t;
      },
    },
    Store: {
      Value: () => ({
        Get: () => f.options,
        Set: (p) => {
          f.options = p;
        },
        Changed: signal(),
      }),
    },
    Dialog: { AnyOpen: () => false },
    Toast: { Error: () => assert.fail("unexpected toast") },
    Models: { List: () => [] },
    Server: {
      IsLive: () => true,
      CanWrite: () => true,
      EncodeUri: (x) => x,
      Connected: signal(),
      OnEvent: (name) => (events[name] = signal()),
      RequestAsync: async (method, url) => {
        if (method === "GET")
          return {
            ok: true,
            json: {
              data: [
                { type: "idle", id: "idle" + f.latest, outcome: f.outcome },
                { type: "assistant", id: f.latest, content: [{ type: "text", text: "A reply" }] },
              ],
            },
          };
        f.calls++;
        return { ok: true, json: { data: { text: "test suggestion" } } };
      },
    },
  };
  const ctx = {
    GetService: (name) => s[name],
    CreateSignal: signal,
    AddCommand: (c) => (commands[c.id] = c),
    FocusChanged: signal(),
    AddSettingsPage: () => {},
    Disposing: signal(),
  };
  const mod = {};
  vm.runInNewContext(source, { module: mod, task, require: () => ({ defineWindow: (fn) => fn }) });
  mod.exports(ctx);
  f.event = (name, id = f.session.id) => {
    for (const [prefix, sig] of Object.entries(events))
      if (name.startsWith(prefix))
        sig.fire({ type: name, data: { sessionID: id }, serverId: "local" });
  };
  f.route = (id) => {
    f.session = { ...f.session, id };
    s.Sessions.RoutedChanged.fire(f.session);
  };
  f.busy = (busy) => {
    f.session = { ...f.session, busy, status: busy ? "busy" : "idle" };
    s.Sessions.Changed.fire(f.session);
  };
  f.type = (t) => {
    f.text = t;
    s.Composer.TextChanged.fire(t);
  };
  f.tick = async (d) => {
    let end = time + d;
    while (true) {
      queue.sort((a, b) => a.time - b.time);
      if (!queue[0] || queue[0].time > end) break;
      const t = queue.shift();
      time = t.time;
      await t.fn();
    }
    time = end;
  };
  f.s = s;
  f.commands = commands;
  return f;
}
test("finish while desktop still busy", async () => {
  const f = fixture();
  f.busy(true);
  f.event("session.execution.succeeded");
  await f.tick(1.2);
  assert.equal(f.calls, 0);
  f.busy(false);
  await f.tick(3);
  assert.equal(f.ghost, "test suggestion");
  assert.equal(f.calls, 1);
});
test("background completion picked up on return", async () => {
  const f = fixture();
  f.route("b");
  f.event("session.execution.succeeded", "a");
  await f.tick(2);
  assert.equal(f.calls, 0);
  f.route("a");
  await f.tick(2);
  assert.equal(f.calls, 1);
  assert.equal(f.ghost, "test suggestion");
});
test("state fallback when SSE did not reach the GUI", async () => {
  const f = fixture();
  f.busy(true);
  f.busy(false);
  await f.tick(2);
  assert.equal(f.calls, 1);
});
test("idle fallback skips interrupted or failed turns", async () => {
  for (const outcome of ["failed", "interrupted"]) {
    const f = fixture();
    f.outcome = outcome;
    f.busy(true);
    f.busy(false);
    f.event("session.idle");
    await f.tick(3);
    assert.equal(f.calls, 0);
    assert.equal(f.ghost, "");
  }
});
test("duplicate events and focus changes do not replace a suggestion", async () => {
  const f = fixture();
  f.event("session.execution.succeeded");
  await f.tick(2);
  f.event("session.idle");
  f.route("a");
  await f.tick(2);
  assert.equal(f.calls, 1);
  assert.equal(f.ghost, "test suggestion");
});
test("draft cancels; no second call for accepted or dismissed turn", async () => {
  const f = fixture();
  f.event("session.execution.succeeded");
  f.type("draft");
  await f.tick(2);
  assert.equal(f.calls, 0);
  f.type("");
  f.event("session.execution.succeeded");
  await f.tick(1);
  f.commands.dismiss.run();
  f.event("session.idle");
  await f.tick(1);
  assert.equal(f.calls, 1);
  assert.equal(f.ghost, "");
});
test("saved manual mode survives plugin load", async () => {
  const f = fixture(false);
  f.event("session.execution.succeeded");
  f.busy(true);
  f.busy(false);
  await f.tick(2);
  assert.equal(f.calls, 0);
  f.commands.suggest.run();
  await f.tick(2);
  assert.equal(f.calls, 1);
});
test("context includes only visible text since compaction and stays bounded", () => {
  const scope = { module: {}, require: () => ({ defineWindow: (fn) => fn }) };
  vm.runInNewContext(source, scope);
  const text = scope.makePrompt([
    {
      type: "assistant",
      content: [
        { type: "text", text: "answer" },
        { type: "tool", text: "hidden" },
        { type: "reasoning", text: "hidden" },
      ],
    },
    { type: "user", text: "question" },
    { type: "compaction", status: "completed" },
    { type: "user", text: "older" },
  ]);
  assert.match(text, /question[\s\S]+answer/);
  assert.doesNotMatch(text, /older|hidden/);
  const messages = Array.from({ length: 200 }, (_, i) => ({ type: "user", text: `item-${i}` }));
  const body = (items) =>
    scope.makePrompt(items).split("Recent conversation:\n")[1].split("\n\nNext user prompt:")[0];
  assert.equal(body(messages).split("User: ").length - 1, 32);
  assert(body(messages.map(() => ({ type: "user", text: "x".repeat(15000) }))).length <= 60000);
  assert.equal(scope.cleanSuggestion("NONE"), "");
  assert.equal(scope.cleanSuggestion("a".repeat(2001)), "");
});
