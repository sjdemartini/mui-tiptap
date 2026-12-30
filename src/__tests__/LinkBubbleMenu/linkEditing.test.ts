// @vitest-environment happy-dom
import { Editor } from "@tiptap/core";
import { Bold } from "@tiptap/extension-bold";
import { Code } from "@tiptap/extension-code";
import { Color } from "@tiptap/extension-color";
import { Document } from "@tiptap/extension-document";
import { HardBreak } from "@tiptap/extension-hard-break";
import { Heading } from "@tiptap/extension-heading";
import { Italic } from "@tiptap/extension-italic";
import { Link } from "@tiptap/extension-link";
import { Paragraph } from "@tiptap/extension-paragraph";
import { Text } from "@tiptap/extension-text";
import { TextStyle } from "@tiptap/extension-text-style";
import { afterEach, describe, expect, it } from "vitest";
import FontSize from "../../extensions/FontSize";
import LinkBubbleMenuHandler, {
  LinkMenuState,
} from "../../extensions/LinkBubbleMenuHandler";
import { getLinkRange, saveLink } from "../../LinkBubbleMenu/linkEditing";

const href = "https://example.org";
const oldLink = '<a href="/old">hello</a>';
const mixed = "<strong>he</strong><em>llo</em>";
let editor: Editor;

const demoLink = Link.extend({ inclusive: false });

function mountEditor(content = "", link = Link) {
  // A headless editor can update the document without running autolink.
  // Mount it so we can test both automatic linking and keyboard focus.
  editor = new Editor({
    element: document.body.appendChild(document.createElement("div")),
    content,
    extensions: [
      Document,
      Paragraph,
      Text,
      Heading,
      HardBreak,
      Bold,
      Italic,
      Code,
      TextStyle,
      Color,
      FontSize,
      LinkBubbleMenuHandler,
      link.configure({
        HTMLAttributes: { target: null, rel: null },
      }),
    ],
  });
}

afterEach(() => {
  editor.destroy();
  document.body.replaceChildren();
});

function linked(html: string) {
  return `<a href="${href}">${html}</a>`;
}

function type(text: string) {
  editor.view.dispatch(editor.state.tr.insertText(text));
}

it.each(["hello", "renamed"])(
  "keeps the selected styles when saving %s",
  (label) => {
    mountEditor(
      '<strong><span style="font-size: 20px; color: red">hello</span></strong>',
    );
    editor.commands.setTextSelection({ from: 1, to: 6 });
    saveLink(editor, label, href);
    const anchor = editor.view.dom.querySelector("a");
    expect(anchor?.getAttribute("href")).toBe(href);
    expect(anchor?.querySelector("strong")?.textContent).toBe(label);
    expect(anchor?.querySelector("span")?.style.fontSize).toBe("20px");
    expect(anchor?.querySelector("span")?.style.color).toBe("red");
  },
);

it.each(["x", "hello", mixed, "he<br>llo"])(
  "keeps the content intact on Select All: %s",
  (content) => {
    mountEditor(`<h2>${content}</h2>`);
    editor.commands.selectAll();
    saveLink(editor, editor.state.doc.textContent, href);
    expect(editor.getHTML()).toBe(`<h2>${linked(content)}</h2>`);
    expect(editor.state.selection.from).toBe(editor.state.doc.content.size - 1);
    expect(editor.state.selection.empty).toBe(true);
  },
);

it("keeps the heading when replacing its text after Select All", () => {
  mountEditor("<h2>old</h2>");
  editor.commands.selectAll();
  saveLink(editor, "new", href);
  expect(editor.getHTML()).toBe(`<h2>${linked("new")}</h2>`);
});

it("preserves paragraph boundaries even though the label has no separator", () => {
  mountEditor("<p>he</p><p>llo</p>");
  editor.commands.selectAll();
  saveLink(editor, "hello", href);
  expect(editor.getHTML()).toBe(
    `<p>${linked("he")}</p><p>${linked("llo")}</p>`,
  );
});

it.each(["", "<strong>old</strong>"])(
  "replaces Select All in %j",
  (content) => {
    mountEditor(content);
    editor.commands.selectAll();
    saveLink(editor, "new", href);
    const label = content ? "<strong>new</strong>" : "new";
    expect(editor.getHTML()).toBe(`<p>${linked(label)}</p>`);
  },
);

it.each([3, { from: 3, to: 5 }])(
  "edits the entire link from %j",
  (selection) => {
    mountEditor(`a<a href="/old">${mixed}</a>z`);
    editor.commands.setTextSelection(selection);
    saveLink(editor, "hello", href);
    expect(editor.getHTML()).toBe(`<p>a${linked(mixed)}z</p>`);
  },
);

