import { type Editor, mergeAttributes, Node } from "@tiptap/core"
import type { Node as ProseMirrorNode } from "@tiptap/pm/model"
import { NodeSelection, Plugin, PluginKey, type Transaction } from "@tiptap/pm/state"
import { Decoration, DecorationSet } from "@tiptap/pm/view"

import type { NotraDictionary } from "#i18n/dictionary.ts"
import { resolveImageSource } from "./image-upload"
import { getNotraStorage, NOTRA_STORAGE_UPDATED } from "./notra-core"

/** The name of the image placeholder node. */
export const IMAGE_PLACEHOLDER = "imagePlaceholder"

/** The upload into a placeholder: in progress or failed. */
export type ImagePlaceholderStatus = "uploading" | "error"

type OpenListener = (placeholder: ProseMirrorNode) => void

/**
 * The state of image placeholders that is not part of the document: their
 * uploads, and the requests to open the panel of one. Placeholders are
 * identified by their node, which stays the same while a placeholder is
 * moved and when undo brings it back.
 */
export class ImagePlaceholderStore {
  private readonly statuses = new Map<ProseMirrorNode, ImagePlaceholderStatus>()
  private readonly listeners = new Set<OpenListener>()

  /** The placeholder whose panel is open, set by the panel. */
  shown: ProseMirrorNode | null = null

  /** Whether an upload is in progress or failed for any placeholder. */
  hasStatuses(): boolean {
    return this.statuses.size > 0
  }

  getStatus(placeholder: ProseMirrorNode): ImagePlaceholderStatus | undefined {
    return this.statuses.get(placeholder)
  }

  /** Sets the status of a placeholder, or clears it with `null`. */
  setStatus(placeholder: ProseMirrorNode, status: ImagePlaceholderStatus | null): void {
    if (status) {
      this.statuses.set(placeholder, status)
    } else {
      this.statuses.delete(placeholder)
    }
  }

  /** Forgets the failed uploads of the placeholders that are not in `found`, which were deleted. */
  forgetFailures(found: ReadonlySet<ProseMirrorNode>): void {
    for (const [placeholder, status] of this.statuses) {
      if (status === "error" && !found.has(placeholder)) this.statuses.delete(placeholder)
    }
  }

  /** Calls `listener` when the panel of a placeholder is to be opened. Returns a function that removes it. */
  onOpen(listener: OpenListener): () => void {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  /** Opens the panel of `placeholder` in the editor view. Returns `false` without a panel. */
  open(placeholder: ProseMirrorNode): boolean {
    for (const listener of this.listeners) listener(placeholder)
    return this.listeners.size > 0
  }
}

export interface ImagePlaceholderStorage {
  store: ImagePlaceholderStore
}

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    imagePlaceholder: {
      /**
       * Inserts an image placeholder at the selection and opens its panel,
       * where an image is uploaded or embedded from a link. The placeholder
       * stays in the document until an image replaces it or it is deleted.
       */
      insertImagePlaceholder: () => ReturnType
    }
  }

  interface Storage {
    imagePlaceholder: ImagePlaceholderStorage
  }
}

const imagePlaceholderKey = new PluginKey<DecorationSet>("notraImagePlaceholder")

/** Transaction meta with the placeholder whose panel opens once the transaction is applied. */
const OPEN_PANEL_META = "notraOpenImagePanel"

/** Returns the position of `placeholder` in `doc`, or `null` when it is not in the document. */
export function findImagePlaceholder(doc: ProseMirrorNode, placeholder: ProseMirrorNode): number | null {
  let found: number | null = null
  doc.descendants((node, pos) => {
    if (found !== null) return false
    if (node === placeholder) {
      found = pos
      return false
    }
    // Placeholders are blocks, which text blocks do not contain.
    return !node.isTextblock
  })
  return found
}

/**
 * Replaces `placeholder` with an image in `tr`. The image is selected when
 * the placeholder was. Returns `false` when the placeholder is no longer in
 * the document.
 */
export function replaceImagePlaceholder(
  tr: Transaction,
  placeholder: ProseMirrorNode,
  attributes: { src: string; alt?: string },
): boolean {
  const image = tr.doc.type.schema.nodes.image
  const pos = findImagePlaceholder(tr.doc, placeholder)
  if (!image || pos === null) {
    return false
  }
  const selected = tr.selection instanceof NodeSelection && tr.selection.node === placeholder
  tr.replaceWith(pos, pos + placeholder.nodeSize, image.create(attributes))
  if (selected) {
    tr.setSelection(NodeSelection.create(tr.doc, pos))
  }
  return true
}

/** Redraws the placeholders after their statuses changed. */
function refresh(editor: Editor): void {
  if (!editor.isDestroyed) {
    editor.view.dispatch(editor.state.tr.setMeta(imagePlaceholderKey, true))
  }
}

/**
 * Uploads an image file into a placeholder, which shows the upload until the
 * image replaces it. A failed upload is shown on the placeholder, which can
 * be opened again to pick another image.
 */
