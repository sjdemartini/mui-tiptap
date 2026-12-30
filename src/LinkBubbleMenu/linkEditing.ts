/// <reference types="@tiptap/extension-link" />
import { getMarkRange, type Editor, type Range } from "@tiptap/core";

/** Find the range to show in the link form and update when the user saves. */
export function getLinkRange(editor: Editor): Range {
  const { selection } = editor.state;

  // With inclusive: false, typing just after a link starts unlinked text.
  // getMarkRange can still find the link to the left. Without this check,
  // "Add link" could show the previous link's text and overwrite it on save.
  if (!editor.isActive("link")) {
    return selection;
  }

  const range = getMarkRange(
    selection.$from,
    editor.schema.marks.link,
    editor.getAttributes("link"),
  );

  // Editing any part of a link updates the whole link. If the selection
  // extends beyond that link, keep everything the user selected.
  return range && range.to >= selection.to ? range : selection;
}

export function saveLink(editor: Editor, text: string, href: string) {
  const { from, to } = getLinkRange(editor);
  return editor.commands.command(({ tr, commands }) => {
    // Ctrl/Cmd+A selects entire blocks. For example, replacing a selected
    // heading with plain text can turn it into a paragraph. setTextSelection
    // moves the selection inside the heading so we only replace its text.
    //
    // Skip this step when inserting at the cursor. Resetting the selection
    // would clear styles the user just enabled, such as bold.
    if (from !== to) {
      commands.setTextSelection({ from, to });
    }

    // The form only contains plain text. Writing it back when the user
    // changed just the URL would lose mixed formatting and line breaks.
    if (tr.doc.textBetween(from, to) !== text) {
      // insertText inherits the surrounding formatting and treats a label
      // like "<b>" as text, so it appears exactly as the user typed it.
      tr.insertText(text);

      // The cursor is now after the new label. Select the full label so
      // setLink covers exactly the text we just inserted.
      const end = tr.selection.to;
      commands.setTextSelection({ from: end - text.length, to: end });
    }

    // Some marks, such as inline code, prevent setLink from linking the
    // text they cover. Remove only those marks within the selected range.
    const { link, ...otherMarks } = editor.schema.marks;
    for (const mark of Object.values(otherMarks)) {
      if (mark.excludes(link)) {
        commands.unsetMark(mark);
      }
    }

    // A label like "example.com" can point somewhere else. setLink tells
    // the autolink plugin to leave the user's chosen destination alone.
    if (!commands.setLink({ href })) {
      // Tiptap can dispatch a transaction even when a command returns false.
      // Discard it so a rejected URL also leaves the label and styles intact.
      tr.setMeta("preventDispatch", true);
      return false;
    }

    // Calling setLink at a cursor would link the next character even with
    // inclusive: false. Apply the link to the selected text first, then move
    // the cursor so the editor's inclusive setting controls what happens
    // when the user resumes typing.
    commands.setTextSelection(tr.selection.to);
    commands.focus();
    return true;
  });
}
