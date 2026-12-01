---
"notra-editor": minor
---

Insert images like in Notion: `/image` inserts an image placeholder with a panel below it, whose Upload and Link tabs upload an image or embed one from a link.

- The panel opens on the Upload tab. Choosing the Link tab focuses its input.
- Closing the panel (Escape or a click outside) keeps the placeholder. Clicking it, or pressing Enter while it is selected, opens the panel again; pressing it while its panel is open closes the panel.
- The placeholder shows the upload until the image replaces it, also when it was moved in the meantime. A failed upload is shown on the placeholder, which opens again to pick another image. When the placeholder is deleted during the upload, the image is dropped.
- Placeholders are kept in HTML and JSON (`<div data-type="image-placeholder">`) and left out of Markdown, also with `preserveSource`. Read-only content does not show them.
- `editor.commands.insertImagePlaceholder()` inserts a placeholder from custom menus. It replaces `openImagePanel` of the editor storage, which is removed.
- Dictionary: `image.uploadTab`, `image.linkTab` and `image.linkHint` are new, `image.embed` reads "Embed image", and `image.or` is removed.