export async function uploadToImagePlaceholder(
  editor: Editor,
  placeholder: ProseMirrorNode,
  file: File,
): Promise<void> {
  const { store } = editor.storage.imagePlaceholder
  store.setStatus(placeholder, "uploading")
  refresh(editor)

  let src: string
  try {
    src = await resolveImageSource(editor, file)
  } catch (error) {
    console.error("[notra-editor] Failed to upload image:", error)
    store.setStatus(placeholder, "error")
    refresh(editor)
    return
  }

  store.setStatus(placeholder, null)
  // When the placeholder was deleted while uploading, the image is dropped.
  if (!editor.isDestroyed && !editor.commands.command(({ tr }) => replaceImagePlaceholder(tr, placeholder, { src }))) {
    refresh(editor)
  }
}

function createStatusDecorations(
  doc: ProseMirrorNode,
  store: ImagePlaceholderStore,
  dictionary: NotraDictionary,
): DecorationSet {
  if (!store.hasStatuses()) {
    return DecorationSet.empty
  }
  const found = new Set<ProseMirrorNode>()
  const decorations: Decoration[] = []
  doc.descendants((node, pos) => {
    const status = store.getStatus(node)
    if (status) {
      found.add(node)
      const uploading = status === "uploading"
      decorations.push(
        Decoration.node(pos, pos + node.nodeSize, {
          "data-status": status,
          "data-status-label": uploading ? dictionary.image.uploading : dictionary.image.uploadError,
          ...(uploading ? { "aria-busy": "true" } : {}),
        }),
      )
    }
    return !node.isTextblock
  })
  store.forgetFailures(found)
  return DecorationSet.create(doc, decorations)
}

/**
 * A placeholder for an image, inserted by the `/image` command like in
 * Notion: a block with a panel to upload an image or embed one from a link,
 * which the image replaces. Closing the panel keeps the placeholder:
 * clicking it, or pressing Enter while it is selected, opens the panel again.
 *
 * HTML and JSON keep placeholders (`<div data-type="image-placeholder">`).
 * Markdown cannot store them: they are left out of it.
 */
export const ImagePlaceholder = Node.create<Record<string, never>, ImagePlaceholderStorage>({
  name: IMAGE_PLACEHOLDER,

  group: "block",

  atom: true,

  draggable: true,

  parseHTML() {
    return [{ tag: 'div[data-type="image-placeholder"]' }]
  },

  renderHTML({ HTMLAttributes }) {
    return ["div", mergeAttributes(HTMLAttributes, { "data-type": "image-placeholder" })]
  },

  renderMarkdown() {
    return ""
  },

  addStorage() {
    return { store: new ImagePlaceholderStore() }
  },

  addCommands() {
    return {
      insertImagePlaceholder:
        () =>
        ({ commands, tr, dispatch }) => {
          const placeholder = this.type.create()
          if (!commands.insertContent(placeholder)) {
            return false
          }
          const pos = dispatch ? findImagePlaceholder(tr.doc, placeholder) : null
          if (pos !== null) {
            tr.setSelection(NodeSelection.create(tr.doc, pos)).setMeta(OPEN_PANEL_META, placeholder)
          }
          return true
        },
    }
  },

  addKeyboardShortcuts() {
    return {
      // Opens the panel of the selected placeholder, like clicking it.
      Enter: () => {
        const { selection } = this.editor.state
        if (!(selection instanceof NodeSelection) || selection.node.type !== this.type) {
          return false
        }
        return this.storage.store.getStatus(selection.node) !== "uploading" && this.storage.store.open(selection.node)
      },
    }
  },

  addProseMirrorPlugins() {
    const { editor, type } = this
    const { store } = this.storage
    const decorate = (doc: ProseMirrorNode) => createStatusDecorations(doc, store, getNotraStorage(editor).dictionary)
    // The placeholder pressed while its panel was open: the press closes the panel, which its click must not open again.
    let pressed: ProseMirrorNode | null = null

    return [
      new Plugin({
        key: imagePlaceholderKey,
        state: {
          init: (_config, state) => decorate(state.doc),
          apply: (tr, decorations, _oldState, newState) =>
            tr.docChanged || tr.getMeta(imagePlaceholderKey) || tr.getMeta(NOTRA_STORAGE_UPDATED)
              ? decorate(newState.doc)
              : decorations,
        },
        props: {
          decorations: (state) => imagePlaceholderKey.getState(state),
          handleDOMEvents: {
            mousedown: (view, event) => {
              const { shown } = store
              const pos = shown ? findImagePlaceholder(view.state.doc, shown) : null
              const dom = pos === null ? null : view.nodeDOM(pos)
              pressed = shown && dom?.contains(event.target as globalThis.Node | null) ? shown : null
              return false
            },
          },
          // Selects the placeholder and opens its panel, or leaves it closed when the press closed it.
          handleClickOn: (view, _pos, node, nodePos, _event, direct) => {
            if (!direct || node.type !== type || !view.editable) {
              return false
            }
            view.dispatch(view.state.tr.setSelection(NodeSelection.create(view.state.doc, nodePos)))
            const toggled = pressed === node
            pressed = null
            if (!toggled && store.getStatus(node) !== "uploading") {
              store.open(node)
            }
            return true
          },
        },
      }),
    ]
  },

  onTransaction({ transaction }) {
    const placeholder = transaction.getMeta(OPEN_PANEL_META) as ProseMirrorNode | undefined
    if (placeholder) {
      this.storage.store.open(placeholder)
    }
  },
})
