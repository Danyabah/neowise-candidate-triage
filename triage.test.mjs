import assert from "node:assert/strict";
import { once } from "node:events";
import { after, before, test } from "node:test";
import { server } from "./server.mjs";

let url;
before(async () => {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  url = `http://127.0.0.1:${server.address().port}/api/triage`;
});
after(() => new Promise((resolve) => server.close(resolve)));

async function post(body) {
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body,
  });
  return [response.status, await response.json()];
}

for (const body of ["", "{", "null", "[]", "{}", '{"text":null}', '{"text":1}', '{"text":""}', '{"text":"  "}']) {
  test(`invalid input: ${JSON.stringify(body)}`, async () => {
    assert.deepEqual(await post(body), [400, { status: "invalid_input" }]);
  });
}

for (const [text, topic] of [["Когда доставка?", "delivery"], ["Какая цена?", "pricing"], ["Здравствуйте", "other"]]) {
  test(`ready: ${topic}`, async () => {
    const [status, data] = await post(JSON.stringify({ text }));
    assert.equal(status, 200);
    assert.equal(data.status, "ready");
    assert.equal(data.topic, topic);
    assert.equal(typeof data.draft, "string");
    assert.ok(data.draft.trim());
  });
}

for (const text of ["[error]", "[bad-json]", "[bad-topic]", "[empty-draft]", "[timeout]"]) {
  test(`manual review: ${text}`, async () => {
    const start = performance.now();
    assert.deepEqual(await post(JSON.stringify({ text })), [
      200, { status: "manual_review", topic: null, draft: null },
    ]);
    if (text === "[timeout]") {
      // Allow HTTP and scheduler overhead while staying below the mock's 1200 ms delay.
      assert.ok(performance.now() - start < 900, "The API waited too long for the provider");
    }
  });
}
