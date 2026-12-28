"use client";
/** The drawing table: a large surface with four sheets. You can drag it, zoom it and fly to a sheet. */

import { type ReactNode, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState } from "react";

export const SHEETS = [
  { id: "plan", name: "Plan" },
  { id: "evidence", name: "Evidence" },
  { id: "prototype", name: "Prototype" },
  { id: "quality", name: "Search quality" },
] as const;
export type SheetId = (typeof SHEETS)[number]["id"];

export type Leader = { from: string; to: string; origin: string; active: boolean };
export type CanvasHandle = { flyTo(sheet: SheetId | "all"): void };

type Camera = { x: number; y: number; zoom: number };
type Box = { id: SheetId; x: number; y: number; width: number; height: number };

const EDGE = 36;
const [SMALLEST, LARGEST] = [0.12, 2];
const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

type Props = {
  sheets: Record<SheetId, ReactNode>;
  leaders: Leader[];
  current: SheetId;
  onCurrent(sheet: SheetId): void;
  handle: React.Ref<CanvasHandle>;
};

export function Canvas({ sheets, leaders, current, onCurrent, handle }: Props) {
  const view = useRef<HTMLDivElement>(null);
  const world = useRef<HTMLDivElement>(null);
  const [camera, setCamera] = useState<Camera>({ x: 0, y: 0, zoom: 0.8 });
  const [flying, setFlying] = useState(false);
  const [boxes, setBoxes] = useState<Box[]>([]);
  const [lines, setLines] = useState<{ key: string; path: string; origin: string; active: boolean }[]>([]);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const cameraNow = useRef(camera);
  cameraNow.current = camera;

  const measure = useCallback(() => {
    if (!world.current || !view.current) return;
    setSize({ width: view.current.clientWidth, height: view.current.clientHeight });
    setBoxes(
      SHEETS.map(({ id }) => {
        const el = world.current!.querySelector<HTMLElement>(`[data-sheet="${id}"]`)!;
        return { id, x: el.offsetLeft, y: el.offsetTop, width: el.offsetWidth, height: el.offsetHeight };
      }),
    );
  }, []);

  // Where a leader line starts and ends, measured on the table and not on the screen.
  const drawLines = useCallback(() => {
    const base = world.current?.getBoundingClientRect();
    if (!base || !world.current) return;
    const scale = base.width / world.current.offsetWidth || 1;
    const at = (id: string, side: "right" | "middle") => {
      const box = world.current!.querySelector(`[data-anchor="${id}"]`)?.getBoundingClientRect();
      if (!box) return null;
      return {
        x: ((side === "right" ? box.right : box.left + box.width / 2) - base.left) / scale,
        y: (box.top + box.height / 2 - base.top) / scale,
      };
    };
    setLines(
      leaders.flatMap((l) => {
        const [a, b] = [at(l.from, "right"), at(l.to, "middle")];
        if (!a || !b) return [];
        const bend = Math.max(120, (b.x - a.x) / 2);
        const path = `M${a.x} ${a.y}C${a.x + bend} ${a.y} ${b.x - bend} ${b.y} ${b.x} ${b.y}`;
        return [{ key: `${l.from}-${l.to}`, path, origin: l.origin, active: l.active }];
      }),
    );
  }, [leaders]);

  useLayoutEffect(() => {
    measure();
    drawLines();
    const watch = new ResizeObserver(() => {
      measure();
      drawLines();
    });
    watch.observe(view.current!);
    for (const el of world.current!.querySelectorAll("[data-sheet]")) watch.observe(el);
    return () => watch.disconnect();
  }, [measure, drawLines]);

  const target = useCallback(
    (sheet: SheetId | "all"): Camera | null => {
      if (!boxes.length || !size.width) return null;
      if (sheet === "all") {
        const width = Math.max(...boxes.map((b) => b.x + b.width));
        const height = Math.max(...boxes.map((b) => b.y + b.height));
        const zoom = clamp(Math.min((size.width - 2 * EDGE) / width, (size.height - 130) / height), SMALLEST, 1);
        return { zoom, x: (size.width - width * zoom) / 2, y: 60 + (size.height - 130 - height * zoom) / 2 };
      }
      const box = boxes.find((b) => b.id === sheet)!;
      const zoom = clamp((size.width - 2 * EDGE) / box.width, SMALLEST, 1.1);
      return { zoom, x: (size.width - box.width * zoom) / 2 - box.x * zoom, y: 76 - box.y * zoom };
    },
    [boxes, size],
  );

  const flyTo = useCallback(
    (sheet: SheetId | "all") => {
      const next = target(sheet);
      if (!next) return;
      setFlying(true);
      setCamera(next);
      if (sheet !== "all") onCurrent(sheet);
    },
    [target, onCurrent],
  );
  useImperativeHandle(handle, () => ({ flyTo }), [flyTo]);

  // Show the first sheet as soon as the sizes are known, and fit again when the window changes.
  const fitted = useRef("");
  useEffect(() => {
    const key = `${size.width}x${size.height}`;
    if (fitted.current === key) return;
    const next = target(current);
    if (!next) return;
    fitted.current = key;
    setCamera(next);
  }, [size, target, current]);

  // Remember which sheet is in the middle, so that the index is right after dragging.
  const settle = useCallback(
    (now: Camera) => {
      const x = (size.width / 2 - now.x) / now.zoom;
      const y = (size.height / 2 - now.y) / now.zoom;
      const inside = boxes.find((b) => x >= b.x && x <= b.x + b.width && y >= b.y && y <= b.y + b.height);
      if (inside && inside.id !== current) onCurrent(inside.id);
    },
    [boxes, size, current, onCurrent],
  );

  const move = useCallback(
    (change: (old: Camera) => Camera) => {
      setFlying(false);
      const next = change(cameraNow.current);
      // Never lose the sheets: some part of the table always stays in view.
      const width = Math.max(...boxes.map((b) => b.x + b.width), 1) * next.zoom;
      const height = Math.max(...boxes.map((b) => b.y + b.height), 1) * next.zoom;
      const safe = { ...next, x: clamp(next.x, 160 - width, size.width - 160), y: clamp(next.y, 160 - height, size.height - 160) };
      cameraNow.current = safe;
      setCamera(safe);
      settle(safe);
    },
    [boxes, size, settle],
  );

  const zoomBy = useCallback(
    (factor: number, at?: { x: number; y: number }) =>
      move((old) => {
        const zoom = clamp(old.zoom * factor, SMALLEST, LARGEST);
        const { x, y } = at ?? { x: size.width / 2, y: size.height / 2 };
        return { zoom, x: x - ((x - old.x) / old.zoom) * zoom, y: y - ((y - old.y) / old.zoom) * zoom };
      }),
    [move, size],
  );

  // React cannot stop the page from zooming here, so this listener is added by hand.
  useEffect(() => {
    const el = view.current!;
    const wheel = (event: WheelEvent) => {
      if (matchMedia("(max-width: 900px)").matches) return;
      const inner = (event.target as HTMLElement).closest<HTMLElement>("[data-scroll]");
      if (inner && !event.ctrlKey && inner.scrollHeight > inner.clientHeight) return;
      event.preventDefault();
      const box = el.getBoundingClientRect();
      if (event.ctrlKey || event.metaKey) {
        zoomBy(Math.exp(-event.deltaY * 0.01), { x: event.clientX - box.left, y: event.clientY - box.top });
      } else {
        move((old) => ({ ...old, x: old.x - event.deltaX, y: old.y - event.deltaY }));
      }
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, [move, zoomBy]);

  // When the keyboard moves to something outside the view, bring it into view.
  function follow(event: React.FocusEvent) {
    if (!(event.target as HTMLElement).matches(":focus-visible")) return;
    const box = event.target.getBoundingClientRect();
    const frame = view.current!.getBoundingClientRect();
    const dx = box.left < frame.left + 20 ? frame.left + 60 - box.left : box.right > frame.right - 20 ? frame.right - 60 - box.right : 0;
    const dy = box.top < frame.top + 76 ? frame.top + 120 - box.top : box.bottom > frame.bottom - 90 ? frame.bottom - 140 - box.bottom : 0;
    if (dx || dy) {
      move((old) => ({ ...old, x: old.x + dx, y: old.y + dy }));
      setFlying(true);
    }
  }

  function drag(event: React.PointerEvent) {
    const on = event.target as HTMLElement;
    if (event.button !== 0 || on.closest("button, a, input, textarea, select, label, [data-scroll], [data-text]")) return;
    let last = { x: event.clientX, y: event.clientY };
    const step = (e: PointerEvent) => {
      move((old) => ({ ...old, x: old.x + e.clientX - last.x, y: old.y + e.clientY - last.y }));
      last = { x: e.clientX, y: e.clientY };
    };
    const stop = () => {
      window.removeEventListener("pointermove", step);
      window.removeEventListener("pointerup", stop);
      window.removeEventListener("pointercancel", stop);
      view.current?.classList.remove("dragging");
    };
    window.addEventListener("pointermove", step);
    window.addEventListener("pointerup", stop);
    window.addEventListener("pointercancel", stop);
    view.current?.classList.add("dragging");
  }

  const [width, height] = [Math.max(...boxes.map((b) => b.x + b.width), 1), Math.max(...boxes.map((b) => b.y + b.height), 1)];
  const { x, y, zoom } = camera;
  return (
    <div
      className="view"
      ref={view}
      onPointerDown={drag}
      onFocus={follow}
      onScroll={(e) => e.target === view.current && view.current.scrollTo(0, 0)}
      style={{ backgroundPosition: `${x}px ${y}px`, backgroundSize: `${40 * zoom * (zoom < 0.4 ? 4 : 1)}px ${40 * zoom * (zoom < 0.4 ? 4 : 1)}px` }}
    >
      <div
        className={flying ? "world flying" : "world"}
        ref={world}
        style={{ transform: `translate(${x}px, ${y}px) scale(${zoom})` }}
        onTransitionEnd={(e) => e.target === world.current && setFlying(false)}
      >
        {SHEETS.map(({ id, name }) => (
          <section key={id} data-sheet={id} className={id === current ? "sheet current" : "sheet"} aria-label={name}>
            {sheets[id]}
          </section>
        ))}
        <svg className={`leaders ${zoom < 0.5 ? "far" : current}`} width={width} height={height} aria-hidden="true">
          {lines.map((l) => (
            <path key={l.key} d={l.path} className={`${l.origin}${l.active ? " active" : ""}`} pathLength={1} />
          ))}
        </svg>
      </div>

      <nav className="index" aria-label="Sheets">
        <svg className="minimap" viewBox={`0 0 ${width} ${height}`} aria-hidden="true" preserveAspectRatio="xMidYMid meet">
          {boxes.map((b) => (
            <rect key={b.id} x={b.x} y={b.y} width={b.width} height={b.height} className={b.id === current ? "here" : ""} onClick={() => flyTo(b.id)} />
          ))}
          <rect className="window" x={-x / zoom} y={-y / zoom} width={size.width / zoom} height={size.height / zoom} />
        </svg>
        {SHEETS.map(({ id, name }, i) => (
          <button key={id} type="button" aria-current={id === current ? "true" : undefined} onClick={() => flyTo(id)}>
            <kbd>{i + 1}</kbd> {name}
          </button>
        ))}
        <span className="zoom">
          <button type="button" aria-label="Zoom out" onClick={() => zoomBy(0.8)}>−</button>
          <button type="button" onClick={() => flyTo("all")}><kbd>0</kbd> See all</button>
          <button type="button" aria-label="Zoom in" onClick={() => zoomBy(1.25)}>+</button>
        </span>
      </nav>
    </div>
  );
}
