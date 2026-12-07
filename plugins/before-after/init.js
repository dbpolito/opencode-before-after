const plugin = require("@opencode/plugin");
const ui = require("@opencode/ui");
const storage = require("./storage");
const catalog = require("./catalog");
const { description, inputSchema } = require("./input");

module.exports = plugin.defineWindow((ctx) => {
  const { App, Dialog, Images, Layout, Popover, Process, Servers, Sessions, Store, System } = ctx.services;
  const publication = Store.Value("publication", null);
  const changed = ctx.CreateSignal();
  let session;
  /** @type {{ id: string, title: string, baselineRevision: string | null, comparisons: { index: number, archived: boolean, viewport: string, width: number, height: number, preset?: string, viewportSize?: {width: number, height: number} }[] }[]} */
  let reviews = [];
  let listError;
  let listRequest = 0;
  let archived = false;
  let device = "all";
  let zoom = "fit";
  let menuAnchor;
  const expansion = new Map();
  const previews = new Map();
  const pending = new Map();
  const errors = new Map();

  async function run(action, owner, fields) {
    const result = await Process.RunAsync({
      program: "node",
      args: ["-e", storage],
      stdin: JSON.stringify({
        ...fields, action, sessionId: owner.serverId + "\n" + owner.id, dataDir: App.PluginDataDir(),
      }),
      timeout: 20,
    });
    if (!result.ok) {
      throw new Error(result.timedOut ? "Before & After storage timed out." : "Before & After needs Node.js 24+ on PATH. " + (result.error || result.stderr || ""));
    }
    const reply = JSON.parse(result.stdout);
    if (reply.error) throw new Error(reply.error);
    return reply.value;
  }

  function cards() {
    return reviews.flatMap((review) => review.comparisons
      .filter((pair) => pair.archived === archived && catalog.matchesDevice(pair, device))
      .map((pair) => ({ review, pair, id: review.id + ":" + pair.index })),
    );
  }

  function expanded(id, position) {
    return expansion.get(id) ?? position === 0;
  }

  async function loadPair(owner, card, preview) {
    const { id, review, pair } = card;
    const args = { id: review.id, index: pair.index };
    try {
      const [before, after] = await Promise.all([
        run("image", owner, { ...args, side: "before" }),
        run("image", owner, { ...args, side: "after" }),
      ]);
      if (previews.get(id) !== preview) return;
      preview.before = Images.Load("data:image/png;base64," + before, { maxSize: 4096 });
      preview.after = Images.Load("data:image/png;base64," + after, { maxSize: 4096 });
    } catch (error) {
      if (previews.get(id) !== preview) return;
      preview.error = error.message;
    }
    changed.Fire();
  }

  function reconcilePreviews() {
    if (!session) return;
    const needed = new Set();
    cards().forEach((card, position) => {
      if (!expanded(card.id, position)) return;
      needed.add(card.id);
      if (previews.has(card.id)) return;
      const preview = { split: 0.5, before: null, after: null, error: null };
      previews.set(card.id, preview);
      task.spawn(loadPair, session, card, preview);
    });
    for (const id of previews.keys()) {
      if (!needed.has(id)) previews.delete(id);
    }
  }

  function isLocal(routed) {
    return routed && Servers.Endpoint(routed.serverId)?.sameMachine;
  }

  async function refresh() {
    const routed = Sessions.Routed();
    const next = isLocal(routed) ? routed : null;
    const request = ++listRequest;
    if (next?.id !== session?.id || next?.serverId !== session?.serverId) {
      Popover.Close();
      session = next;
      reviews = [];
      listError = null;
      archived = false;
      device = "all";
      zoom = "fit";
      expansion.clear();
      previews.clear();
      pending.clear();
      errors.clear();
      changed.Fire();
    }
    if (!next) return;
    try {
      const saved = await run("list", next);
      if (request !== listRequest) return;
      reviews = saved;
      listError = null;
      if (!catalog.viewOptions(reviews).some((option) => option.id === device)) device = "all";
      if (Layout.PanelState("review", next.id) === "visible") reconcilePreviews();
    } catch (error) {
      if (request !== listRequest) return;
      listError = error.message;
    }
    changed.Fire();
  }

  async function manage({ id, review, pair }, operation) {
    if (!session || pending.has(id)) return;
    const token = {};
    pending.set(id, token);
    errors.delete(id);
    changed.Fire();
    try {
      await run("manage", session, { id: review.id, index: pair.index, operation });
      publication.Set(System.RandomId());
    } catch (error) {
      if (pending.get(id) === token) errors.set(id, error.message);
    } finally {
      if (pending.get(id) === token) {
        pending.delete(id);
        changed.Fire();
      }
    }
  }

  const pill = ctx.AddComposerPill({
    id: "review",
    show: ({ sessionId }) => {
      if (sessionId !== session?.id) return null;
      const label = catalog.pillLabel(reviews);
      return label ? { label } : null;
    },
    run: ({ sessionId }) => Layout.OpenPanel("review", { sessionId, mode: "select" }),
  });
  changed.Connect(() => pill.Refresh());
  Sessions.RoutedChanged.Connect(() => task.spawn(refresh));
  publication.Changed.Connect(() => task.spawn(refresh));
  task.spawn(refresh);

  ctx.AddMcpTool({
    name: "before_after.publish",
    description,
    inputSchema,
    async call(input, context) {
      const target = Sessions.Get(context.sessionId);
      if (!isLocal(target) || !context.directory || target.directory !== context.directory)
        throw new Error("Before & After needs the calling session's local workspace.");
      const review = await run("publish", target, { directory: context.directory, input });
      publication.Set(System.RandomId());
      return { title: review.title, comparisonCount: review.comparisons.length, id: review.id, comparisons: review.comparisons };
    },
  });

  ctx.AddCommand({
    id: "open",
    title: "Before & After: Open panel",
    slash: { name: "before-after" },
    run: () => Layout.OpenPanel("review", { mode: "select" }),
  });

  function menuRow(key, text, run, checked = false, danger = false) {
    const color = danger ? "status-danger" : "text-base";
    return ui.row({
      key, label: text, role: "button", focusable: true, w: "full", h: 28,
      px: 8, gap: 8, radius: 4, align: "center", hover: "surface-hover", onPress: run,
    }, [
      ui.text(text, { color, grow: 1, shrink: true, truncate: true }),
      ...(checked ? [ui.icon("check", { size: 14 })] : []),
    ]);
  }

  ctx.AddPopover({
    id: "review-menu",
    render(view, { data }) {
      const kind = data?.kind;
      const id = data?.id;
      return view.Memo("review-menu", [kind, id, changed.Version()].join(":"), () => {
        let rows;
        if (kind === "actions") {
          const card = cards().find((item) => item.id === id);
          if (!card) return null;
          rows = [
            menuRow(archived ? "restore-file" : "archive-file", archived ? "Restore" : "Archive", () => {
              Popover.Close();
              task.spawn(manage, card, archived ? "restore" : "archive");
            }),
            menuRow("delete-file", "Delete…", () => {
              Popover.Close();
              task.spawn(confirmDelete, card);
            }, false, true),
          ];
        } else {
          const isDevice = kind === "device";
          const options = isDevice ? catalog.viewOptions(reviews) : catalog.zooms;
          rows = options.map((option) => menuRow(kind + "-" + option.id, option.label, () => {
            Popover.Close();
            if (isDevice) {
              device = option.id;
              reconcilePreviews();
            } else zoom = option.id;
            changed.Fire();
          }, option.id === (isDevice ? device : zoom)));
        }
        const width = kind === "device" ? 244 : 144;
        return ui.col({ w: width, maxH: 320, scrollY: true, pad: 4, radius: 6, fill: "bg-base", shadow: "floating" }, rows);
      });
    },
  });

  function openMenu(kind, anchorKey, id) {
    if (menuAnchor === anchorKey && Popover.IsOpen("review-menu")) {
      Popover.Close();
      return;
    }
    menuAnchor = anchorKey;
    Popover.Open({ id: "review-menu", anchorKey, triggerKey: anchorKey, gap: 4, align: id ? "end" : "start", data: { kind, id } });
  }

  async function confirmDelete(card) {
    const owner = session;
    const confirmed = await Dialog.ConfirmAsync({
      title: "Delete comparison?",
      body: "This removes the before and after PNGs and cannot be undone.",
      confirmLabel: "Delete permanently",
      destructive: true,
    });
    if (confirmed && session === owner) await manage(card, "delete");
  }

  function toolbar() {
    const options = catalog.viewOptions(reviews);
    const deviceLabel = options.find((option) => option.id === device)?.label;
    const zoomLabel = catalog.zooms.find((option) => option.id === zoom)?.label;
    const collection = (value) => {
      Popover.Close();
      archived = value;
      reconcilePreviews();
      changed.Fire();
    };
    return ui.col({ w: "full", px: 16, py: 12, fill: "bg-base", shrink: false }, [
      ui.row({ key: "review-toolbar", gap: 6, wrap: true }, [
        ui.button({ key: "show-active", text: "Active", size: "small", pressed: !archived, onPress: () => collection(false) }),
        ui.button({ key: "show-archived", text: "Archived", size: "small", pressed: archived, onPress: () => collection(true) }),
        ui.button({
          key: "device-menu", label: "Device presets", text: "Device: " + deviceLabel + " ▾", size: "small",
          onPress: () => openMenu("device", "device-menu"),
        }),
        ui.button({
          key: "zoom-menu", label: "Canvas size", text: "Canvas: " + zoomLabel + " ▾", size: "small",
          onPress: () => openMenu("zoom", "zoom-menu"),
        }),
      ]),
    ]);
  }

  function canvas(id, pair, preview, props) {
    if (!preview) return ui.text("Loading screenshots…", { color: "text-weak" });
    const before = preview.before && Images.State(preview.before).status;
    const after = preview.after && Images.State(preview.after).status;
    if (preview.error || before === "failed" || after === "failed")
      return ui.text(preview.error || "The saved screenshots could not be decoded.", { color: "text-weak", wrap: true });
    if (before !== "loaded" || after !== "loaded") return ui.text("Loading screenshots…", { color: "text-weak" });
    const ratio = pair.width / pair.height;
    const availableWidth = Math.max(1, props.width - 56);
    const fitWidth = Math.min(availableWidth, Math.max(220, props.height - 230) * ratio);
    const width = zoom === "fit" ? fitWidth : zoom === "width" ? availableWidth : pair.width * Number(zoom) / 100;
    const height = width / ratio;
    const edge = width * preview.split;
    const setSplit = (fraction) => {
      if (typeof fraction !== "number" || previews.get(id) !== preview) return;
      preview.split = Math.max(0, Math.min(1, fraction));
      changed.Fire();
    };
    /** @type {UiImageProps} */
    const size = { w: width, h: height, fit: "fill", placeholder: "surface-1" };
    const labels = ui.row({ w: width, justify: "between" }, [
      ui.text("Before", { color: "text-weak" }), ui.text("After", { color: "text-weak" }),
    ]);
    const comparison = ui.box({
      key: "comparison",
      w: width, h: height, clip: true, cursor: "ew-resize", hoverGroup: true,
      onDrag: ({ fx, cancelled }) => { if (!cancelled) setSplit(fx); },
    }, [
      ui.image({ ...size, image: preview.after, label: "After" }),
      ui.box({ w: edge, h: height, clip: true, fill: "surface-1", pin: { left: 0, top: 0 } }, [
        ui.image({ ...size, image: preview.before, label: "Before", pin: { left: 0, top: 0 } }),
      ]),
      ui.box({
        key: "comparison-divider",
        w: 1, h: height, fill: ui.hex("#ffffffa6"), outline: ui.hex("#00000030"),
        pin: { left: Math.max(0, Math.min(width - 1, edge - 0.5)), top: 0 },
      }),
      ui.box({
        key: "comparison-handle",
        w: 20, h: 20, radius: 10, fill: ui.hex("#ffffff38"), border: ui.hex("#ffffffb3"),
        outline: ui.hex("#00000030"), revealOnHover: true,
        pin: { left: Math.max(0, Math.min(width - 20, edge - 10)), top: Math.max(0, height / 2 - 10) },
      }),
    ]);
    return ui.col({ w: "full", gap: 8 }, [
      ui.col({ key: "canvas-scroll", w: "full", scrollX: true }, [
        ui.col({ w: Math.max(width, availableWidth), align: "center", gap: 8 }, [labels, comparison]),
      ]),
      ui.row({ justify: "center", gap: 6, wrap: true }, [
        ui.button({ text: "Before", size: "small", onPress: () => setSplit(1) }),
        ui.button({ text: "Split", size: "small", onPress: () => setSplit(0.5) }),
        ui.button({ text: "After", size: "small", onPress: () => setSplit(0) }),
      ]),
    ]);
  }

  function comparisonCard(card, position, props) {
    const { review, pair, id } = card;
    const title = review.title + " · " + pair.viewport;
    const open = expanded(id, position);
    const busy = pending.has(id);
    const actionKey = "file-actions-" + id;
    const header = ui.row({ key: "file-header", w: "full", gap: 8, align: "center" }, [
      ui.row({
        key: "file-toggle-" + id, role: "button", label: (open ? "Collapse " : "Expand ") + title,
        focusable: true, hover: "surface-1", radius: 4, align: "center", cursor: "pointer",
        grow: 1, shrink: true, px: 6, h: 28, gap: 8,
        onPress: () => {
          expansion.set(id, !open);
          reconcilePreviews();
          changed.Fire();
        },
      }, [
        ui.text(open ? "▾" : "▸", { color: "text-weak" }),
        ui.text(review.title, { weight: "semibold", truncate: true, grow: 1, shrink: true }),
        ui.text(pair.viewport, { color: "text-weak", size: 12, truncate: true, maxW: Math.max(64, Math.min(220, props.width * 0.35)) }),
      ]),
      ui.iconButton({
        key: actionKey, label: "Actions for " + title, icon: "outline-dots", size: "small",
        disabled: busy, onPress: () => openMenu("actions", actionKey, id),
      }),
    ]);
    const children = [header];
    const error = errors.get(id);
    if (error) children.push(ui.text(error, { wrap: true, color: "status-danger" }));
    if (open) {
      const meta = [catalog.imageDimensions(pair), review.baselineRevision && "Baseline: " + review.baselineRevision]
        .filter(Boolean).join(" · ");
      if (meta) children.push(ui.text(meta, { color: "text-weak", size: 12, wrap: true }));
      children.push(canvas(id, pair, previews.get(id), props));
    }
    return ui.col({ key: id, w: "full", pad: 10, gap: 8, border: "border-base", radius: 8 }, children);
  }

  ctx.AddPanel({
    id: "review",
    title: "Before & After",
    wide: true,
    mobile: { title: "Before & After", kind: "drawer", order: 40 },
    onFocus: () => {
      reconcilePreviews();
      task.spawn(refresh);
    },
    render(view, props) {
      const ownSession = props.sessionId === session?.id;
      const imageStates = Array.from(previews.values()).flatMap((preview) =>
        [preview.before, preview.after].map((image) => image && Images.State(image).status),
      );
      return view.Memo("review", [props.sessionId, props.width, props.height, changed.Version(), ...imageStates].join(":"), () => {
        if (!ownSession) return ui.text("Before & After is available in local sessions.", { color: "text-weak", wrap: true });
        const visible = cards();
        const contents = visible.length ? visible.map((card, i) => comparisonCard(card, i, props)) : [
          ui.text(listError || (device !== "all" ? "No comparisons match this device."
            : archived ? "No archived comparisons." : "No active comparisons for this session."), { color: "text-weak", wrap: true }),
        ];
        return ui.col({ w: "full", h: "full" }, [
          toolbar(),
          ui.col({ key: "files", w: "full", grow: 1, shrink: true, scrollY: true, px: 16, py: 12, gap: 10 }, contents),
        ]);
      });
    },
  });
  ctx.Disposing.Connect(() => previews.clear());
});
