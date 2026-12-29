/// <reference types="@tiptap/extension-link" />
import type { Editor } from "@tiptap/core";

/** Saves the text and URL of a link without discarding other text marks. */
export function saveLink(editor: Editor, text: string, link: string) {
  editor
    .chain()
    // Update the full link when editing an existing one.
    .extendMarkRange("link")
    .command(({ tr, commands }) => {
      const { from, to } = tr.selection;

      // If only the URL changed, don't replace the selected text. This
      // preserves mixed formatting within the link, including distinct marks
      // on different parts of the selection.
      const selectedText = tr.doc.textBetween(from, to);
      if (selectedText !== text || to - from !== text.length) {
        // Insert literal text using ProseMirror's usual mark inheritance.
        // A text node explicitly carrying only the link mark loses its
        // existing formatting, and a string passed to insertContent can
        // be interpreted as HTML.
        tr.insertText(text, from, to);
        commands.setTextSelection({ from, to: from + text.length });
      }

      return true;
    })
    // Apply the link to the whole range, then collapse the selection.
    .setLink({ href: link })
    .command(({ tr, commands }) => commands.setTextSelection(tr.selection.to))
    .focus()
    .run();
}
