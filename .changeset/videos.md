---
"notra-editor": minor
---

Videos: like `/image`, `/video` inserts a video placeholder with a panel below it, whose Upload and Link tabs upload a video or embed one from a link.

- Links to video files play with the controls of the browser. Links to videos of YouTube, Vimeo and Bilibili play in the player of the site, whose URL is stored as `src`. Other iframes are never read.
- `uploadVideo` uploads picked, pasted or dropped video files: the placeholder shows the upload until the video replaces it. Without it, the panel only embeds links. `resolveVideoUrl` turns the stored `src` of video files into a URL to play, like `resolveImageUrl`.
- Videos are `<video src="…" controls>` and `<iframe src="…" allowfullscreen>` in HTML and in Markdown, which reads them back when they are alone on their line. Other video HTML is kept as source.
- The `video` feature turns videos off. `markdownFeatures` turns them off, as Markdown only stores them as HTML.
- `editor.commands.insertVideoPlaceholder()` inserts a video placeholder from custom menus.
- Dictionary: `blocks.video` and the `video` section are new.
