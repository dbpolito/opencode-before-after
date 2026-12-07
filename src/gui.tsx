import { Command, ComposerPill, MenuItem, Panel, Plugin, Style, type MountedSession } from "@opencode/plugin/gui";
import { For, Show, createEffect, createMemo, createResource, createSignal, onCleanup } from "solid-js";
import catalog from "../plugins/before-after/catalog.js";
import { VisualReview, type Operation, type Review } from "./rpc";
import css from "./style.css?inline";

const imageUrl = (image: string) => "data:image/png;base64," + image;

function Comparison(props: { session: MountedSession; review: Review; pair: Review["comparisons"][number]; zoom: string }) {
  const [split, setSplit] = createSignal(50);
  const source = () => ({
    client: props.session.server.client,
    location: props.session.location,
    sessionId: props.session.id,
    id: props.review.id,
    index: props.pair.index,
  });
  const [images] = createResource(source, async ({ client, location, ...input }) => {
    try {
      const rpc = client.rpc(VisualReview);
      const [before, after] = await Promise.all([
        rpc.image({ ...input, side: "before" }, { location }),
        rpc.image({ ...input, side: "after" }, { location }),
      ]);
      return { before, after, error: undefined };
    } catch {
      return { error: "The saved screenshots could not be loaded." };
    }
  });
  const pair = () => props.pair;
  const canvasWidth = () => props.zoom === "width" ? "100%"
    : props.zoom === "fit" ? `min(100%, calc(max(220px, 100cqh - 220px) * ${pair().width / pair().height}))`
    : `${pair().width * Number(props.zoom) / 100}px`;
  return (
    <Show when={!images.loading && images()} fallback={<p role="status">Loading screenshots…</p>}>
      {(result) => (
        <Show when={result().before && result().after} fallback={<p role="alert">{result().error}</p>}>
          <div class="before-after-stage">
            <div class="before-after-comparison" style={{ width: canvasWidth() }}>
              <div class="before-after-labels" aria-hidden="true"><span>Before</span><span>After</span></div>
              <div class="before-after-image" style={{ "aspect-ratio": `${pair().width} / ${pair().height}`, "--split": `${split()}%` }}>
                <img src={imageUrl(result().after!)} alt="After" draggable={false} />
                <div class="before-after-before">
                  <img src={imageUrl(result().before!)} alt="Before" draggable={false} />
                </div>
                <div class="before-after-divider" aria-hidden="true" />
                <div class="before-after-handle" aria-hidden="true" />
                <input
                  type="range"
                  aria-label="Before and after divider"
                  aria-valuetext={`${split()}% before, ${100 - split()}% after`}
                  min="0"
                  max="100"
                  value={split()}
                  onInput={(event) => setSplit(event.currentTarget.valueAsNumber)}
                />
              </div>
            </div>
          </div>
        </Show>
      )}
    </Show>
  );
}

type Pair = Review["comparisons"][number];

function ReviewCard(props: {
  session: MountedSession;
  review: Review;
  pair: Pair;
  zoom: string;
  archived: boolean;
  expanded: boolean;
  toggle: () => void;
  refresh: () => unknown;
}) {
  const dimensions = () => catalog.imageDimensions(props.pair);
  const [menu, setMenu] = createSignal(false);
  const [confirm, setConfirm] = createSignal(false);
  const [pending, setPending] = createSignal(false);
  const [error, setError] = createSignal("");

  async function manage(operation: Operation) {
    if (pending()) return;
    setMenu(false);
    setPending(true);
    setError("");
    try {
      const session = props.session;
      await session.server.client.rpc(VisualReview).manage({
        sessionId: session.id, id: props.review.id, index: props.pair.index, operation,
      }, { location: session.location });
      setConfirm(false);
      await props.refresh();
    } catch (error) {
      setError(error instanceof Error ? error.message : "Could not update comparison.");
    } finally {
      setPending(false);
    }
  }

  return (
    <article class="before-after-card">
      <header class="before-after-card-header">
        <button type="button" class="before-after-card-title" aria-expanded={props.expanded} onClick={props.toggle}>
          <span aria-hidden="true">{props.expanded ? "▾" : "▸"}</span>
          <strong>{props.review.title}</strong>
          <span class="before-after-viewport">{props.pair.viewport}</span>
        </button>
        <div class="before-after-menu-anchor" onKeyDown={(event) => {
          if (event.key === "Escape" && menu()) {
            setMenu(false);
            event.currentTarget.querySelector("button")?.focus();
          }
        }}>
          <button
            type="button" class="before-after-more" aria-label={`Actions for ${props.review.title} · ${props.pair.viewport}`}
            aria-expanded={menu()} disabled={pending()} onClick={() => setMenu(!menu())}
          >⋯</button>
          <Show when={menu()}>
            <div class="before-after-menu" aria-label="Comparison actions">
              <button type="button" onClick={() => void manage(props.archived ? "restore" : "archive")}>
                {props.archived ? "Restore" : "Archive"}
              </button>
              <button type="button" onClick={() => { setMenu(false); setConfirm(true); }}>Delete…</button>
            </div>
          </Show>
        </div>
      </header>
      <Show when={error()}><p class="before-after-message" role="alert">{error()}</p></Show>
      <Show when={confirm()}>
        <div class="before-after-confirm" role="group" aria-label="Confirm deletion">
          <p>Delete this comparison and both saved PNGs? This cannot be undone.</p>
          <div class="before-after-actions">
            <button type="button" disabled={pending()} onClick={() => setConfirm(false)}>Cancel</button>
            <button type="button" disabled={pending()} onClick={() => void manage("delete")}>Delete permanently</button>
          </div>
        </div>
      </Show>
      <Show when={props.expanded}>
        <div class="before-after-card-body">
          <Show when={dimensions() || props.review.baselineRevision}>
            <div class="before-after-meta">
              <Show when={dimensions()}>{(size) => <span>{size()}</span>}</Show>
              <Show when={props.review.baselineRevision}>{(revision) => <span>Baseline: {revision()}</span>}</Show>
            </div>
          </Show>
          <Comparison session={props.session} review={props.review} pair={props.pair} zoom={props.zoom} />
        </div>
      </Show>
    </article>
  );
}

