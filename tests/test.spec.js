import assert from "node:assert/strict";
import test from "node:test";
import { fromHtml } from "hast-util-from-html";
import { composeHast, getSourceId } from "../src/index.js";

/** @typedef {import('hast').Root} Root */
/** @typedef {import('hast').RootContent} RootContent */
/** @typedef {import('hast').Element} Element */
/** @typedef {import('hast').Text} Text */

/** @param {RootContent[]} children @returns {Root} */
function root(...children) {
  return { type: "root", children };
}
/** @param {string} value @returns {Element} */
function paragraph(value) {
  return { type: "element", tagName: "p", properties: {}, children: [{ type: "text", value }] };
}
/** @param {string} value @returns {import('hast').Comment} */
function include(value) {
  return { type: "comment", value };
}
/** @type {import('../src/index.js').Resolve} */
const resolve = (node) => (node.type === "comment" ? node.value : undefined);

test("composeHast", async function (t) {
  await t.test("should compose parsed HTML fragments", function () {
    const input = fromHtml("<h1>Article</h1><!-- intro --><h2>End</h2>", { fragment: true });
    const intro = fromHtml("<h2>Introduction</h2>", { fragment: true });
    const options = {
      sources: { intro },
      resolve: /** @type {import('../src/index.js').Resolve} */ (
        (node) =>
          node.type === "comment" && node.value.trim() === "intro" ? "intro" : undefined
      ),
    };
    const actual = composeHast(input, options);
    assert.deepEqual(actual.children.map(getSourceId), [undefined, "intro", undefined]);
    assert.deepEqual(
      actual.children.map((node) => node.type === "element" && node.tagName),
      ["h1", "h2", "h2"],
    );
    assert.deepEqual(input.children[1], {
      type: "comment",
      value: " intro ",
      position: input.children[1].position,
    });
    assert.deepEqual(actual.children[1], intro.children[0]);
    assert.notEqual(actual.children[1], intro.children[0]);
    assert.notEqual(actual.children[1].position, intro.children[0].position);
  });

  await t.test("should compose in occurrence order and track source identities", function () {
    const intro = root(paragraph("intro"), include("note"));
    const note = root(paragraph("note"));
    const input = root(
      paragraph("article"),
      include("intro"),
      include("note"),
      paragraph("end"),
    );
    const actual = composeHast(input, { sources: { note, intro }, resolve });
    assert.deepEqual(
      actual,
      root(
        paragraph("article"),
        paragraph("intro"),
        paragraph("note"),
        paragraph("note"),
        paragraph("end"),
      ),
    );
    assert.deepEqual(actual.children.map(getSourceId), [
      undefined,
      "intro",
      "note",
      "note",
      undefined,
    ]);
    assert.equal(getSourceId(actual), undefined);
    assert.equal(getSourceId(note.children[0]), undefined);
    assert.notEqual(actual.children[2], actual.children[3]);
    const copy = /** @type {Element} */ (actual.children[2]);
    const text = /** @type {Text} */ (copy.children[0]);
    assert.equal(getSourceId(text), "note");
    text.value = "changed";
    assert.deepEqual(actual.children[3], paragraph("note"));
    assert.deepEqual(note, root(paragraph("note")));
    assert.deepEqual(input.children[1], include("intro"));
    assert.equal(getSourceId(structuredClone(text)), undefined);
    assert.equal(getSourceId(text), "note");
  });

  await t.test("should preserve and detach HAST element properties", function () {
    /** @type {Element} */
    const element = {
      type: "element",
      tagName: "input",
      properties: { type: "checkbox", checked: true, className: ["a", "b"], tabIndex: 0 },
      children: [],
    };
    const source = root(element);
    const actual = composeHast(root(include("s"), include("s")), {
      sources: { s: source },
      resolve,
    });
    assert.deepEqual(actual, root(element, element));
    const first = /** @type {Element} */ (actual.children[0]);
    const second = /** @type {Element} */ (actual.children[1]);
    assert.notEqual(first.properties, element.properties);
    assert.notEqual(first.properties, second.properties);
    const className = /** @type {string[]} */ (first.properties.className);
    className.push("c");
    first.properties.checked = false;
    assert.deepEqual(second.properties, element.properties);
    assert.deepEqual(element.properties, {
      type: "checkbox",
      checked: true,
      className: ["a", "b"],
      tabIndex: 0,
    });
  });

  await t.test("should clone template content without traversing it", function () {
    const source = fromHtml("<template><!-- absent --><p>x</p></template>", { fragment: true });
    const actual = composeHast(root(include("s"), include("s")), {
      sources: { s: source },
      resolve,
      maxNodes: 3,
    });
    const original = /** @type {Element} */ (source.children[0]);
    const first = /** @type {Element} */ (actual.children[0]);
    const second = /** @type {Element} */ (actual.children[1]);
    assert.deepEqual(first, original);
    assert.deepEqual(second, original);
    assert.equal(getSourceId(first), "s");
    assert.equal(getSourceId(second), "s");
    assert.ok(first.content && second.content && original.content);
    assert.notEqual(first.content, original.content);
    assert.notEqual(first.content, second.content);
    assert.notEqual(first.content.children[0], second.content.children[0]);
    assert.equal(getSourceId(first.content), undefined);
    assert.equal(getSourceId(first.content.children[0]), undefined);
  });

  await t.test("should resolve original nodes in their owning source context", function () {
    const a = include("local");
    const b = include("local");
    const input = root(include("a"), include("b"));
    const actual = composeHast(input, {
      sources: { a: root(a), b: root(b), one: root(paragraph("1")), two: root(paragraph("2")) },
      resolve(node, sourceId) {
        if (node === a) {
          assert.equal(sourceId, "a");
          return "one";
        }
        if (node === b) {
          assert.equal(sourceId, "b");
          return "two";
        }
        if (node.type === "comment") {
          assert.equal(sourceId, undefined);
          return node.value;
        }
        return undefined;
      },
    });
    assert.deepEqual(actual, root(paragraph("1"), paragraph("2")));
    assert.deepEqual(actual.children.map(getSourceId), ["one", "two"]);
  });

  await t.test("should preserve skipped subtrees and their identities", function () {
    const nested = {
      type: /** @type {const} */ ("element"),
      tagName: "blockquote",
      properties: {},
      children: [paragraph("keep"), include("absent")],
    };
    const source = root(nested);
    const actual = composeHast(root(include("s")), {
      sources: { s: source },
      resolve(node) {
        if (node.type === "element" && node.tagName === "blockquote") return false;
        if (node.type === "comment") return node.value;
        return undefined;
      },
    });
    assert.deepEqual(actual, source);
    const copy = /** @type {import('hast').Element} */ (actual.children[0]);
    assert.equal(getSourceId(copy), "s");
    assert.equal(getSourceId(copy.children[1]), "s");
    assert.notEqual(copy.children[0], nested.children[0]);
  });

  await t.test("should traverse nested containers and allow empty source trees", function () {
    const input = root({
      type: "element",
      tagName: "blockquote",
      properties: {},
      children: [include("s"), include("empty")],
    });
    const actual = composeHast(input, {
      sources: { s: root(paragraph("x")), empty: root() },
      resolve,
    });
    assert.deepEqual(
      actual,
      root({
        type: "element",
        tagName: "blockquote",
        properties: {},
        children: [paragraph("x")],
      }),
    );
  });

  await t.test(
    "should retain root and source child metadata, not source root metadata",
    function () {
      const input = root(include("s"));
      input.data = /** @type {import('hast').RootData} */ (
        /** @type {unknown} */ ({ original: { value: 1 } })
      );
      const child = paragraph("x");
      child.data = /** @type {import('hast').ElementData} */ (
        /** @type {unknown} */ ({ local: { value: 2 } })
      );
      const source = root(child);
      source.data = /** @type {import('hast').RootData} */ (
        /** @type {unknown} */ ({ omitted: true })
      );
      const actual = composeHast(input, { sources: { s: source }, resolve });
      assert.deepEqual(actual.data, input.data);
      assert.notEqual(actual.data, input.data);
      assert.deepEqual(actual.children[0].data, child.data);
      assert.notEqual(actual.children[0].data, child.data);

      assert.equal(
        /** @type {{ omitted?: boolean } | undefined} */ (/** @type {unknown} */ (actual.data))
          ?.omitted,
        undefined,
      );
    },
  );

  await t.test("should ignore unused sources and accept own registry keys", function () {
    const sources = { ["__proto__"]: root(paragraph("yes")), unused: root() };
    Object.defineProperty(sources, "unused", {
      get() {
        throw new Error("unused");
      },
    });
    assert.deepEqual(
      composeHast(root(include("__proto__")), { sources, resolve }),
      root(paragraph("yes")),
    );
    for (const key of ["unknown", "toString", "constructor"]) {
      assert.throws(() => composeHast(root(include(key)), { sources: {}, resolve }), {
        message: `[hast-util-compose] Source "${key}" was not found in the sources registry.`,
      });
    }
  });

  await t.test("should reject active cycles but permit diamond dependencies", function () {
    assert.throws(
      () =>
        composeHast(root(include("intro")), {
          sources: { intro: root(include("note")), note: root(include("intro")) },
          resolve,
        }),
      /Circular source reference detected: intro -> note -> intro\./,
    );
    const sources = { a: root(include("c")), b: root(include("c")), c: root(paragraph("c")) };
    const actual = composeHast(root(include("a"), include("b")), { sources, resolve });
    assert.deepEqual(actual, root(paragraph("c"), paragraph("c")));
    assert.notEqual(actual.children[0], actual.children[1]);
  });

  await t.test("should enforce limit boundaries with composition-local counters", function () {
    const input = root(include("a"));
    const sources = { a: root(include("b")), b: root(paragraph("x")), empty: root() };
    assert.throws(
      () => composeHast(input, { sources, resolve, maxDepth: 1 }),
      /Maximum source depth/,
    );
    assert.throws(
      () => composeHast(input, { sources, resolve, maxOccurrences: 1 }),
      /Maximum source occurrence count/,
    );
    assert.throws(
      () => composeHast(input, { sources, resolve, maxNodes: 2 }),
      /Maximum node count/,
    );
    const options = { sources, resolve, maxDepth: 2, maxOccurrences: 2, maxNodes: 3 };
    assert.deepEqual(composeHast(input, options), root(paragraph("x")));
    assert.deepEqual(composeHast(input, options), root(paragraph("x")));
    assert.throws(
      () =>
        composeHast(root(include("empty"), include("empty")), {
          sources,
          resolve,
          maxOccurrences: 1,
        }),
      /Maximum source occurrence count/,
    );
    assert.throws(
      () => composeHast(root(paragraph("x")), { sources, resolve: () => false, maxNodes: 2 }),
      /Maximum node count/,
    );
    assert.deepEqual(
      composeHast(root(include("empty")), { sources, resolve, maxNodes: 1 }),
      root(),
    );
  });

  await t.test("should reject invalid limits before calling the resolver", function () {
    for (const key of ["maxDepth", "maxOccurrences", "maxNodes"]) {
      for (const value of [0, -1, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
        assert.throws(
          () =>
            composeHast(root(paragraph("x")), {
              sources: {},
              resolve: () => assert.fail("resolver called"),
              [key]: value,
            }),
          /positive safe integer/,
        );
      }
    }
  });

  await t.test(
    "should reject invalid roots, nodes, children, and structural cycles",
    function () {
      const invalid = [
        null,
        {},
        { type: "element", tagName: "p", properties: {}, children: [] },
        { type: "root" },
        root(/** @type {RootContent} */ (/** @type {unknown} */ (null))),
        root(/** @type {RootContent} */ (/** @type {unknown} */ ({ type: "" }))),
        root(
          /** @type {RootContent} */ (
            /** @type {unknown} */ ({
              type: "element",
              tagName: "p",
              properties: {},
              children: 1,
            })
          ),
        ),
        root(/** @type {RootContent} */ (/** @type {unknown} */ (root()))),
      ];
      for (const tree of invalid) {
        assert.throws(
          () => composeHast(/** @type {Root} */ (tree), { sources: {}, resolve }),
          /\[hast-util-compose\]/,
        );
      }
      const node = {
        type: "element",
        tagName: "blockquote",
        properties: {},
        children: /** @type {unknown[]} */ ([]),
      };
      node.children.push(node);
      assert.throws(
        () =>
          composeHast(root(/** @type {RootContent} */ (/** @type {unknown} */ (node))), {
            sources: {},
            resolve,
          }),
        /Circular AST children/,
      );
      assert.throws(
        () =>
          composeHast(root(include("s")), {
            sources: { s: /** @type {Root} */ (/** @type {unknown} */ ({})) },
            resolve,
          }),
        /Expected an AST node/,
      );
    },
  );

  await t.test(
    "should preserve repeated structural nodes without overwriting occurrences",
    function () {
      const shared = {
        type: /** @type {const} */ ("element"),
        tagName: "blockquote",
        properties: {},
        children: [include("s")],
      };
      let calls = 0;
      const actual = composeHast(root(shared, shared), {
        sources: { s: root(paragraph("x")) },
        resolve(node) {
          if (node.type === "comment") return ++calls === 1 ? "s" : undefined;
          return undefined;
        },
      });
      assert.deepEqual(
        actual,
        root(
          {
            type: "element",
            tagName: "blockquote",
            properties: {},
            children: [paragraph("x")],
          },
          shared,
        ),
      );
    },
  );

  await t.test(
    "should isolate shared structural nodes across skipped and expanded subtrees",
    function () {
      for (const reversed of [false, true]) {
        for (const included of [false, true]) {
          /** @type {import('hast').Element} */
          const shared = {
            type: "element",
            tagName: "blockquote",
            properties: {},
            children: [include("s")],
          };
          /** @type {import('hast').Element} */
          const skipped = {
            type: "element",
            tagName: "blockquote",
            properties: {},
            children: [shared],
          };
          const tree = reversed ? root(shared, skipped) : root(skipped, shared);
          const input = included ? root(include("outer")) : tree;
          let resolutions = 0;
          const actual = composeHast(input, {
            sources: {
              outer: tree,
              s: root({ type: "element", tagName: "hr", properties: {}, children: [] }),
            },
            resolve(node, sourceId) {
              if (node === skipped) return false;
              if (node === shared.children[0]) resolutions++;
              return resolve(node, sourceId);
            },
          });

          const preserved = /** @type {import('hast').Element} */ (
            actual.children[reversed ? 1 : 0]
          );
          const expanded = /** @type {import('hast').Element} */ (
            actual.children[reversed ? 0 : 1]
          );
          const child = /** @type {import('hast').Element} */ (preserved.children[0]);
          assert.equal(resolutions, 1);
          assert.deepEqual(preserved, skipped);
          assert.deepEqual(expanded.children, [
            { type: "element", tagName: "hr", properties: {}, children: [] },
          ]);
          assert.notEqual(child, expanded);
          assert.notEqual(child, shared);
          assert.equal(getSourceId(preserved), included ? "outer" : undefined);
          assert.equal(getSourceId(child), included ? "outer" : undefined);
          assert.equal(getSourceId(child.children[0]), included ? "outer" : undefined);
          assert.equal(getSourceId(expanded), included ? "outer" : undefined);
          assert.equal(getSourceId(expanded.children[0]), "s");
          assert.equal(getSourceId(shared), undefined);
          expanded.children.push(paragraph("changed"));
          assert.deepEqual(child.children, [include("s")]);
          assert.deepEqual(shared.children, [include("s")]);
        }
      }
    },
  );

  await t.test(
    "should isolate repeated structural children within preserved subtrees",
    function () {
      const shared = paragraph("shared");
      const children = [shared, shared, shared];
      /** @type {import('hast').Element} */
      const first = { type: "element", tagName: "blockquote", properties: {}, children };
      /** @type {import('hast').Element} */
      const second = { type: "element", tagName: "blockquote", properties: {}, children };
      const actual = composeHast(root(include("s")), {
        sources: { s: root(first, second) },
        resolve(node) {
          if (node.type === "element" && node.tagName === "blockquote") return false;
          if (node.type === "comment") return node.value;
          return assert.fail("preserved descendant resolved");
        },
      });
      const a = /** @type {import('hast').Element} */ (actual.children[0]);
      const b = /** @type {import('hast').Element} */ (actual.children[1]);
      assert.deepEqual(actual, root(first, second));
      assert.notEqual(a.children, b.children);
      const occurrences = [...a.children, ...b.children];
      assert.equal(new Set(occurrences).size, 6);
      for (const node of occurrences) {
        assert.notEqual(node, shared);
        assert.equal(getSourceId(node), "s");
      }
      const copy = /** @type {Element} */ (occurrences[0]);
      const text = /** @type {Text} */ (copy.children[0]);
      assert.equal(getSourceId(text), "s");
      text.value = "changed";
      for (const node of occurrences.slice(1)) assert.deepEqual(node, paragraph("shared"));
      assert.deepEqual(shared, paragraph("shared"));
    },
  );

  await t.test(
    "should propagate caller errors and reject invalid resolver results",
    function () {
      const error = new Error("caller");
      assert.throws(
        () =>
          composeHast(root(paragraph("x")), {
            sources: {},
            resolve() {
              throw error;
            },
          }),
        error,
      );
      assert.throws(
        () =>
          composeHast(root(paragraph("x")), {
            sources: {},
            resolve: () => /** @type {false} */ (/** @type {unknown} */ (true)),
          }),
        /Expected the resolver/,
      );
    },
  );
});
