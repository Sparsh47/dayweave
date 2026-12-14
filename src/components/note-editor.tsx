"use client";

import dynamic from "next/dynamic";

// Leave the rich text engine out of the library, habit grid and timetable.
export function prepareEditor() {
  void import("./rich-editor").catch(() => {});
}

const NoteEditor = dynamic(() => import("./rich-editor"), {
  ssr: false,
  loading: () => <p role="status" className="editor-loading">Opening editor…</p>,
});

export default NoteEditor;