function ReviewPanel(props: { session: MountedSession; reviews: Review[]; loading: boolean; error?: string; refresh: () => unknown }) {
  const [archived, setArchived] = createSignal(false);
  const [device, setDevice] = createSignal("all");
  const [zoom, setZoom] = createSignal("fit");
  const [expansion, setExpansion] = createSignal<Record<string, boolean>>({});
  const options = createMemo(() => catalog.viewOptions(props.reviews));
  const currentDevice = () => options().some((option) => option.id === device()) ? device() : "all";
  const cards = createMemo(() => props.reviews.flatMap((review) => review.comparisons
    .filter((pair) => pair.archived === archived() && catalog.matchesDevice(pair, currentDevice()))
    .map((pair) => ({ review, pair, key: `${review.id}:${pair.index}` })),
  ));

  createEffect(() => {
    props.session.key;
    setArchived(false);
    setDevice("all");
    setZoom("fit");
    setExpansion({});
  });

  return (
    <section class="before-after-panel" aria-label="Before & After">
      <div class="before-after-toolbar">
        <div class="before-after-collection" role="group" aria-label="Collection">
          <button type="button" aria-pressed={!archived()} onClick={() => setArchived(false)}>Active</button>
          <button type="button" aria-pressed={archived()} onClick={() => setArchived(true)}>Archived</button>
        </div>
        <label>Device
          <select aria-label="Device" value={currentDevice()} onChange={(e) => setDevice(e.currentTarget.value)}>
            <For each={options()}>{(option) => <option value={option.id}>{option.label}</option>}</For>
          </select>
        </label>
        <label>Canvas size
          <select aria-label="Canvas size" value={zoom()} onChange={(e) => setZoom(e.currentTarget.value)}>
            <For each={catalog.zooms}>{(option) => <option value={option.id}>{option.label}</option>}</For>
          </select>
        </label>
      </div>
      <div class="before-after-list">
        <For each={cards()} fallback={<p role="status">{props.error ?? (props.loading ? "Loading comparisons…" : currentDevice() !== "all"
          ? "No comparisons match this device." : archived() ? "No archived comparisons." : "No active comparisons for this session.")}</p>}>
          {({ review, pair, key }, position) => {
            const expanded = () => expansion()[key] ?? position() === 0;
            return <ReviewCard
              session={props.session}
              review={review}
              pair={pair}
              zoom={zoom()}
              archived={archived()}
              expanded={expanded()}
              toggle={() => setExpansion({ ...expansion(), [key]: !expanded() })}
              refresh={props.refresh}
            />;
          }}
        </For>
      </div>
    </section>
  );
}

export default Plugin.define({
  setup(ctx) {
    const session = () => {
      const current = ctx.sessions.current();
      return current?.server.local && !current.pending && current.location ? current : undefined;
    };
    const source = createMemo(() => {
      const current = session();
      return current && { key: current.key, sessionId: current.id, client: current.server.client, location: current.location };
    });
    const [saved, { refetch }] = createResource(source, async ({ key, sessionId, client, location }) => {
      try {
        const reviews = await client.rpc(VisualReview).list({ sessionId }, { location });
        return { key, reviews, error: undefined };
      } catch {
        return { key, reviews: [], error: "Before & After storage is unavailable." };
      }
    });
    createEffect(() => {
      const current = source();
      if (!current) return;
      onCleanup(current.client.rpc(VisualReview).events.on("published", ({ data }) => {
        if (data.sessionId === current.sessionId) void refetch();
      }));
    });

    const forSession = (current: MountedSession) => saved()?.key === current.key ? saved() : undefined;
    const open = (current: MountedSession) => ctx.layout.open(`${ctx.id}:review`, current, { tab: "select" });
    ctx.add(Style, css);
    ctx.add(ComposerPill, {
      id: "review",
      show(props) {
        const label = catalog.pillLabel(forSession(props.session)?.reviews ?? []);
        if (label) return {
          label,
          run: () => open(props.session),
        };
      },
    });
    ctx.add(Command, () => ({
      id: "open",
      title: "Before & After: Open panel",
      slash: { name: "before-after" },
      enabled: !!session(),
      run: () => { const current = session(); if (current) open(current); },
    }));
    ctx.add(MenuItem, (): MenuItem | undefined => session() ? ({
      menu: "session.panel",
      id: "open",
      title: "Before & After",
      run: () => { const current = session(); if (current) open(current); },
    }) : undefined);
    ctx.add(Panel, {
      id: "review",
      region: "side",
      wide: true,
      list: (input) => input.open.includes("review") ? [{ id: "review", title: "Before & After", closable: "compact" }] : [],
      render: (props) => <ReviewPanel session={props.session} reviews={forSession(props.session)?.reviews ?? []} loading={saved.loading} error={forSession(props.session)?.error} refresh={refetch} />,
    });
  },
});
