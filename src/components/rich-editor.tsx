"use client";

import { EditorContent, useEditor, type Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Image from "@tiptap/extension-image";
import Placeholder from "@tiptap/extension-placeholder";
import { Bold, CodeXml, Heading1, Heading2, Heading3, ImagePlus, Italic, Link2, List, ListOrdered, MessageSquareText } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useWorkspace } from "@/components/workspace";
import { kindLabel, useEntityOptions, useResolveEntity, type EntityOption } from "./entity-options";
import { StableHeadings, SummaryNode, WikilinkNode } from "./editor-nodes";
import "./knowledge.css";

const emptyDoc = { type: "doc", content: [{ type: "paragraph" }] };
const extensions = [
  StarterKit.configure({ heading: { levels: [1, 2, 3] }, link: { openOnClick: false } }),
  Placeholder.configure({ placeholder: "Write a note… Use / for blocks or [[ to link." }),
  Image.configure({ allowBase64: true }), StableHeadings, SummaryNode, WikilinkNode,
];
type Trigger = { kind: "link" | "command"; query: string; from: number; to: number; x: number; y: number };
type Command = { label: string; apply: (editor: Editor) => void };
const blockCommands: Command[] = [
  { label: "Paragraph", apply: e => e.commands.setParagraph() },
  { label: "Heading 1", apply: e => e.commands.setHeading({ level: 1 }) },
  { label: "Heading 2", apply: e => e.commands.setHeading({ level: 2 }) },
  { label: "Heading 3", apply: e => e.commands.setHeading({ level: 3 }) },
  { label: "Summary", apply: e => e.commands.setNode("summary") },
  { label: "Bullet list", apply: e => e.commands.toggleBulletList() },
  { label: "Numbered list", apply: e => e.commands.toggleOrderedList() },
  { label: "Code block", apply: e => e.commands.toggleCodeBlock() },
  { label: "Quote", apply: e => e.commands.toggleBlockquote() },
];
type Props = { value: any; onChange: (doc: any) => void; sourceId?: string; onReady?: (editor: Editor) => void };

