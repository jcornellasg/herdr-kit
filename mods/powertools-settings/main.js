// Modified by herdr-kit from stefanoginella/herdr-powertools (Apache-2.0): removed agent usage and model rules settings. See NOTICE.
import { View, div } from "gpui-kit";
import { h_flex, v_flex, InputState, TextareaState } from "gpui-base";
import { appHome, checking, closeOverlay, props, readTextFile, settings, shared, setShared, theme, window, writeTextFile } from "herdr";
import * as apps from "./apps.js";
import { button, caption, card, heading, input, row, toggle } from "./ui.js";

const FILE = "external-apps.json";
const EXTERNAL_EXTENSIONS = "file-explorer.externalExtensions";
const savedExtensions = () => {
  const extensions = shared(EXTERNAL_EXTENSIONS);
  return Array.isArray(extensions) ? extensions.join(", ") : "";
};
const osNames = { macos: "macOS", linux: "Linux", windows: "Windows" };
const message = err => String(err?.message ?? err);

export default class PowerToolsSettings extends View {
  init(_p, cx) {
    const p = props() ?? {};
    this.overlay = p.overlay;
    this.handle = cx.focus_handle();
    this.handle.focus();
    this.platform = window()?.platform ?? "macos";
    this.extensionsBase = savedExtensions();
    this.extensions = InputState.new({ value: this.extensionsBase, placeholder: ".pdf, .png, .jpg" });
    this.extensions.on("submit", (_e, cx) => this.saveExtensions(cx));
    this.doc = apps.readApps(null);
    if (!checking()) this.load(cx);
  }

  load(cx) {
    if (this.busy) return;
    this.busy = true;
    cx.spawn(async cx => {
      try {
        const text = await readTextFile(`${appHome()}/${FILE}`);
        this.doc = apps.readApps(text);
        this.expected = text;
        this.form = null;
        this.error = "";
        this.reset = false;
      } catch (e) { this.doc = null; this.error = message(e); }
      this.busy = false;
      cx.notify();
    });
  }

  save(cx, next) {
    if (this.busy || !this.doc) return;
    const doc = { ...next };
    if (!doc.disabledApps?.length) delete doc.disabledApps;
    const text = JSON.stringify(doc, null, 2) + "\n";
    try { apps.readApps(text); }
    catch (e) { this.error = message(e); cx.notify(); return; }
    this.busy = true;
    cx.spawn(async cx => {
      try {
        await writeTextFile(`${appHome()}/${FILE}`, text, this.expected);
        this.doc = doc;
        this.expected = text;
        this.form = null;
        this.reset = false;
        this.error = "";
      } catch (e) {
        this.error = `Could not save ${FILE}. ${message(e)}. Reload to read the current file.`;
      }
      this.busy = false;
      cx.notify();
    });
    cx.notify();
  }

  edit(entry, cx) {
    const spec = entry?.launch?.[this.platform];
    const field = (value, placeholder) => InputState.new({ value: value ?? "", placeholder });
    this.form = {
      original: entry, file: !entry || entry.targets.includes("file"), folder: !entry || entry.targets.includes("folder"),
      bundle: Boolean(spec?.bundle),
      id: field(entry?.id, "zed"), label: field(entry?.label, "Zed"),
      program: field(spec?.bundle ?? spec?.command, "Executable or bundle identifier"),
      extensions: field(entry?.extensions?.join(", "), ".md, .txt"),
      args: TextareaState.new({ value: (spec?.args ?? ["{path}"]).join("\n") }),
      at: TextareaState.new({ value: (spec?.at ?? []).join("\n") }),
    };
    this.reset = false;
    this.error = "";
    this.form.label.focus();
    cx.notify();
  }

  finish(cx) {
    const f = this.form;
    const values = {};
    for (const k of ["label", "id", "program", "args", "at", "extensions"]) values[k] = f[k].value();
    const entry = apps.launcher(f.original, this.platform, { ...values, bundle: f.bundle, file: f.file, folder: f.folder });
    this.save(cx, apps.saveLauncher(this.doc, f.original, entry));
  }

  formView(t) {
    const f = this.form;
    const field = (label, key, multi = false) => v_flex().gap(4).child(div().text_size(12).text_color(t.muted).child(label)).child(input(t, f[key], multi));
    const flag = (id, label) => h_flex().items_center().gap(6)
      .child(toggle(t, id, label, f[id], cx => { f[id] = !f[id]; cx.notify(); })).child(label);
    return v_flex().gap(10).text_size(13)
      .child(div().font_semibold().text_size(16).child(f.original ? "Edit launcher" : "Add a custom launcher"))
      .child(h_flex().gap(10).child(div().flex_1().min_w(0).child(field("Menu name", "label")))
        .child(div().flex_1().min_w(0).child(field("Unique ID", "id"))))
      .child(h_flex().gap(16).child(flag("file", "Files")).child(flag("folder", "Folders")))
      .child(field("File extensions (optional)", "extensions"))
      .when(this.platform === "macos", el => el.child(flag("bundle", "Use a macOS app bundle")))
      .child(field(f.bundle ? "Bundle identifier" : `Command on ${osNames[this.platform]}`, "program"))
      .when(!f.bundle, el => el.child(field("Arguments · one per line", "args", true))
        .child(field("Search match arguments · optional, one per line", "at", true))
        .child(div().text_size(12).text_color(t.dim).child("Use {path} and {repo} for paths, and {line} and {column} for search matches.")))
      .child(h_flex().gap(8)
        .child(button(t, "save-launcher", "Save launcher", this.busy ? null : cx => this.finish(cx), null, true))
        .child(button(t, "cancel-launcher", "Cancel", this.busy ? null : cx => { this.form = null; this.error = ""; cx.notify(); })));
  }

