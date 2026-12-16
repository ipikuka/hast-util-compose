import { expectType, expectError } from "tsd";
import type { Root, Nodes } from "hast";
import { cloneHast, composeHast, getSourceId } from "../src/index.js";
import type { Options, Resolve } from "../src/index.js";

const root: Root = { type: "root", children: [] };
const resolve: Resolve = (node, sourceId) => {
  expectType<Readonly<Nodes>>(node);
  expectType<string | undefined>(sourceId);
  if (node.type === "comment") return node.value;
  if (node.type === "element" && node.tagName === "blockquote") return false;
  return undefined;
};
const options: Options = { sources: { intro: root }, resolve };
expectType<Root>(composeHast(root, options));
expectType<string | undefined>(getSourceId(root));
expectError(composeHast(root, { sources: new Map(), resolve }));
expectError(composeHast(root, { sources: {}, resolve: () => true }));
expectError(composeHast(root, { sources: {}, resolve, rootId: "root" }));

expectType<Root>(cloneHast(root));
expectError(cloneHast({ type: "element", tagName: "p", properties: {}, children: [] }));
expectError(cloneHast(root, {}));
