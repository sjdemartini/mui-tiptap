import { Editor, type JSONContent } from "@tiptap/core";
import { Bold } from "@tiptap/extension-bold";
import { Color } from "@tiptap/extension-color";
import { Document } from "@tiptap/extension-document";
import { Link } from "@tiptap/extension-link";
import { Paragraph } from "@tiptap/extension-paragraph";
import { Text } from "@tiptap/extension-text";
import { TextStyle } from "@tiptap/extension-text-style";
import { afterEach, describe, expect, it } from "vitest";
import FontSize from "../../extensions/FontSize";
import { saveLink } from "../../LinkBubbleMenu/saveLink";

const oldHref = "https://example.com/old";
const newHref = "https://example.com/new";
const bold = { type: "bold" };
const styled = { type: "textStyle", attrs: { color: "red", fontSize: "20px" } };
const linked = { type: "link", attrs: { href: oldHref } };
const link = { type: "link", attrs: { href: newHref } };

let editor: Editor;
function createEditor(content: JSONContent[]) {
  editor = new Editor({
    element: null,
    extensions: [
      Document,
      Paragraph,
      Text,
      Bold,
      TextStyle,
      Color,
      FontSize,
      Link.extend({ inclusive: false }).configure({ autolink: true }),
    ],
    content: { type: "doc", content: [{ type: "paragraph", content }] },
  });
  return editor;
}

function nodes() {
  return editor.getJSON().content[0].content;
}

function expectLink(
  text: string,
  otherMarks: NonNullable<JSONContent["marks"]>,
) {
  expect(nodes()).toMatchObject([
    {
      type: "text",
      text,
      marks: [link, ...otherMarks],
    },
  ]);
  expect(editor.state.selection.from).toBe(1 + text.length);
  expect(editor.state.selection.empty).toBe(true);
}

afterEach(() => {
  editor.destroy();
});

// Tiptap 3 supports headless editors. Tiptap 2 needs a DOM even when
// constructed with JSON content; the repository does not have a DOM test dependency.
describe.runIf("mount" in Editor.prototype)("saveLink", () => {
  it("preserves the font style and bold when linking selected text", () => {
    createEditor([{ type: "text", text: "hello", marks: [bold, styled] }]);
    editor.commands.setTextSelection({ from: 1, to: 6 });
    saveLink(editor, "hello", newHref);
    expectLink("hello", [styled, bold]);
  });

  it("preserves mixed formatting when changing just the href of an existing link", () => {
    createEditor([
      { type: "text", text: "he", marks: [linked, bold] },
      { type: "text", text: "llo", marks: [linked, styled] },
    ]);
    editor.commands.setTextSelection(2);
    saveLink(editor, "hello", newHref);
    expect(nodes()).toMatchObject([
      { type: "text", text: "he", marks: [link, bold] },
      {
        type: "text",
        text: "llo",
        marks: [link, styled],
      },
    ]);
    expect(editor.state.selection.from).toBe(6);
    expect(editor.state.selection.empty).toBe(true);
  });

  it("keeps formatting when updating an existing link's text and URL", () => {
    createEditor([
      { type: "text", text: "hello", marks: [linked, bold, styled] },
    ]);
    editor.commands.setTextSelection(3);
    saveLink(editor, "new label", newHref);
    expectLink("new label", [styled, bold]);
  });

  it("treats newly typed link text as literal text while inheriting active marks", () => {
    createEditor([{ type: "text", text: "hello", marks: [bold] }]);
    editor.commands.setTextSelection(3);
    saveLink(editor, "<b>&", newHref);
    expect(nodes()).toMatchObject([
      { type: "text", text: "he", marks: [bold] },
      {
        type: "text",
        text: "<b>&",
        marks: [link, bold],
      },
      { type: "text", text: "llo", marks: [bold] },
    ]);
    expect(editor.state.selection.from).toBe(7);
    expect(editor.state.selection.empty).toBe(true);
  });

  it("still creates an unstyled new link and puts the cursor after it", () => {
    createEditor([]);
    saveLink(editor, "hello", newHref);
    expectLink("hello", []);
  });
});
