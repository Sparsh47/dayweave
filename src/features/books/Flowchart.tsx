"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dagre from "@dagrejs/dagre";
import { motion } from "framer-motion";
import {
  Background,
  Controls,
  Handle,
  MarkerType,
  MiniMap,
  Position,
  ReactFlow,
  ReactFlowProvider,
  applyNodeChanges,
  useReactFlow,
  type Edge,
  type Node,
  type NodeProps,
  type NodeChange,
} from "@xyflow/react";
import {
  ArrowDown,
  ArrowRight,
  ChevronDown,
  ChevronRight,
  Download,
  GitFork,
  RotateCcw,
} from "lucide-react";
import "@xyflow/react/dist/style.css";
import type { Layout, OutlineItem } from "./document";

const width = 236;
const height = 146;
type CardData = {
  item: OutlineItem;
  direction: "TB" | "LR";
  current: boolean;
  folded: boolean;
  children: number;
  toggle: (id: string) => void;
};
type CardNode = Node<CardData, "heading">;

function HeadingCard({ data }: NodeProps<CardNode>) {
  return (
    <motion.div
      className={"book-graph-node" + (data.current ? " current" : "")}
      initial={false}
      animate={{ scale: data.current ? 1.018 : 1 }}
      transition={{ type: "spring", stiffness: 400, damping: 32 }}
    >
      <Handle
        type="target"
        position={data.direction === "LR" ? Position.Left : Position.Top}
      />
      <div className="book-node-meta">
        <span>Heading {data.item.level}</span>
        {data.children > 0 && (
          <button
            className="nodrag"
            title={data.folded ? "Expand subtree" : "Collapse subtree"}
            aria-expanded={!data.folded}
            onClick={(event) => {
              event.stopPropagation();
              data.toggle(data.item.id);
            }}
          >
            {data.folded ? (
              <ChevronRight size={13} />
            ) : (
              <ChevronDown size={13} />
            )}{" "}
            {data.children}
          </button>
        )}
      </div>
      <strong>{data.item.title}</strong>
      <p>{data.item.summary}</p>
      <Handle
        type="source"
        position={data.direction === "LR" ? Position.Right : Position.Bottom}
      />
    </motion.div>
  );
}
const nodeTypes = { heading: HeadingCard };

function graphModel(
  items: OutlineItem[],
  layout: Layout,
  selected: string | null,
  toggle: (id: string) => void,
) {
  const direction = layout.direction || "TB";
  const collapsed = new Set(layout.collapsed || []);
  const hidden = new Set<string>();
  const counts = new Map<string, number>();
  for (const item of items) {
    if (item.parentId) {
      counts.set(item.parentId, (counts.get(item.parentId) || 0) + 1);
      if (collapsed.has(item.parentId) || hidden.has(item.parentId))
        hidden.add(item.id);
    }
  }
  const visible = items.filter((item) => !hidden.has(item.id));
  const graph = new dagre.graphlib.Graph().setGraph({
    rankdir: direction,
    nodesep: 32,
    ranksep: 56,
    marginx: 20,
    marginy: 20,
  });
  graph.setDefaultEdgeLabel(() => ({}));
  for (const item of visible) graph.setNode(item.id, { width, height });
  const edges: Edge[] = [];
  let previousRoot: string | undefined;
  for (const item of visible) {
    const from = item.parentId || previousRoot;
    if (from) {
      graph.setEdge(from, item.id);
      edges.push({
        id: from + "/" + item.id,
        source: from,
        target: item.id,
        type: "smoothstep",
        style: {
          stroke: "#749787",
          strokeWidth: 1.5,
          strokeDasharray: item.parentId ? undefined : "4 4",
        },
        markerEnd: {
          type: MarkerType.ArrowClosed,
          color: "#749787",
          width: 14,
          height: 14,
        },
      });
    }
    if (!item.parentId) previousRoot = item.id;
  }
  dagre.layout(graph);
  const nodes: CardNode[] = visible.map((item) => {
    const point = graph.node(item.id);
    return {
      id: item.id,
      type: "heading",
      position: layout.positions?.[item.id] || {
        x: point.x - width / 2,
        y: point.y - height / 2,
      },
      data: {
        item,
        direction,
        current: selected === item.id,
        folded: collapsed.has(item.id),
        children: counts.get(item.id) || 0,
        toggle,
      },
      ariaLabel: item.title,
    };
  });
  return { nodes, edges };
}

