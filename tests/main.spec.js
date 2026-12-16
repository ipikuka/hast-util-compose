import assert from "node:assert/strict";
import test from "node:test";

test("hast-util-compose", async function (t) {
  await t.test("should expose three public apis", async function () {
    assert.deepEqual(Object.keys(await import("../src/index.js")).sort(), [
      "cloneHast",
      "composeHast",
      "getSourceId",
    ]);
  });
});
