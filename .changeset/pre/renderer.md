---
"notra-editor": minor
---

`NotraRenderer` displays documents without the editor, for example the posts of a blog: `import { NotraRenderer } from "notra-editor/renderer"`.

- It renders the JSON of a document (`editor.getJSON()`) as HTML that looks like the editor, without Tiptap or ProseMirror: in Server Components and with server-side rendering it needs no JavaScript in the browser, and in the browser it adds a few kilobytes instead of the editor.
- `notra-editor/content.css` holds the styles of the content alone; `styles.css` still includes them.
- Code blocks are highlighted like in the editor with a lowlight instance (`lowlight`), toggles are `<details>` elements, images and videos are resolved with `resolveImageUrl` and `resolveVideoUrl`, and source blocks are shown like in the editor (`renderRawBlock`), except front matter, link reference definitions and HTML comments.
- `renderNode` and `renderMark` render nodes and marks differently, `headingIds` and `getHeadings` make tables of contents, and `getText` returns the text of a document for excerpts.