function escapeXml(text: string) {
  return text.replace(
    /[<>&"']/g,
    (ch) =>
      ({
        "<": "&lt;",
        ">": "&gt;",
        "&": "&amp;",
        '"': "&quot;",
        "'": "&apos;",
      })[ch]!,
  );
}
function wrap(text: string, maxChars: number) {
  const words = text
    .split(/\s+/)
    .flatMap(
      (word) => word.match(new RegExp(".{1," + maxChars + "}", "gu")) || [],
    );
  const lines: string[] = [];
  for (const word of words) {
    const i = lines.length - 1;
    if (i >= 0 && lines[i].length + word.length + 1 <= maxChars)
      lines[i] += " " + word;
    else lines.push(word);
  }
  return lines;
}
function graphSVG(nodes: CardNode[], edges: Edge[]) {
  const left = Math.min(...nodes.map((n) => n.position.x)) - 28,
    top = Math.min(...nodes.map((n) => n.position.y)) - 28;
  const w = Math.ceil(
    Math.max(...nodes.map((n) => n.position.x + width)) - left + 28,
  );
  const h = Math.ceil(
    Math.max(...nodes.map((n) => n.position.y + height)) - top + 28,
  );
  const lookup = new Map(nodes.map((n) => [n.id, n]));
  const lines = edges
    .map((e) => {
      const s = lookup.get(e.source)!,
        t = lookup.get(e.target)!,
        horizontal = s.data.direction === "LR";
      const x1 = s.position.x + (horizontal ? width : width / 2),
        y1 = s.position.y + (horizontal ? height / 2 : height);
      const x2 = t.position.x + (horizontal ? 0 : width / 2),
        y2 = t.position.y + (horizontal ? height / 2 : 0);
      const mid = horizontal
        ? " H " + (x1 + x2) / 2 + " V " + y2 + " H " + x2
        : " V " + (y1 + y2) / 2 + " H " + x2 + " V " + y2;
      return (
        '<path d="M ' +
        x1 +
        " " +
        y1 +
        mid +
        '" fill="none" stroke="#779887" stroke-width="2" marker-end="url(#arrow)"/>'
      );
    })
    .join("");
  const cards = nodes
    .map((n) => {
      const item = n.data.item;
      const lines = (
        s: string,
        capacity: number,
        limit: number,
        x: number,
        y: number,
        line: number,
      ) => {
        const all = wrap(s, capacity);
        return all
          .slice(0, limit)
          .map(
            (l, i) =>
              '<tspan x="' +
              x +
              '" y="' +
              (y + i * line) +
              '">' +
              escapeXml(
                l + (i === limit - 1 && all.length > limit ? "…" : ""),
              ) +
              "</tspan>",
          )
          .join("");
      };
      return (
        '<g transform="translate(' +
        n.position.x +
        " " +
        n.position.y +
        ')"><rect width="' +
        width +
        '" height="' +
        height +
        '" rx="12" fill="#fffef8" stroke="#b8cabb"/><text x="15" y="24" fill="#517861" font-size="11">HEADING ' +
        item.level +
        '</text><text fill="#21392f" font-size="16" font-weight="bold">' +
        lines(item.title, 24, 2, 15, 50, 18) +
        '</text><text fill="#435348" font-size="12">' +
        lines(item.summary, 34, 4, 15, 88, 15) +
        "</text></g>"
      );
    })
    .join("");
  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg" width="' +
    w +
    '" height="' +
    h +
    '" viewBox="' +
    left +
    " " +
    top +
    " " +
    w +
    " " +
    h +
    '" font-family="Arial,sans-serif"><defs><marker id="arrow" markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto"><path d="M0 0L6 3L0 6" fill="#779887"/></marker></defs><rect x="' +
    left +
    '" y="' +
    top +
    '" width="' +
    w +
    '" height="' +
    h +
    '" fill="#f3f5ef"/>' +
    lines +
    cards +
    "</svg>";
  return { svg, w, h };
}

function download(blob: Blob, filename: string) {
  const link = document.createElement("a"),
    url = URL.createObjectURL(blob);
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}
async function exportGraph(
  format: "svg" | "png",
  title: string,
  nodes: CardNode[],
  edges: Edge[],
) {
  const { svg, w, h } = graphSVG(nodes, edges);
  const svgBlob = new Blob([svg], { type: "image/svg+xml;charset=utf-8" });
  const filename =
    title.replace(/[^\p{L}\p{N} _-]/gu, "").trim() || "Book flowchart";
  if (format === "svg") return download(svgBlob, filename + ".svg");
  const src = URL.createObjectURL(svgBlob);
  try {
    const image = new Image();
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error("Could not render graph."));
      image.src = src;
    });
    const canvas = document.createElement("canvas"),
      scale = Math.min(2, 8192 / w, 8192 / h);
    canvas.width = Math.ceil(w * scale);
    canvas.height = Math.ceil(h * scale);
    const context = canvas.getContext("2d");
    if (!context)
      throw new Error("Image export is unavailable in this browser.");
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const png = await new Promise<Blob | null>((r) =>
      canvas.toBlob(r, "image/png"),
    );
    if (!png) throw new Error("Could not export PNG.");
    download(png, filename + ".png");
  } finally {
    URL.revokeObjectURL(src);
  }
}

