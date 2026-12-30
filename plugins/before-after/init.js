const plugin = require("@opencode/plugin");
const ui = require("@opencode/ui");
const timeline = require("./timeline");
const captures = require("./captures");

module.exports = plugin.defineWindow((ctx) => {
  const { Dialog, Images, Server, Sessions } = ctx.services;
  const changed = ctx.CreateSignal();
  const blocks = new Map();
  let gallery;
  let bounds;
  let serial = 0;

  // Dialog props omit the window dimensions.
  ctx.AddSlot({
    id: "window-size", at: "window.overlay",
    render(_view, props) {
      bounds = { width: props.width, height: props.height };
      return null;
    },
  });

  function release() {
    for (const block of blocks.values()) {
      for (const pair of block.pairs) {
        if (pair.beforeImage) Images.Release(pair.beforeImage);
        if (pair.afterImage) Images.Release(pair.afterImage);
      }
    }
    blocks.clear();
    gallery = undefined;
  }
  ctx.Disposing.Connect(release);
  Sessions.RoutedChanged.Connect(() => {
    if (Dialog.IsOpen("gallery")) Dialog.Close();
    release();
    changed.Fire();
  });

  async function load(block) {
    const active = () => {
      const routed = Sessions.Routed();
      return blocks.get(block.code) === block && routed?.id === block.owner.id &&
        routed.serverId === block.owner.serverId && routed.directory === block.owner.directory;
    };
    for (const pair of block.pairs) {
      if (!active()) return;
      try {
        if (block.remote) {
          const loadImage = path => Images.Load(captures.remoteSource(Server, block.owner.directory, path));
          pair.beforeImage = loadImage(pair.before);
          pair.afterImage = loadImage(pair.after);
        } else {
          const result = await captures.load(ctx.services, block.owner, pair, active);
          if (!active()) return;
          pair.beforeImage = Images.FromEncoded(result.before);
          pair.afterImage = Images.FromEncoded(result.after);
          pair.save = result.save;
        }
        if (!pair.beforeImage || !pair.afterImage) throw new Error("Unable to decode these PNGs.");
      } catch (error) {
        pair.save = undefined;
        pair.error = error.message;
      }
      changed.Fire();
    }
  }

  function status(pair) {
    if (pair.error) return "failed";
    if (!pair.beforeImage || !pair.afterImage) return "loading";
    const states = [Images.State(pair.beforeImage), Images.State(pair.afterImage)];
    const failed = states.findIndex(state => state.status === "failed");
    if (failed !== -1) {
      pair.save = undefined;
      pair.error = "Cannot load screenshot: " + (failed === 0 ? pair.before : pair.after);
      return "failed";
    }
    if (!states.every(state => state.status === "loaded")) return "loading";
    if (!pair.ready) {
      try {
        Object.assign(pair, captures.imageSize(states[0], states[1]));
        pair.ready = true;
      } catch (error) {
        pair.save = undefined;
        pair.error = error.message;
        return "failed";
      }
    }
    // Save only after both PNGs have decoded. Drop the byte buffers once saved.
    if (pair.save) {
      const save = pair.save;
      pair.save = undefined;
      task.spawn(async () => {
        try {
          await save();
        } catch (error) {
          pair.warning = "Keep the original files. Local save failed: " + error.message;
          changed.Fire();
        }
      });
    }
    return "loaded";
  }

  function comparison(pair, width, height, thumbnail) {
    const state = status(pair);
    if (state !== "loaded") return ui.col({
      w: "full", h: height, pad: 8, justify: "center", align: "center", fill: "surface-1", radius: 6,
    }, [ui.text(pair.error || "Loading screenshots…", { color: "text-weak", wrap: true })]);
    const split = thumbnail ? 0.5 : pair.split;
    const size = { w: "full", h: height, fit: thumbnail ? "cover" : "contain", placeholder: "surface-1" };
    return ui.box({
      key: (thumbnail ? "tile-" : "gallery-") + pair.key,
      w: thumbnail ? "full" : width, h: height, clip: true, radius: 6, hoverGroup: true,
      ...(!thumbnail && {
        cursor: "ew-resize",
        onDrag: ({ fx, cancelled }) => {
          if (!cancelled && typeof fx === "number") setSplit(pair, fx);
        },
      }),
    }, [
      ui.image({ ...size, image: pair.afterImage, label: "After" }),
      // Both sides stay at the same scale while the clipping region moves.
      ui.box({ w: split * 100 + "%", h: height, pin: { left: 0, top: 0 } }, [
        ...(split ? [ui.box({ w: "full", h: height, clip: true }, [
          ui.image({ ...size, w: 100 / split + "%", image: pair.beforeImage, label: "Before", pin: { left: 0, top: 0 } }),
        ])] : []),
        ui.box({
          w: 1, h: height, fill: ui.hex("#ffffffcc"), outline: ui.hex("#00000030"),
          pin: { right: 0, top: 0 },
        }),
        ui.box({
          w: 20, h: 20, radius: 10, fill: ui.hex("#242424aa"), border: ui.hex("#ffffffcc"),
          align: "center", justify: "center", outline: ui.hex("#00000030"), revealOnHover: true,
          pin: { right: -10, top: height / 2 - 10 },
        }, [ui.text("↔", { color: ui.hex("#ffffff"), size: 12 })]),
      ]),
    ]);
  }

  function setSplit(pair, fraction) {
    pair.split = Math.max(0, Math.min(1, fraction));
    changed.Fire();
  }

  function label(pair) {
    return pair.viewport || (pair.ready ? `${pair.width}×${pair.height}` : pair.before);
  }

  function thumbnails(view, block) {
    const width = Math.max(160, Math.min(696, (bounds?.width || 768) - 34));
    const version = [width, ...block.pairs.flatMap(pair => [status(pair), pair.width, pair.height, pair.warning])];
    return view.Memo("inline:" + block.id, version.join(":"), () => {
      const rows = timeline.rows(block.pairs, width);
      const warning = block.pairs.find(pair => pair.warning)?.warning;
      return ui.col({ w: "full", gap: 4 }, [
        ...rows.map(({ height, tiles }) =>
          ui.row({ w: "full", h: height, gap: 4, maxW: tiles.length === 1 ? height * tiles[0].weight : width },
            tiles.map(({ pair, weight }) =>
              ui.box({
                key: "inline-" + pair.key, w: 0, grow: weight, h: height, radius: 6, clip: true,
                role: "button", focusable: true, cursor: "pointer", help: label(pair),
                label: "Open comparison: " + label(pair),
                onPress: () => {
                  gallery = { block, index: pair.index, zoom: 1 };
                  Dialog.Open("gallery");
                  changed.Fire();
                },
              }, [comparison(pair, width, height, true)]),
            ),
          ),
        ),
        ...(warning ? [ui.text(warning, { color: "text-weak", wrap: true })] : []),
      ]);
    });
  }

  ctx.AddCodeBlock({
    id: "comparison", languages: ["before-after"],
    render(view, { code, sessionId, streaming }) {
      if (streaming || !sessionId) return null;
      const owner = Sessions.Routed();
      if (owner?.id !== sessionId) return null;
      let block = blocks.get(code);
      if (block && (block.owner.id !== owner.id || block.owner.serverId !== owner.serverId || block.owner.directory !== owner.directory)) {
        release();
        block = undefined;
      }
      if (!block) {
        const paths = timeline.parse(code);
        if (!paths) return null;
        const id = ++serial;
        const pairs = paths.map((pair, index) => ({
          ...pair, index, key: `${id}:${index}`, split: 0.5, width: 16, height: 10,
        }));
        const local = owner.serverId === "local" || ctx.services.Servers.Endpoint(owner.serverId)?.sameMachine;
        block = { id, owner, code, pairs, remote: !local };
        blocks.set(code, block);
        task.spawn(load, block);
      }
      return thumbnails(view, block);
    },
  });

  ctx.AddDialog({
    id: "gallery", size: "fullscreen",
    onDismiss: () => { gallery = undefined; },
    render(view) {
      if (!gallery) return null;
      const { block, index, zoom } = gallery;
      const pairs = block.pairs;
      const pair = pairs[index];
      const state = status(pair);
      const { width, height } = timeline.fit(pair, Math.max(200, (bounds?.width || 1024) - 88), Math.max(160, (bounds?.height || 768) - 190), zoom);
      const version = [pair.key, width, height, state, changed.Version()];
      return view.Memo("gallery", version.join(":"), () => {
        const move = delta => {
          gallery = { block, index: (index + delta + pairs.length) % pairs.length, zoom: 1 };
          changed.Fire();
        };
        const zoomTo = value => { gallery.zoom = value; changed.Fire(); };
        return ui.col({ w: "full", h: "full", pad: 16, gap: 12 }, [
          ui.row({ w: "full", align: "center", gap: 6 }, [
            ...(pairs.length > 1 ? [
              ui.button({ key: "previous", text: "‹", label: "Previous comparison", onPress: () => move(-1) }),
              ui.button({ key: "next", text: "›", label: "Next comparison", onPress: () => move(1) }),
            ] : []),
            ui.text(label(pair), { grow: 1, shrink: true, truncate: true, weight: "semibold" }),
            ui.button({ text: "−", label: "Zoom out", disabled: zoom <= 1, onPress: () => zoomTo(zoom / 2) }),
            ui.button({ text: "Fit", onPress: () => zoomTo(1) }),
            ui.button({ key: "zoom-in", text: "+", label: "Zoom in", disabled: zoom >= 8, onPress: () => zoomTo(zoom * 2) }),
            ui.button({ text: "Close", onPress: () => { Dialog.Close(); gallery = undefined; } }),
          ]),
          ui.col({ key: "scroll-" + pair.key, w: "full", scrollX: true, scrollY: true, grow: 1, shrink: true, minH: 0 }, [
            ui.col({ w: Math.max(width, (bounds?.width || 1024) - 64), minW: width, gap: 8, align: "center" }, [
              ui.row({ w: width, justify: "between" }, [
                ui.text("Before", { color: "text-weak" }), ui.text("After", { color: "text-weak" }),
              ]),
              comparison(pair, width, height, false),
            ]),
          ]),
          ui.row({ justify: "center", gap: 6 }, [
            ui.button({ text: "Before", size: "small", onPress: () => setSplit(pair, 1) }),
            ui.button({ text: "Split", size: "small", onPress: () => setSplit(pair, 0.5) }),
            ui.button({ text: "After", size: "small", onPress: () => setSplit(pair, 0) }),
          ]),
        ]);
      });
    },
  });
});