it("keeps the original style when renaming an existing link", () => {
  mountEditor('<a href="/old"><em>hello</em></a>');
  editor.commands.setTextSelection(3);
  saveLink(editor, "longer label", href);
  expect(editor.getHTML()).toBe(`<p>${linked("<em>longer label</em>")}</p>`);
});

it("inserts literal text with the current typing style", () => {
  mountEditor("ab");
  editor.commands.setTextSelection(2);
  editor.commands.setBold();
  saveLink(editor, "<b>&", href);
  expect(editor.getHTML()).toBe(
    `<p>a${linked("<strong>&lt;b&gt;&amp;</strong>")}b</p>`,
  );
});

it.each(["abc", "new"])(
  "replaces only the selected inline code with %s",
  (label) => {
    mountEditor("<code>xabcx</code>");
    editor.commands.setTextSelection({ from: 2, to: 5 });
    saveLink(editor, label, href);
    expect(editor.getHTML()).toBe(
      `<p><code>x</code>${linked(label)}<code>x</code></p>`,
    );
  },
);

it("applies one link across code and styled text", () => {
  mountEditor("a<code>b</code><strong>c</strong>");
  editor.commands.selectAll();
  saveLink(editor, "abc", href);
  expect(editor.getHTML()).toBe(`<p>${linked("ab<strong>c</strong>")}</p>`);
});

describe.each([
  { name: "Tiptap's default Link", link: Link, inclusive: true },
  { name: "the demo's Link", link: demoLink, inclusive: false },
])("$name (inclusive: $inclusive)", ({ link, inclusive }) => {
  it("opens the correct menu at the end of a link", () => {
    mountEditor(oldLink, link);
    editor.commands.setTextSelection(6);
    editor.commands.openLinkBubbleMenu();
    expect(editor.storage).toMatchObject({
      linkBubbleMenuHandler: {
        state: inclusive
          ? LinkMenuState.VIEW_LINK_DETAILS
          : LinkMenuState.EDIT_LINK,
      },
    });
    expect(getLinkRange(editor)).toMatchObject({
      from: inclusive ? 1 : 6,
      to: 6,
    });
  });

  it("edits the existing link or adds an adjacent link at its end", () => {
    mountEditor(oldLink, link);
    editor.commands.setTextSelection(6);
    saveLink(editor, inclusive ? "hello" : "new", href);
    const expected = inclusive ? linked("hello") : oldLink + linked("new");
    expect(editor.getHTML()).toBe(`<p>${expected}</p>`);
  });

  // A space after a URL normally triggers autolink. When the user enters
  // that same text as a label, the destination they chose should win.
  const urlLabel = "https://other.com ";
  it.each([
    ["inserting a link", "", urlLabel],
    ["linking a selection", "hello", "hello"],
    ["replacing a selection", "hello", urlLabel],
    ["linking the entire document", "hello", "hello", true],
    ["replacing the entire document", "hello", urlLabel, true],
    ["editing the URL", oldLink, "hello"],
    ["renaming a link", oldLink, urlLabel],
  ] as const)(
    "keeps the chosen URL and restores typing at the end after %s",
    async (_, content, label, selectAll?: boolean) => {
      mountEditor(content, link);
      if (selectAll) {
        editor.commands.selectAll();
      } else if (content) {
        editor.commands.setTextSelection({ from: 1, to: 6 });
      }
      saveLink(editor, label, href);
      expect(editor.getHTML()).toBe(`<p>${linked(label)}</p>`);
      await expect.poll(() => editor.view.hasFocus()).toBe(true);
      expect(editor.state.selection.empty).toBe(true);
      type("!");
      const expected = inclusive ? linked(label + "!") : linked(label) + "!";
      expect(editor.getHTML()).toBe(`<p>${expected}</p>`);
    },
  );
});

it("still autolinks a URL typed after saving a link", () => {
  mountEditor("", demoLink);
  saveLink(editor, "hello", href);
  type(" ");
  type("https://next.com ");
  expect(editor.getHTML()).toBe(
    `<p>${linked("hello")} <a href="https://next.com">https://next.com</a> </p>`,
  );
});

// Tiptap 2.0.4 accepts this URL. Only test rollback on versions that
// support URL validation in setLink.
describe.runIf("isAllowedUri" in Link.options)("rejected URLs", () => {
  it.each(["<code>old</code>", oldLink])("leaves %s intact", (content) => {
    mountEditor(content);
    editor.commands.selectAll();
    const before = editor.state.doc;
    expect(saveLink(editor, "new", "javascript:alert(1)")).toBe(false);
    expect(editor.state.doc.eq(before)).toBe(true);
  });
});
