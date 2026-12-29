/// <reference types="@tiptap/extension-link" />
import type { Editor } from "@tiptap/core";
import type { Mark } from "@tiptap/pm/model";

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
        // Selections such as AllSelection can start outside a text block,
        // where ProseMirror doesn't inherit the marks of the selected text.
        let inheritedMarks: readonly Mark[] = [];
        if (
          text &&
          !tr.storedMarks &&
          !tr.doc.resolve(from).parent.inlineContent
        ) {
          let foundFirstText = false;
          tr.doc.nodesBetween(from, to, (node, pos) => {
            if (!foundFirstText && node.isText) {
              foundFirstText = true;
              inheritedMarks =
                tr.doc
                  .resolve(Math.max(from, pos))
                  .marksAcross(tr.doc.resolve(to)) ?? [];
            }
          });
        }

        const initialSteps = tr.steps.length;

        // Insert literal text using ProseMirror's usual mark inheritance.
        // A text node explicitly carrying only the link mark loses its
        // existing formatting, and a string passed to insertContent can
        // be interpreted as HTML.
        tr.insertText(text, from, to);

        // Find where the text was actually inserted. AllSelection starts at
        // position 0, but the inserted text starts inside a text block.
        let insertedFrom = from;
        if (text && tr.steps.length > initialSteps) {
          let changedFrom: number | undefined;
          let changedTo = 0;
          tr.steps[initialSteps]
            .getMap()
            .forEach((_oldStart, _oldEnd, newStart, newEnd) => {
              if (changedFrom === undefined) {
                changedFrom = newStart;
              }
              changedTo = newEnd;
            });
          if (changedFrom !== undefined) {
            const rangeStart = changedFrom;
            let found: number | undefined;
            tr.doc.nodesBetween(rangeStart, changedTo, (node, pos) => {
              if (found === undefined && node.isText) {
                found = Math.max(pos, rangeStart);
              }
            });
            if (found !== undefined) {
              insertedFrom = found;
            }
          }
        }

        if (inheritedMarks.length) {
          const $inserted = tr.doc.resolve(insertedFrom);
          inheritedMarks.forEach((mark) => {
            if ($inserted.parent.type.allowsMarkType(mark.type)) {
              tr.addMark(insertedFrom, insertedFrom + text.length, mark);
            }
          });
        }

        commands.setTextSelection({
          from: insertedFrom,
          to: insertedFrom + text.length,
        });
      }

      return true;
    })
    // Apply the link to the whole range, then collapse the selection.
    .command(({ tr, commands, dispatch }) => {
      const linkType = editor.schema.marks.link;
      const removed: { from: number; to: number; mark: Mark }[] = [];

      if (dispatch && !tr.selection.empty) {
        // Some marks, such as inline code, exclude links. Remove only those
        // incompatible marks so that the whole selection becomes a link.
        tr.selection.ranges.forEach(({ $from, $to }) => {
          tr.doc.nodesBetween($from.pos, $to.pos, (node, pos, parent) => {
            if (!node.isInline || !parent?.type.allowsMarkType(linkType)) {
              return;
            }
            node.marks.forEach((mark) => {
              if (mark.type !== linkType && mark.type.excludes(linkType)) {
                removed.push({
                  from: Math.max(pos, $from.pos),
                  to: Math.min(pos + node.nodeSize, $to.pos),
                  mark,
                });
              }
            });
          });
        });
        removed.forEach((item) => tr.removeMark(item.from, item.to, item.mark));
      }

      if (!commands.setLink({ href: link })) {
        removed.forEach((item) => tr.addMark(item.from, item.to, item.mark));
        return false;
      }
      return true;
    })
    .command(({ tr, commands }) => commands.setTextSelection(tr.selection.to))
    .focus()
    .run();
}