type Props = {
  title: string;
  items: OutlineItem[];
  layout: Layout;
  selected: string | null;
  onSelect: (id: string) => void;
  onLayout: (l: Layout) => void;
};
function Canvas({ title, items, layout, selected, onSelect, onLayout }: Props) {
  const { fitView } = useReactFlow();
  const toggle = useCallback(
    (id: string) => {
      const set = new Set(layout.collapsed || []);
      if (set.has(id)) set.delete(id);
      else set.add(id);
      onLayout({ ...layout, collapsed: [...set] });
    },
    [layout, onLayout],
  );
  const model = useMemo(
    () => graphModel(items, layout, selected, toggle),
    [items, layout, selected, toggle],
  );
  const [nodes, setNodes] = useState<CardNode[]>(model.nodes);
  const [error, setError] = useState("");
  const exportMenu = useRef<HTMLDetailsElement>(null);
  const viewport = useRef<HTMLDivElement>(null);
  useEffect(() => {
    setNodes(model.nodes);
  }, [model]);
  const shape =
    model.nodes.map((n) => n.id).join("|") + (layout.direction || "TB");
  useEffect(() => {
    const element = viewport.current;
    if (!element) return;
    let timer: ReturnType<typeof setTimeout>;
    const fit = () => {
      clearTimeout(timer);
      timer = setTimeout(
        () => void fitView({ padding: 0.18, maxZoom: 1.15 }),
        70,
      );
    };
    const observer = new ResizeObserver(fit);
    observer.observe(element);
    fit();
    return () => {
      observer.disconnect();
      clearTimeout(timer);
    };
  }, [fitView, shape]);
  const onNodesChange = useCallback(
    (changes: NodeChange<CardNode>[]) =>
      setNodes((n) => applyNodeChanges(changes, n)),
    [],
  );
  async function exportAs(format: "svg" | "png") {
    if (exportMenu.current) exportMenu.current.open = false;
    try {
      await exportGraph(format, title, nodes, model.edges);
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Export failed.");
    }
  }
  return (
    <section className="book-graph-panel" aria-label="Book flowchart">
      <header className="book-panel-heading">
        <span>
          <GitFork size={16} /> Flowchart
        </span>
        <div className="book-graph-tools">
          <button
            title="Vertical layout"
            aria-pressed={(layout.direction || "TB") === "TB"}
            onClick={() =>
              onLayout({ ...layout, direction: "TB", positions: {} })
            }
          >
            <ArrowDown size={15} />
          </button>
          <button
            title="Horizontal layout"
            aria-pressed={layout.direction === "LR"}
            onClick={() =>
              onLayout({ ...layout, direction: "LR", positions: {} })
            }
          >
            <ArrowRight size={15} />
          </button>
          <button
            title="Reset node positions"
            onClick={() => {
              onLayout({ ...layout, positions: {} });
              setTimeout(() => void fitView({ padding: 0.18 }), 70);
            }}
          >
            <RotateCcw size={14} />
          </button>
          <details ref={exportMenu}>
            <summary aria-label="Export flowchart">
              <Download size={15} />
            </summary>
            <div className="book-export-menu">
              <button
                disabled={!nodes.length}
                onClick={() => void exportAs("svg")}
              >
                Download SVG
              </button>
              <button
                disabled={!nodes.length}
                onClick={() => void exportAs("png")}
              >
                Download PNG
              </button>
            </div>
          </details>
        </div>
      </header>
      {error && <p role="alert">{error}</p>}
      <div className="book-graph-canvas" ref={viewport}>
        {nodes.length ? (
          <ReactFlow
            nodes={nodes}
            edges={model.edges}
            nodeTypes={nodeTypes}
            nodesConnectable={false}
            deleteKeyCode={null}
            onNodesChange={onNodesChange}
            onNodeDragStop={(_, n) =>
              onLayout({
                ...layout,
                positions: { ...layout.positions, [n.id]: n.position },
              })
            }
            onNodeClick={(_, n) => onSelect(n.id)}
            fitView
            fitViewOptions={{ padding: 0.18, maxZoom: 1.15 }}
            minZoom={0.1}
            maxZoom={2.5}
          >
            <Background gap={18} size={1} color="#9bab9f" />
            <MiniMap pannable zoomable nodeColor="#83a18c" />
            <Controls showInteractive={false} />
          </ReactFlow>
        ) : (
          <div className="book-graph-empty">
            <GitFork size={32} />
            <p>
              Add a heading to your notes
              <br />
              to start the flowchart.
            </p>
          </div>
        )}
      </div>
    </section>
  );
}
export default function Flowchart(props: Props) {
  return (
    <ReactFlowProvider>
      <Canvas {...props} />
    </ReactFlowProvider>
  );
}
