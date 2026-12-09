import { Extension, Node, mergeAttributes } from "@tiptap/core";
import { Fragment, Slice, type Node as ProseNode } from "@tiptap/pm/model";
import { Plugin, type EditorState, type Transaction } from "@tiptap/pm/state";

function newHeadingId() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return "heading_" + Array.from(bytes, n => n.toString(16).padStart(2, "0")).join("");
}

function normalizeHeadingIds(state: EditorState): Transaction | null {
  const seen = new Set<string>();
  const tr = state.tr;
  state.doc.descendants((node, pos) => {
    if (node.type.name !== "heading") return;
    let id = node.attrs.id;
    if (typeof id !== "string" || !/^[\w:-]{1,160}$/.test(id) || seen.has(id)) {
      id = newHeadingId();
      tr.setNodeMarkup(pos, undefined, { ...node.attrs, id });
    }
    seen.add(id);
  });
  return tr.docChanged ? tr : null;
}

function freshPastedHeadings(content: Fragment): Fragment {
  const children: ProseNode[] = [];
  content.forEach(node => {
    if (node.isText) children.push(node);
    else {
      const attrs = node.type.name === "heading" ? { ...node.attrs, id: newHeadingId() } : node.attrs;
      children.push(node.type.create(attrs, freshPastedHeadings(node.content), node.marks));
    }
  });
  return Fragment.fromArray(children);
}

export const StableHeadings = Extension.create({
  name: "stableHeadingIds",
  addGlobalAttributes() {
    return [{ types: ["heading"], attributes: {
      id: {
        default: null, keepOnSplit: false,
        parseHTML: element => element.getAttribute("data-heading-id") || element.id || null,
        renderHTML: attrs => attrs.id ? { id: attrs.id, "data-heading-id": attrs.id } : {},
      },
    } }];
  },
  onCreate() {
    const tr = normalizeHeadingIds(this.editor.state);
    if (tr) this.editor.view.dispatch(tr);
  },
  addProseMirrorPlugins() {
    return [new Plugin({
      appendTransaction: (transactions, _old, state) => transactions.some(t => t.docChanged) ? normalizeHeadingIds(state) : null,
      props: {
        transformPasted: slice => new Slice(freshPastedHeadings(slice.content), slice.openStart, slice.openEnd),
      },
    })];
  },
});

export const SummaryNode = Node.create({
  name: "summary", group: "block", content: "inline*", defining: true,
  parseHTML: () => [{ tag: "aside[data-summary]" }],
  renderHTML: ({ HTMLAttributes }) => ["aside", mergeAttributes(HTMLAttributes, { "data-summary": "true" }), 0],
});

export const WikilinkNode = Node.create({
  name: "wikilink", inline: true, atom: true, group: "inline", selectable: true,
  addAttributes: () => ({
    id: { default: null, parseHTML: element => element.getAttribute("data-entity-id"), rendered: false },
    label: { default: "", parseHTML: element => element.textContent || "", rendered: false },
  }),
  parseHTML: () => [{ tag: "span[data-entity-id]" }],
  renderText: ({ node }) => node.attrs.label,
  renderHTML: ({ node }) => ["span", {
    "data-entity-id": node.attrs.id, class: "kw-wikilink", role: "link", tabindex: "0", contenteditable: "false",
  }, String(node.attrs.label || "Linked item")],
});