  appRow(t, entry, i, on) {
    const id = apps.appId(entry), label = apps.appLabel(entry);
    const action = fn => this.busy ? null : fn;
    const controls = h_flex().gap(3).items_center();
    if (on) {
      controls.child(button(t, id + "-up", "Move up", action(i > 0 && (cx => this.save(cx, apps.move(this.doc, i, -1)))), "up"))
        .child(button(t, id + "-down", "Move down", action(i < this.doc.apps.length - 1 && (cx => this.save(cx, apps.move(this.doc, i, 1)))), "down"));
    }
    if (typeof entry !== "string") controls.child(button(t, id + "-edit", "Edit launcher", action(cx => this.edit(entry, cx)), "square-pen"));
    controls.child(toggle(t, id + "-toggle", (on ? "Disable " : "Enable ") + label, on, cx => this.save(cx, apps.toggle(this.doc, entry, !on))));
    return row(t, label, typeof entry === "string" ? "Built-in preset" : entry.launch[this.platform]?.command ?? entry.launch[this.platform]?.bundle ?? "Configured for another platform", controls);
  }

  external(t) {
    if (this.form) return this.formView(t);
    if (!this.doc) return div().text_size(13).child(`Check ${FILE} and reload it to edit the menu.`);
    const act = fn => this.busy ? null : fn;
    const disabled = apps.inactive(this.doc);
    const enabled = this.doc.apps.map((entry, i) => this.appRow(t, entry, i, true));
    return v_flex().w_full().gap(26)
      .child(v_flex().w_full().child(heading(t, "Open in menus"))
        .child(card(t, enabled.length ? enabled : [row(t, "No apps", "The Open in menus show no apps.", div())]))
        .child(caption(t, "Choose which apps appear in the Open in menus in Files and Search.")))
      .when(disabled.length > 0, el => el.child(v_flex().w_full().child(heading(t, "Available to enable"))
        .child(card(t, disabled.map((entry, i) => this.appRow(t, entry, i, false))))))
      .child(v_flex().w_full().gap(12)
        .child(h_flex().gap(8).flex_wrap()
          .child(button(t, "add-launcher", "Add launcher…", act(cx => this.edit(null, cx))))
          .child(button(t, "restore-defaults", "Restore defaults…", act(cx => { this.reset = true; cx.notify(); }))))
        .when(this.reset, el => el.child(card(t, [row(t, "Restore the three built-in apps?", "This removes custom launchers from this configuration.",
          h_flex().gap(5).child(button(t, "reset-confirm", "Restore", act(cx => this.save(cx, { ...this.doc, apps: [...apps.presetIds], disabledApps: [] }))))
            .child(button(t, "reset-cancel", "Cancel", act(cx => { this.reset = false; cx.notify(); }))))]))));
  }

  saveExtensions(cx) {
    const tokens = this.extensions.value().trim().split(/[,\s]+/).filter(Boolean);
    const current = savedExtensions();
    const validPart = part => /^[\p{L}\p{N}_+-][\p{L}\p{N}\p{M}_+-]*$/u.test(part);
    if (tokens.some(ext => !ext.replace(/^\./, "").split(".").every(validPart))) {
      this.extensionsError = "Enter file extensions such as .pdf or .png, separated by commas.";
    } else if (current !== this.extensionsBase) {
      this.extensionsBase = current;
      this.extensions.set_value(current);
      this.extensionsError = "The extensions changed elsewhere. The current list is shown.";
    } else {
      const extensions = [...new Set(tokens.map(ext => "." + ext.replace(/^\./, "").toLowerCase()))];
      setShared(EXTERNAL_EXTENSIONS, extensions);
      this.extensionsBase = extensions.join(", ");
      this.extensions.set_value(this.extensionsBase);
      this.extensionsError = "";
    }
    cx.notify();
  }

  fileDoubleClick(t) {
    return v_flex().w_full().child(heading(t, "File Explorer"))
      .child(card(t, [row(t, "Open in default app on double-click",
        "Enter the local file extensions to open externally. Single-click still previews them in File Editor.",
        h_flex().gap(6).items_center().child(div().w(155).child(input(t, this.extensions)))
          .child(button(t, "save-extensions", "Apply", cx => this.saveExtensions(cx))))]))
      .when(Boolean(this.extensionsError), el => el.child(caption(t, this.extensionsError, t.blocked)));
  }

  render() {
    const t = theme();
    const viewport = globalThis.window?.viewport_size?.() ?? { width: 720 / 0.85, height: 620 / 0.85 };
    const zoom = settings()?.zoom || 1;
    const compact = viewport.width / zoom < 700;
    const body = v_flex().px(compact ? 14 : 28).py(compact ? 16 : 22).gap(18)
      .child(h_flex().items_center().child(div().flex_1().text_size(21).font_semibold().child("Power Tools Settings"))
        .child(button(t, "close-settings", "Close settings", () => closeOverlay(this.overlay), "x")));
    if (this.error) body.child(card(t, [row(t, "External apps could not be saved or loaded", this.error,
      button(t, "reload-apps", "Reload", cx => this.load(cx)))]));
    body.child(this.external(t));
    if (!this.form) body.child(this.fileDoubleClick(t));
    return v_flex().id("powertools-settings").w_full().h(Math.max(1, Math.min(620, viewport.height * 0.85 / zoom - 2))).min_h(0)
      .bg(t.popover).text_color(t.foreground).track_focus(this.handle)
      .on_key_down((e, cx) => { if (e.key === "escape") { cx.stop_propagation(); closeOverlay(this.overlay); } })
      .child(div().id("body-apps" + (this.form ? "-form" : "")).flex_1().min_w(0).h_full().overflow_y_scrollbar().child(body));
  }
}