export default function RichEditor({ value, onChange, sourceId, onReady }: Props) {
  const { openEntity } = useWorkspace();
  const callbacks = useRef({ onChange, onReady, openEntity });
  callbacks.current = { onChange, onReady, openEntity };
  const emitted = useRef<unknown>(null);
  const frame = useRef<HTMLDivElement>(null);
  const imageInput = useRef<HTMLInputElement>(null);
  const keys = useRef<(e: KeyboardEvent) => boolean>(() => false);
  const active = useRef<Trigger | null>(null);
  const [trigger, setTrigger] = useState<Trigger | null>(null);
  const [index, setIndex] = useState(0);
  const [imageError, setImageError] = useState("");
  const options = useEntityOptions(trigger?.query || "", sourceId, trigger?.kind === "link").slice(0, 8);
  const resolve = useResolveEntity();
  function dismiss() { active.current = null; setTrigger(null); }
  function inspect(editor: Editor) {
    const { $from, empty } = editor.state.selection;
    if (!empty || !frame.current || !editor.isFocused || $from.parent.type.spec.code) { dismiss(); return; }
    const before = $from.parent.textBetween(0, $from.parentOffset, "", "\uFFFC");
    const link = /\[\[([^\[\]\n]{0,100})$/.exec(before);
    const command = /^\/([^/\n]{0,40})$/.exec(before);
    const match = link || command;
    if (!match) { dismiss(); return; }
    const cursor = editor.view.coordsAtPos($from.pos);
    const outer = frame.current.getBoundingClientRect();
    const next: Trigger = { kind: link ? "link" : "command", query: match[1], from: $from.pos - match[0].length,
      to: $from.pos, x: Math.max(4, Math.min(cursor.left - outer.left, outer.width - 262)), y: cursor.bottom - outer.top + 4 };
    if (next.from !== active.current?.from || next.query !== active.current?.query) setIndex(0);
    active.current = next; setTrigger(next);
  }
  const editor = useEditor({
    extensions, content: value || emptyDoc, immediatelyRender: false,
    editorProps: {
      attributes: { class: "kw-prose", "aria-label": "Rich text notes", role: "textbox", "aria-multiline": "true" },
      handleKeyDown: (_view, event) => {
        const element = event.target instanceof HTMLElement ? event.target.closest<HTMLElement>("[data-entity-id]") : null;
        if (element?.dataset.entityId && ["Enter", " "].includes(event.key)) {
          event.preventDefault(); callbacks.current.openEntity(element.dataset.entityId); return true;
        }
        return keys.current(event);
      },
      handleDOMEvents: {
        click: (_view, event) => {
          const element = event.target instanceof HTMLElement ? event.target.closest<HTMLElement>("[data-entity-id]") : null;
          if (!element?.dataset.entityId) return false;
          event.preventDefault(); callbacks.current.openEntity(element.dataset.entityId); return true;
        },
      },
    },
    onUpdate: ({ editor }) => {
      emitted.current = editor.getJSON();
      callbacks.current.onChange(emitted.current);
      inspect(editor);
    },
    onSelectionUpdate: ({ editor }) => inspect(editor),
    onBlur: () => dismiss(),
  });
  useEffect(() => { if (editor) callbacks.current.onReady?.(editor); }, [editor]);
  useEffect(() => {
    if (!editor || value === emitted.current) return;
    const content = value || emptyDoc;
    if (JSON.stringify(editor.getJSON()) !== JSON.stringify(content)) {
      editor.commands.setContent(content, { emitUpdate: false });
    }
  }, [value, editor]);

  const commands = blockCommands.filter(command => command.label.toLowerCase().includes(trigger?.query.toLowerCase() || ""));
  const rows: (Command | EntityOption)[] = trigger?.kind === "link" ? options : commands;
  async function choose(item: Command | EntityOption) {
    const current = active.current;
    if (!current || !editor) return;
    if ("apply" in item) {
      editor.chain().focus().deleteRange({ from: current.from, to: current.to }).run();
      item.apply(editor); dismiss(); return;
    }
    try {
      const result = await resolve(item);
      if (editor.isDestroyed || active.current?.from !== current.from || active.current?.to !== current.to) return;
      editor.chain().focus().insertContentAt({ from: current.from, to: current.to }, [
        { type: "wikilink", attrs: { id: result.id, label: result.title } }, { type: "text", text: " " },
      ]).run(); dismiss();
    } catch { /* The workspace reports mutation errors. */ }
  }
  keys.current = event => {
    if (!active.current) return false;
    if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); dismiss(); return true; }
    if (!rows.length) return false;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault(); setIndex((index + (event.key === "ArrowDown" ? 1 : -1) + rows.length) % rows.length); return true;
    }
    if (event.key === "Enter" || event.key === "Tab") { event.preventDefault(); void choose(rows[Math.min(index, rows.length - 1)]); return true; }
    return false;
  };

  const tools = [
    { title: "Bold", icon: Bold, active: editor?.isActive("bold"), run: () => editor?.chain().focus().toggleBold().run() },
    { title: "Italic", icon: Italic, active: editor?.isActive("italic"), run: () => editor?.chain().focus().toggleItalic().run() },
    ...([Heading1, Heading2, Heading3] as const).map((icon, i) => {
      const level = (i + 1) as 1 | 2 | 3;
      return { title: "Heading " + level, icon, active: editor?.isActive("heading", { level }), run: () => editor?.chain().focus().toggleHeading({ level }).run() };
    }),
    { title: "Bullet list", icon: List, active: editor?.isActive("bulletList"), run: () => editor?.chain().focus().toggleBulletList().run() },
    { title: "Numbered list", icon: ListOrdered, active: editor?.isActive("orderedList"), run: () => editor?.chain().focus().toggleOrderedList().run() },
    { title: "Code block", icon: CodeXml, active: editor?.isActive("codeBlock"), run: () => editor?.chain().focus().toggleCodeBlock().run() },
    { title: "Summary block", icon: MessageSquareText, active: editor?.isActive("summary"), run: () => editor?.chain().focus().toggleNode("summary", "paragraph").run() },
    { title: "Insert image", icon: ImagePlus, run: () => imageInput.current?.click() },
    { title: "Link to an item", icon: Link2, run: () => editor?.chain().focus().insertContent("[[").run() },
  ];
  return <div className="kw-editor" ref={frame}>
    <div role="toolbar" aria-label="Text formatting" className="kw-toolbar">{tools.map(tool =>
      <button type="button" key={tool.title} title={tool.title} aria-label={tool.title} aria-pressed={tool.active} disabled={!editor}
        onMouseDown={event => event.preventDefault()} onClick={tool.run}><tool.icon size={16} /></button>)}</div>
    <EditorContent editor={editor} />
    {trigger && <div className="kw-suggestions kw-picker-results" style={{ left: trigger.x, top: trigger.y }} role="listbox"
      aria-label={trigger.kind === "link" ? "Link suggestions" : "Block commands"}>
      {rows.map((item, i) => <button type="button" key={"id" in item ? item.id : item.label} role="option" aria-selected={i === index}
        onMouseDown={event => event.preventDefault()} onClick={() => void choose(item)}>
        {"id" in item ? <><span>{item.title}</span><small>{kindLabel[item.kind]}</small></> : item.label}
      </button>)}
      {!rows.length && <p className="kw-empty">No matches.</p>}
    </div>}
    <input type="file" ref={imageInput} hidden accept="image/png,image/jpeg,image/webp,image/gif,image/avif"
      onChange={async event => {
        const file = event.target.files?.[0]; event.target.value = ""; setImageError("");
        if (!file || !editor) return;
        if (file.size > 5 * 1024 * 1024) { setImageError("Choose an image under 5 MB."); return; }
        const reader = new FileReader();
        reader.onload = () => { if (typeof reader.result === "string" && !editor.isDestroyed) editor.chain().focus().setImage({ src: reader.result, alt: file.name }).run(); };
        reader.onerror = () => setImageError("The image could not be read."); reader.readAsDataURL(file);
      }} />
    {imageError && <p className="kw-empty" role="alert">{imageError}</p>}
  </div>;
}
