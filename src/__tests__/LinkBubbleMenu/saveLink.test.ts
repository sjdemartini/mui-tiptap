import { Editor, type JSONContent } from "@tiptap/core";
import { Bold } from "@tiptap/extension-bold";
import { Code } from "@tiptap/extension-code";
import { Color } from "@tiptap/extension-color";
import { Document } from "@tiptap/extension-document";
import { Link } from "@tiptap/extension-link";
import { Paragraph } from "@tiptap/extension-paragraph";
import { Text } from "@tiptap/extension-text";
import { TextStyle } from "@tiptap/extension-text-style";
import type { Plugin } from "@tiptap/pm/state";
import { afterEach, describe, expect, it } from "vitest";
import FontSize from "../../extensions/FontSize";
import { saveLink } from "../../LinkBubbleMenu/saveLink";

const oldHref = "https://example.com/old";
const newHref = "https://example.com/new";
const bold = { type: "bold" };
const styled = { type: "textStyle", attrs: { color: "red", fontSize: "20px" } };
const linked = { type: "link", attrs: { href: oldHref } };
const link = { type: "link", attrs: { href: newHref } };
const code = { type: "code" };

let editor: Editor;
let linkPlugins: Plugin[] = [];
function createEditor(content: JSONContent[]) {
  editor = new Editor({
    element: null,
    extensions: [
      Document,
      Paragraph,
      Text,
      Bold,
      Code,
      TextStyle,
      Color,
      FontSize,
      Link.extend({
        inclusive: false,
        addProseMirrorPlugins() {
          linkPlugins = this.parent?.() ?? [];
          return linkPlugins;
        },
      }).configure({ autolink: true }),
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

function typeText(text: string) {
  editor.view.dispatch(editor.state.tr.insertText(text));
}

function enableAutolink() {
  // Headless editors don't load extension plugins automatically.
  expect(editor.extensionManager.plugins.length).toBeGreaterThan(0);
  expect(linkPlugins.length).toBeGreaterThan(0);
  linkPlugins.forEach((plugin) => editor.registerPlugin(plugin));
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

  it.each(["hello", "x"])(
    "links all of %j when the whole document is selected",
    (text) => {
      createEditor([{ type: "text", text, marks: [bold] }]);
      editor.commands.selectAll();
      saveLink(editor, text, newHref);
      expectLink(text, [bold]);
    },
  );

  it("preserves formatting when changing the text of a whole-document selection", () => {
    createEditor([{ type: "text", text: "hello", marks: [bold, styled] }]);
    editor.commands.selectAll();
    saveLink(editor, "changed", newHref);
    expectLink("changed", [styled, bold]);
  });

  it("creates a link when the whole empty document is selected", () => {
    createEditor([]);
    editor.commands.selectAll();
    saveLink(editor, "hello", newHref);
    expectLink("hello", []);
  });

  it.each([
    ["same", "hello"],
    ["changed", "new label"],
  ])(
    "replaces incompatible inline code when saving %s link text",
    (_name, text) => {
      createEditor([{ type: "text", text: "hello", marks: [code] }]);
      editor.commands.setTextSelection({ from: 1, to: 6 });
      saveLink(editor, text, newHref);
      expectLink(text, []);
      expect(
        nodes()?.[0].marks?.map(
          (mark: NonNullable<JSONContent["marks"]>[number]) => mark.type,
        ),
      ).toEqual(["link"]);
    },
  );

  it("links mixed regular text and inline code while preserving compatible marks", () => {
    createEditor([
      { type: "text", text: "x", marks: [code] },
      { type: "text", text: "a", marks: [bold] },
      { type: "text", text: "b", marks: [code] },
      { type: "text", text: "c", marks: [styled] },
      { type: "text", text: "y", marks: [code] },
    ]);
    editor.commands.setTextSelection({ from: 2, to: 5 });
    saveLink(editor, "abc", newHref);
    expect(nodes()).toMatchObject([
      { type: "text", text: "x", marks: [code] },
      { type: "text", text: "a", marks: [link, bold] },
      { type: "text", text: "b", marks: [link] },
      { type: "text", text: "c", marks: [link, styled] },
      { type: "text", text: "y", marks: [code] },
    ]);
    expect(nodes()).toHaveLength(5);
    expect(
      nodes()?.[2].marks?.map(
        (mark: NonNullable<JSONContent["marks"]>[number]) => mark.type,
      ),
    ).toEqual(["link"]);
    expect(editor.state.selection.from).toBe(5);
    expect(editor.state.selection.empty).toBe(true);
  });

  it("keeps inline code when the saved link URL is not allowed", () => {
    createEditor([{ type: "text", text: "hello", marks: [code] }]);
    editor.commands.setTextSelection({ from: 1, to: 6 });
    saveLink(editor, "hello", "javascript:alert(1)");
    expect(nodes()).toEqual([{ type: "text", text: "hello", marks: [code] }]);
  });

  describe.each([
    { name: "creating a link", content: [] as JSONContent[], selectAll: false },
    {
      name: "linking selected text",
      content: [{ type: "text", text: "hello" }],
      selectAll: false,
    },
    {
      name: "linking the whole document",
      content: [{ type: "text", text: "hello" }],
      selectAll: true,
    },
    {
      name: "editing an existing link",
      content: [{ type: "text", text: "hello", marks: [linked] }],
      selectAll: false,
    },
  ])("after $name", ({ content, selectAll }) => {
    it.each(["hello", "changed"])(
      "inserts the next typed character outside the saved link %j",
      (text) => {
        createEditor(content);
        enableAutolink();
        if (selectAll) {
          editor.commands.selectAll();
        } else if (content.length) {
          editor.commands.setTextSelection({ from: 1, to: 6 });
        }
        saveLink(editor, text, newHref);
        typeText("!");
        expect(nodes()).toHaveLength(2);
        expect(nodes()?.[0]).toMatchObject({
          type: "text",
          text,
          marks: [link],
        });
        expect(nodes()?.[1]).toEqual({ type: "text", text: "!" });
      },
    );
  });

  it.each([
    { name: "new", content: [] as JSONContent[], selectAll: false },
    {
      name: "selected",
      content: [{ type: "text", text: "original" }],
      selectAll: false,
    },
    {
      name: "whole-document",
      content: [{ type: "text", text: "original" }],
      selectAll: true,
    },
    {
      name: "existing",
      content: [{ type: "text", text: "original", marks: [linked] }],
      selectAll: false,
    },
  ])(
    "keeps the saved URL for a $name link whose text is another URL",
    ({ content, selectAll }) => {
      createEditor(content);
      enableAutolink();
      if (selectAll) {
        editor.commands.selectAll();
      } else if (content.length) {
        editor.commands.setTextSelection({ from: 1, to: 9 });
      }
      const label = "https://other.example.com ";
      saveLink(editor, label, newHref);
      expect(nodes()).toHaveLength(1);
      expect(nodes()?.[0]).toMatchObject({
        type: "text",
        text: label,
        marks: [link],
      });
    },
  );

  it("still autolinks a URL typed after saving a link", () => {
    createEditor([]);
    enableAutolink();
    saveLink(editor, "hello", newHref);
    typeText(" ");
    typeText("https://other.example.com ");
    expect(nodes()).toMatchObject([
      { type: "text", text: "hello", marks: [link] },
      { type: "text", text: " " },
      {
        type: "text",
        text: "https://other.example.com",
        marks: [{ type: "link", attrs: { href: "https://other.example.com" } }],
      },
      { type: "text", text: " " },
    ]);
  });
});
