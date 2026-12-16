import assert from "node:assert/strict";
import test from "node:test";
import { runInNewContext } from "node:vm";
import { fromHtml } from "hast-util-from-html";
import { clone, validateClone } from "../src/clone.js";
import { cloneHast, composeHast, getSourceId } from "../src/index.js";

/** @typedef {import('hast').Root} Root */
/** @typedef {import('hast').RootContent} RootContent */

/** @param {unknown} value @returns {Root} */
function withData(value) {
  return {
    type: "root",
    children: [],
    data: /** @type {import('hast').RootData} */ (/** @type {unknown} */ ({ value })),
  };
}

test("cloneHast", async function (t) {
  await t.test("should clone a complete HTML document", function () {
    const tree = fromHtml(
      "<!doctype html><html><head><title>Title</title></head><body><p>Text</p></body></html>",
    );
    const snapshot = cloneHast(tree);
    assert.deepEqual(snapshot, tree);
    assert.equal(snapshot.children[0].type, "doctype");
    assert.notEqual(snapshot.children[0], tree.children[0]);
    assert.notEqual(snapshot.children[1], tree.children[1]);
  });

  await t.test(
    "should detach nodes and preserve positions and shared circular data",
    function () {
      const shared = { value: 1, self: /** @type {unknown} */ (null) };
      shared.self = shared;
      /** @type {Root} */
      const tree = {
        type: "root",
        position: { start: { line: 1, column: 1 }, end: { line: 1, column: 2 } },
        data: /** @type {import('hast').RootData} */ (/** @type {unknown} */ ({ shared })),
        children: [
          {
            type: "element",
            tagName: "p",
            properties: {},
            children: [{ type: "text", value: "a" }],
            data: /** @type {import('hast').ElementData} */ (
              /** @type {unknown} */ ({ shared })
            ),
          },
        ],
      };
      const snapshot = cloneHast(tree);
      assert.deepEqual(snapshot, tree);
      assert.notEqual(snapshot.position, tree.position);

      const data = /** @type {{ shared: typeof shared }} */ (
        /** @type {unknown} */ (snapshot.data)
      ).shared;

      const childData = /** @type {{ shared: typeof shared }} */ (
        /** @type {unknown} */ (snapshot.children[0].data)
      );

      assert.equal(data.self, data);
      assert.equal(childData.shared, data);
      assert.notEqual(data, shared);
      data.value = 2;
      assert.equal(shared.value, 1);
      assert.deepEqual(cloneHast(tree), tree);
    },
  );

  await t.test(
    "should preserve MDX and custom extension nodes and supported native data",
    function () {
      const extension = {
        type: "mdxFlowExpression",
        value: "1",
        data: {
          estree: {
            type: "Program",
            body: [{ type: "ExpressionStatement", expression: { type: "Literal", value: 1 } }],
          },
        },
      };
      const data = {
        map: new Map([["key", { value: 1 }]]),
        set: new Set([1, 2]),
        view: new DataView(new ArrayBuffer(4)),
        bytes: new Uint8Array([1, 2]),
        date: new Date(0),
        pattern: /x/g,
      };
      const tree = withData(data);
      tree.children = /** @type {RootContent[]} */ (
        /** @type {unknown} */ ([extension, { type: "custom", children: [] }])
      );
      const snapshot = cloneHast(tree);
      assert.deepEqual(snapshot, tree);

      const copy = /** @type {{ value: typeof data }} */ (
        /** @type {unknown} */ (snapshot.data)
      ).value;

      assert.notEqual(copy.map.get("key"), data.map.get("key"));
      assert.notEqual(copy.bytes.buffer, data.bytes.buffer);
      assert.notEqual(copy.view.buffer, data.view.buffer);
      assert.notEqual(snapshot.children[0].data, extension.data);
    },
  );

  await t.test("should reject unsafe metadata and enforce per-clone limits", function () {
    const buffer = new SharedArrayBuffer(4);
    for (const value of [
      () => {},
      Symbol(),
      new WeakMap(),
      buffer,
      new Uint8Array(buffer),
      new DataView(buffer),
    ]) {
      assert.throws(() => cloneHast(withData(value)), /\[hast-util-compose\]/);
    }
    const accessor = {
      get value() {
        return assert.fail("getter invoked");
      },
    };
    assert.throws(() => cloneHast(withData(accessor)), /enumerable accessor/);
    /** @type {unknown} */
    let deep = {};
    for (let index = 0; index < 513; index++) deep = { child: deep };
    assert.throws(() => cloneHast(withData(deep)), /maximum nesting depth/);
    assert.throws(
      () => cloneHast(withData(new Uint8Array(1_000_001))),
      /maximum number of entries/,
    );
    assert.deepEqual(cloneHast(withData(1)), withData(1));
  });

  await t.test("should reject invalid roots and structural cycles", function () {
    const cyclic = {
      type: "element",
      tagName: "blockquote",
      properties: {},
      children: /** @type {unknown[]} */ ([]),
    };
    cyclic.children.push(cyclic);
    for (const value of [
      null,
      {},
      { type: "root", children: [null] },
      { type: "root", children: [cyclic] },
      { type: "root", children: [{ type: "root", children: [] }] },
    ]) {
      assert.throws(
        () => cloneHast(/** @type {Root} */ (/** @type {unknown} */ (value))),
        /\[hast-util-compose\]/,
      );
    }
  });

  await t.test("should not inherit source identities from a composed tree", function () {
    const result = composeHast(
      { type: "root", children: [{ type: "comment", value: "s" }] },
      {
        sources: {
          s: {
            type: "root",
            children: [{ type: "element", tagName: "hr", properties: {}, children: [] }],
          },
        },
        resolve: (node) => (node.type === "comment" ? node.value : undefined),
      },
    );
    const copy = cloneHast(result);
    assert.equal(getSourceId(result.children[0]), "s");
    assert.equal(getSourceId(copy.children[0]), undefined);
    assert.equal(getSourceId(copy), undefined);
    assert.deepEqual(copy, result);
  });

  await t.test("should account for a positive native post-clone difference only", function () {
    // Cross-realm collections are recognized by the local validator after native cloning.
    const value = /** @type {unknown} */ (runInNewContext("new Map([['a', 1], ['b', 2]])"));
    const entries = validateClone(value);
    assert.equal(entries, 0);
    /** @type {number[]} */
    const charges = [];
    const copy = clone(value, entries, (count) => charges.push(count));
    assert.deepEqual(
      copy,
      new Map([
        ["a", 1],
        ["b", 2],
      ]),
    );
    assert.deepEqual(charges, [4]);
    charges.length = 0;
    clone({ a: 1 }, undefined, (count) => charges.push(count));
    assert.deepEqual(charges, [1]);
    assert.deepEqual(clone(value), copy);
  });
});
