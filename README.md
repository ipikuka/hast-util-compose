# hast-util-compose

**A robust Next.js newsletter `Next.js Weekly` is sponsoring me** 💖
[![NextjsWeekly banner](https://raw.githubusercontent.com/ipikuka/next-mdx-remote-client/main/assets/next-js-weekly.png)](https://nextjsweekly.com/)


A warm thanks 🙌 to [@ErfanEbrahimnia](https://github.com/ErfanEbrahimnia), [@avitorio](https://github.com/avitorio), [@recepkyk](https://github.com/recepkyk), and [@LSeaburg](https://github.com/LSeaburg) for the [support](https://github.com/sponsors/ipikuka) 💖

---

[![npm version][badge-npm-version]][url-npm-package]
[![npm downloads][badge-npm-download]][url-npm-package]
[![publish to npm][badge-publish-to-npm]][url-publish-github-actions]
[![code-coverage][badge-codecov]][url-codecov]
[![type-coverage][badge-type-coverage]][url-github-package]
[![typescript][badge-typescript]][url-typescript]
[![license][badge-license]][url-license]

**`hast-util-compose`** is a [hast][hast] utility to clone a tree or compose multiple source trees into a single mutable tree without modifying the original trees.

## When should I use this?

You may need to use **`hast-util-compose`** when you develop a unified plugin or hast utility that needs to analyze content from multiple trees as a single tree, for example to generate a table of contents or calculate reading time.

You may also use it to capture an independent AST snapshot before other utilities or plugins modify the original tree.

The utility does not parse HTML or MDX, load files, resolve imports, or execute components. You decide which nodes represent source occurrences.

## Install

This package is [ESM only][esm]. It requires native `structuredClone` and `Object.hasOwn`.
In Node.js (version 20+), install with [npm][]:

```sh
npm install hast-util-compose
```

In Deno with [`esm.sh`][esmsh]:

```js
import {cloneHast, composeHast, getSourceId} from 'https://esm.sh/hast-util-compose'
```

In browsers with [`esm.sh`][esmsh]:

```html
<script type="module">
  import {cloneHast, composeHast, getSourceId} from 'https://esm.sh/hast-util-compose?bundle'
</script>
```

## Use

The examples use [hast-util-from-html](https://github.com/syntax-tree/hast-util-from-html) to parse HTML fragments.

```js
import {fromHtml} from 'hast-util-from-html'
import {composeHast, getSourceId} from 'hast-util-compose'

const root = fromHtml('<h1>Article</h1><!-- intro --><h2>End</h2>', {fragment: true})
const intro = fromHtml('<h2>Introduction</h2>', {fragment: true})

const tree = composeHast(root, {
  sources: {intro},
  resolve(node) {
    if (node.type === 'comment' && node.value.trim() === 'intro') {
      return 'intro'
    }
  }
})

console.log(tree.children.map(getSourceId))
```

Yields:

```js
[undefined, 'intro', undefined]
```

The resulting tree contains the headings Article, Introduction, and End, in that order. The original trees remain unchanged.

### Cloning a tree

```js
import {fromHtml} from 'hast-util-from-html'
import {cloneHast} from 'hast-util-compose'

const tree = fromHtml('<h1>Article</h1>', {fragment: true})
const snapshot = cloneHast(tree)
```

The snapshot is a mutable, independent copy of the original tree, including root metadata. No source resolution or composition takes place.

### With elements

The resolver can recognize HTML elements as source occurrences instead:

```js
import {fromHtml} from 'hast-util-from-html'
import {composeHast} from 'hast-util-compose'

const root = fromHtml('<include-source data-source="intro"></include-source>', {fragment: true})
const intro = fromHtml('<h2>Introduction</h2>', {fragment: true})
const note = fromHtml('<p>Note</p>', {fragment: true})

const tree = composeHast(root, {
  sources: {intro, note},
  resolve(node, sourceId) {
    if (node.type === 'element') {
      if (node.tagName === 'pre') return false
      if (node.tagName === 'include-source') {
        if (node.properties.dataSource === 'intro') return 'intro'
        if (node.properties.dataSource === 'note') return 'note'
      }
    }
  }
})
```

The caller decides which elements represent source occurrences, for example `<include-source data-source="intro"></include-source>`. The utility does not interpret HTML attributes or execute scripts.

## API

This package exports the identifiers [**`cloneHast`**][api-cloneHast], [**`composeHast`**][api-composeHast] and [**`getSourceId`**][api-getSourceId]. There is no default export.

### `cloneHast`

**`cloneHast(tree)`**

Clones a hast tree, including its root metadata, using the same cloning safety checks as composition. Supported shared and circular metadata references within the tree are preserved. No resolver is called, and source IDs are not transferred when cloning a composed tree.

###### Parameters

*   `tree` ([`Root`][root])
    — original tree

###### Returns

An independent mutable tree ([`Root`][root]).

### `composeHast`

**`composeHast(root, options)`**

Composes source trees by replacing occurrences with independently cloned source root children in depth-first occurrence order.

###### Parameters

*   `root` ([`Root`][root])
    — original root tree
*   `options` (`Options`)
    — composition options

###### Returns

A mutable composed tree ([`Root`][root]).

### `Options`

*   `sources` (`Readonly<Record<string, Root>>`)
    — source trees keyed by source ID
*   `resolve` (`Resolve`)
    — synchronous occurrence resolver
*   `maxDepth` (`number`, default: `100`)
    — maximum source nesting depth (root depth is zero)
*   `maxOccurrences` (`number`, default: `10000`)
    — maximum number of source expansions, including empty sources
*   `maxNodes` (`number`, default: `100000`)
    — maximum number of nodes in the resulting tree, including the root

Limits must be positive safe integers. Unknown source IDs, circular source references, invalid structures, and exceeded limits throw errors. Repeated occurrences and diamond dependencies are supported.

### `Resolve`

**`resolve(node, sourceId)`**

Receives an original input node (treat it as read-only) and its owning source ID, or `undefined` for root-origin nodes. Root wrappers are not passed to the resolver. Treat all input trees and registry entries as read-only throughout composition.

*   Return a source ID to replace the node with that source's children.
*   Return `undefined` to preserve the node and continue traversing its children.
*   Return `false` to preserve the subtree without resolving its descendants.

Preserved subtrees are still independently cloned, counted, and assigned source identity where applicable. Shared structural node references are isolated across occurrences, including preserved subtrees, so expanding one occurrence does not change another. Unused sources are not inspected.

### `getSourceId`

**`getSourceId(node)`**

Gets the source ID of a node created by composition.

###### Parameters

*   `node` ([`Node`][node])
    — node to look up

###### Returns

Source ID (`string | undefined`). Root-origin nodes have no ID. Repeated occurrences share a source ID but not their mutable node copies. Moving a node preserves its identity; creating or externally cloning one does not. Identity is stored in a private WeakMap, not in `node.data`, and is not automatically propagated to other trees.

## Notes

The output root retains cloned root metadata. Source root metadata is not transferred; metadata of included children is retained. The utility does not normalize elements, properties, IDs, links, or positions. The caller is responsible for HTML content rules, extension-specific content rules and downstream unified processing.

Composition traverses the unist `children` structure only. A template element's separate `content` root is cloned as data, but its nodes are not resolved, counted by `maxNodes`, or assigned source IDs. Clone data limits still apply.

Native `structuredClone` is used for copying. Custom prototypes and class behavior are not guaranteed to survive. Enumerable own accessors, function and symbol values, shared memory, and unsupported clone data are rejected. Circular metadata is supported, but structural child cycles are not. Internal clone validation limits apply to both cloning and composition.

Composition also has an internal aggregate clone data limit, separate from `maxNodes` and the per-clone validation limits. The limit accounts for the data cloned from the root, each expanded source occurrence (including repeated occurrences), and any additional copies needed to isolate shared structural nodes. Unused sources do not contribute to this limit. A composition with few AST nodes but extensive metadata can therefore exceed the limit and throw an error. These safeguards constrain clone data complexity, not the exact amount of memory used.

This utility provides input isolation, not sandboxing. In browsers and other environments, proxy traps may run during validation before native cloning rejects a proxy. Only supply cooperative inputs and callbacks. This utility does not sanitize HTML.

## Types

This package is fully typed with TypeScript (using JSDoc). It exports the types `Options` and `Resolve`. The package uses hast and unist type definitions and has no JavaScript runtime dependencies.

## Compatibility

This package is ESM-only and works in environments with native `structuredClone` and `Object.hasOwn`. No Node.js built-in modules are used in the implementation.

## My Plugins

I like to contribute the Unified / Remark / MDX ecosystem, so I recommend you to have a look my plugins.

### Support My Work ([become a sponsor](https://github.com/sponsors/ipikuka) 🚀)

If you find **`hast-util-compose`** or any of my projects is useful and helpful, please consider supporting my work. Your sponsorship means a lot to me and keeps these projects alive and updated! 💖

My sponsors are going to be featured at the very top of the page and proudly displayed on my [Sponsor Wall](https://github.com/sponsors/ipikuka).

Thank you for supporting open source! 🙌

### My Remark Plugins

- [`remark-flexible-code-titles`](https://www.npmjs.com/package/remark-flexible-code-titles)
  – Remark plugin to add titles or/and containers for the code blocks with customizable properties
- [`remark-flexible-containers`](https://www.npmjs.com/package/remark-flexible-containers)
  – Remark plugin to add custom containers with customizable properties in markdown
- [`remark-flexible-paragraphs`](https://www.npmjs.com/package/remark-flexible-paragraphs)
  – Remark plugin to add custom paragraphs with customizable properties in markdown
- [`remark-flexible-markers`](https://www.npmjs.com/package/remark-flexible-markers)
  – Remark plugin to add custom `mark` element with customizable properties in markdown
- [`remark-flexible-toc`](https://www.npmjs.com/package/remark-flexible-toc)
  – Remark plugin to expose the table of contents via `vfile.data` or via an option reference
- [`remark-ins`](https://www.npmjs.com/package/remark-ins)
  – Remark plugin to add `ins` element in markdown
- [`remark-underline-u`](https://www.npmjs.com/package/remark-underline-u)
  – Remark plugin to add `u` element in markdown
- [`remark-guillemets`](https://www.npmjs.com/package/remark-guillemets)
  – Remark plugin to turn paired `<<` `>>` into guillemets `«` `»` with a customizable inner space, the same way in markdown and MDX
- [`remark-mdx-tolerant`](https://www.npmjs.com/package/remark-mdx-tolerant)
  – Remark plugin to tolerate the `<` sequences that can never be JSX (`<<`, `<=`, `<-`, `<3`), the unclosed `<br>` and `<hr>`, and optionally the custom id `{#id}` in MDX, instead of throwing an error
- [`remark-mdx-remove-esm`](https://www.npmjs.com/package/remark-mdx-remove-esm)
  – Remark plugin to remove import and/or export statements (mdxjsEsm)
- [`remark-mdx-remove-expressions`](https://www.npmjs.com/package/remark-mdx-remove-expressions)
  – Remark plugin to remove MDX expressions within curlybraces {} in MDX content

### My Rehype Plugins

- [`rehype-pre-language`](https://www.npmjs.com/package/rehype-pre-language)
  – Rehype plugin to add language information as a property to `pre` element
- [`rehype-code-meta`](https://www.npmjs.com/package/rehype-code-meta)
  – Rehype plugin to copy `code.data.meta` to `code.properties.metastring`
- [`rehype-highlight-code-lines`](https://www.npmjs.com/package/rehype-highlight-code-lines)
  – Rehype plugin to add line numbers to code blocks and allow highlighting of desired code lines
- [`rehype-image-toolkit`](https://www.npmjs.com/package/rehype-image-toolkit)
  – Rehype plugin to enhance Markdown image syntax `![]()` and Markdown/MDX media elements (`<img>`, `<audio>`, `<video>`) by auto-linking bracketed or parenthesized image URLs, wrapping them in `<figure>` with optional captions, unwrapping images/videos/audio from paragraph, parsing directives in title for styling and adding attributes, and dynamically converting images into `<video>` or `<audio>` elements based on file extension.
- [`rehype-flexible-slug`](https://www.npmjs.com/package/rehype-flexible-slug)
  – Rehype plugin to add IDs to headings with customizable prefixes
- [`rehype-flexible-toc`](https://www.npmjs.com/package/rehype-flexible-toc)
  – Rehype plugin to expose the table of contents via `vfile.data` or via an option reference

### My Recma Plugins

- [`recma-mdx-escape-missing-components`](https://www.npmjs.com/package/recma-mdx-escape-missing-components)
  – Recma plugin to set the default value `() => null` for the Components in MDX in case of missing or not provided so as not to throw an error
- [`recma-mdx-html-override`](https://www.npmjs.com/package/recma-mdx-html-override)
  – Recma plugin to allow selected raw HTML elements to be overridden via MDX components.
- [`recma-mdx-interpolate`](https://www.npmjs.com/package/recma-mdx-interpolate)
  – Recma plugin to enable interpolation of identifiers wrapped in curly braces within the `alt`, `src`, `href`, and `title` attributes of markdown link and image syntax in MDX.
- [`recma-mdx-change-props`](https://www.npmjs.com/package/recma-mdx-change-props)
  – Recma plugin to change the `props` parameter into the `_props` in the `function _createMdxContent(props) {/* */}` in the compiled source in order to be able to use `{props.foo}` like expressions. It is useful for the `next-mdx-remote` or `next-mdx-remote-client` users in `nextjs` applications.
- [`recma-mdx-change-imports`](https://www.npmjs.com/package/recma-mdx-change-imports)
  – Recma plugin to convert import declarations for assets and media with relative links into variable declarations with string URLs, enabling direct asset URL resolution in compiled MDX.
- [`recma-mdx-import-media`](https://www.npmjs.com/package/recma-mdx-import-media)
  – Recma plugin to turn media relative paths into import declarations for both markdown and html syntax in MDX.
- [`recma-mdx-import-react`](https://www.npmjs.com/package/recma-mdx-import-react)
  – Recma plugin to ensure getting `React` instance from the arguments and to make the runtime props `{React, jsx, jsxs, jsxDEV, Fragment}` is available in the dynamically imported components in the compiled source of MDX.
- [`recma-mdx-share-react`](https://www.npmjs.com/package/recma-mdx-share-react)
  – Recma plugin to share the React instance of the page with the components that MDX imports, so that they can use hooks and JSX.

### My Utilities and Unified Plugins

I also build low-level utilities and plugins for the Unified ecosystem that can be used across Remark, Rehype, Recma, and other unist-based abstract syntax trees (ASTs).

- [`unified-log-tree`](https://www.npmjs.com/package/unified-log-tree)
  – Unified plugin to log abstract syntax trees (ASTs) for debugging without mutating.
- [`unified-ast-transform`](https://www.npmjs.com/package/unified-ast-transform)
  – Utility to transform syntax trees with Unified-compatible transformers, without a processor.
- [`unified-mdx-expression-values`](https://www.npmjs.com/package/unified-mdx-expression-values)
  – Unified plugin wrapper to show the values of MDX expressions to the remark or rehype plugin it wraps, and to restore the expressions afterwards.
- [`unist-util-find-between`](https://www.npmjs.com/package/unist-util-find-between)
  – Unist utility to find the nodes between two nodes.
- [`hast-util-compose`](https://www.npmjs.com/package/hast-util-compose)
  – Hast utility to compose multiple independent trees into a single mutable tree without mutating the original trees.
- [`mdast-util-compose`](https://www.npmjs.com/package/mdast-util-compose)
  – Mdast utility to compose multiple independent trees into a single mutable tree without mutating the original trees.
- [`mdast-util-mdx-tolerant`](https://www.npmjs.com/package/mdast-util-mdx-tolerant)
  – Mdast utility to turn the tolerated MDX tokens into text and JSX element nodes, for `micromark-extension-mdx-tolerant`.
- [`micromark-extension-mdx-tolerant`](https://www.npmjs.com/package/micromark-extension-mdx-tolerant)
  – Micromark extension to parse the `<` sequences that can never be JSX (`<<`, `<=`, `<-`, `<3`) as text, the unclosed `<br>` and `<hr>` as JSX elements, and optionally the custom id `{#id}` as text in MDX.

## License

[MIT License](./LICENSE) © ipikuka

<!-- Definitions -->

[npm]: https://docs.npmjs.com/cli/install
[esm]: https://gist.github.com/sindresorhus/a39789f98801d908bbc7ff3ecc99d99c
[esmsh]: https://esm.sh
[unist]: https://github.com/syntax-tree/unist
[node]: https://github.com/syntax-tree/unist#node
[api-cloneHast]: #clonehast
[api-composeHast]: #composehast
[api-getSourceId]: #getsourceid
[hast]: https://github.com/syntax-tree/hast
[root]: https://github.com/syntax-tree/hast#root

[badge-npm-version]: https://img.shields.io/npm/v/hast-util-compose
[badge-npm-download]:https://img.shields.io/npm/dt/hast-util-compose
[url-npm-package]: https://www.npmjs.com/package/hast-util-compose
[url-github-package]: https://github.com/ipikuka/hast-util-compose

[badge-license]: https://img.shields.io/github/license/ipikuka/hast-util-compose
[url-license]: https://github.com/ipikuka/hast-util-compose/blob/main/LICENSE

[badge-publish-to-npm]: https://github.com/ipikuka/hast-util-compose/actions/workflows/publish.yml/badge.svg
[url-publish-github-actions]: https://github.com/ipikuka/hast-util-compose/actions/workflows/publish.yml

[badge-typescript]: https://img.shields.io/npm/types/hast-util-compose
[url-typescript]: https://www.typescriptlang.org/

[badge-codecov]: https://codecov.io/gh/ipikuka/hast-util-compose/graph/badge.svg
[url-codecov]: https://codecov.io/gh/ipikuka/hast-util-compose

[badge-type-coverage]: https://img.shields.io/badge/dynamic/json.svg?label=type-coverage&prefix=%E2%89%A5&suffix=%&query=$.typeCoverage.atLeast&uri=https%3A%2F%2Fraw.githubusercontent.com%2Fipikuka%2Fhast-util-compose%2Fmain%2Fpackage.json
