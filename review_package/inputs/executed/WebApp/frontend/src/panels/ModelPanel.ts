import type { AppActions, AppState, Store } from "../state";
import { badge, button, card, clear, emptyState, h, icon, kv } from "../ui/dom";
import { fmtBytes, fmtDate, fmtNumber, ifcTypeLabel, plural } from "../ui/format";

export class ModelPanel {
  private store: Store;
  private actions: AppActions;
  private root: HTMLElement;
  private fileInput: HTMLInputElement;
  private query = "";
  private elementHost: HTMLElement | null = null;
  private unsubscribe: (() => void) | null = null;

  constructor(store: Store, actions: AppActions) {
    this.store = store;
    this.actions = actions;
    this.root = h("div", { class: "panel-stack" });
    this.fileInput = h("input", {
      class: "visually-hidden",
      attrs: { type: "file", accept: ".ifc,application/x-step", "aria-label": "Upload IFC file" },
    });
    this.fileInput.addEventListener("change", () => {
      const file = this.fileInput.files?.[0];
      if (file) this.actions.upload(file);
      this.fileInput.value = "";
    });
  }

  mount(container: HTMLElement): void {
    container.appendChild(this.root);
    container.appendChild(this.fileInput);
    this.unsubscribe = this.store.subscribe((state, changed) => {
      const keys: (keyof AppState)[] = [
        "models",
        "selectedModelId",
        "modelDetail",
        "elementIndex",
        "modelLoading",
        "modelsLoading",
      ];
      if (keys.some((key) => changed.has(key))) this.render(state);
    });
    this.render(this.store.state);
  }

  private render(state: Readonly<AppState>): void {
    clear(this.root);
    this.root.appendChild(this.modelCard(state));
    this.root.appendChild(this.summaryCard(state));
    this.root.appendChild(this.contentsCard(state));
    this.root.appendChild(this.elementsCard(state));
  }

  private modelCard(state: Readonly<AppState>): HTMLElement {
    const actions = h(
      "div",
      { class: "inline-actions" },
      button("Verified sample", {
        variant: "primary",
        icon: "cube",
        small: true,
        onClick: () => this.actions.loadSample(),
        disabled: state.modelLoading,
        title: "Load the bundled StructuralModel.ifc reference",
      }),
      button("Upload IFC", {
        variant: "secondary",
        icon: "upload",
        small: true,
        onClick: () => this.fileInput.click(),
        disabled: state.modelLoading,
      }),
      button("", {
        variant: "ghost",
        icon: "refresh",
        small: true,
        title: "Refresh stored models",
        onClick: () => this.actions.refreshModels(),
        disabled: state.modelsLoading,
      }),
    );

    const drop = h(
      "div",
      {
        class: "drop-zone",
        attrs: { role: "button", tabindex: 0, "aria-label": "Drop an IFC file here or click to browse" },
      },
      icon("upload", 18),
      h("span", { text: "Drop an .ifc file, or click to browse" }),
      h("small", { text: "Parsed with web-ifc · stored server-side · max 100 MB" }),
    );
    drop.addEventListener("click", () => this.fileInput.click());
    drop.addEventListener("keydown", (event) => {
      if ((event as KeyboardEvent).key === "Enter" || (event as KeyboardEvent).key === " ") {
        event.preventDefault();
        this.fileInput.click();
      }
    });
    for (const type of ["dragenter", "dragover"]) {
      drop.addEventListener(type, (event) => {
        event.preventDefault();
        drop.classList.add("dragging");
      });
    }
    for (const type of ["dragleave", "drop"]) {
      drop.addEventListener(type, (event) => {
        event.preventDefault();
        drop.classList.remove("dragging");
      });
    }
    drop.addEventListener("drop", (event) => {
      const file = (event as DragEvent).dataTransfer?.files?.[0];
      if (file) this.actions.upload(file);
    });

    const list = h("div", { class: "model-list" });
    if (state.modelsLoading && state.models.length === 0) {
      list.appendChild(h("div", { class: "skeleton", attrs: { style: "height:52px" } }));
    } else if (state.models.length === 0) {
      list.appendChild(
        h("p", { class: "muted small", text: "No stored IFC models yet. Load the verified sample to begin." }),
      );
    } else {
      for (const model of state.models) {
        const active = model.model_id === state.selectedModelId;
        const row = h(
          "button",
          {
            class: `model-row${active ? " active" : ""}`,
            attrs: { type: "button", title: model.filename },
            on: { click: () => this.actions.selectModel(model.model_id) },
          },
          h(
            "span",
            { class: "model-row-icon" },
            icon("building", 16),
          ),
          h(
            "span",
            { class: "model-row-main" },
            h("span", { class: "model-row-name", text: model.filename }),
            h(
              "span",
              { class: "model-row-meta" },
              `${model.schema || "IFC"} · ${plural(model.element_count ?? 0, "element")} · ${fmtBytes(model.size_bytes)}`,
            ),
          ),
          model.verified_reference_match
            ? badge("verified", "good", "Byte-identical to the verified reference IFC")
            : badge("unverified", "warn", "General conversion is not available for this file"),
        );
        list.appendChild(row);
      }
    }

    return card(
      "IFC model",
      { icon: "building", subtitle: "Source geometry and metadata", actions },
      drop,
      list,
    );
  }

  private summaryCard(state: Readonly<AppState>): HTMLElement {
    const detail = state.modelDetail;
    if (!detail) {
      return card(
        "Model summary",
        { icon: "file" },
        emptyState(
          state.modelLoading
            ? "Loading model metadata and geometry…"
            : "Select a stored model or load the verified sample to inspect its IFC metadata.",
          "building",
        ),
      );
    }
    const model = detail.model;
    const metadata = detail.metadata;
    const conversion = detail.conversion;

    const grid = h(
      "div",
      { class: "metric-grid compact" },
      this.miniMetric("Elements", fmtNumber(metadata.element_count, 0)),
      this.miniMetric("Storeys", fmtNumber(model.storey_count ?? metadata.storeys.length, 0)),
      this.miniMetric("Materials", fmtNumber(model.material_count ?? metadata.materials.length, 0)),
      this.miniMetric("Indexed", fmtNumber(metadata.indexed_element_count, 0)),
    );

    return card(
      "Model summary",
      {
        icon: "file",
        subtitle: model.filename,
        actions: model.verified_reference_match
          ? badge("verified reference", "good")
          : badge("not verified", "warn"),
      },
      grid,
      h(
        "div",
        { class: "kv-list" },
        kv("Schema", model.schema || metadata.schema || "—"),
        kv("Project", metadata.project_name || model.project_name || "—"),
        kv("Building", metadata.building_name || model.building_name || "—"),
        kv("GlobalIds", fmtNumber(model.element_count, 0)),
        kv("SHA-256", model.sha256.slice(0, 16) + "…", { mono: true, class: "tiny" }),
        kv("Uploaded", fmtDate(model.uploaded_at)),
      ),
      h(
        "div",
        { class: `conversion-banner ${conversion.available ? "good" : "muted-banner"}` },
        icon(conversion.available ? "check" : "info", 15),
        h(
          "div",
          {},
          h("strong", {
            text: conversion.available
              ? "Verified IFC-derived workflow available"
              : "IFC-to-FEM conversion unavailable",
          }),
          h("p", { text: conversion.reason }),
        ),
      ),
      metadata.warnings.length
        ? h(
            "details",
            { class: "fold", attrs: { open: true } },
            h(
              "summary",
              {},
              icon("warning", 14),
              h("span", { text: `Extraction warnings (${metadata.warnings.length})` }),
            ),
            h("ul", { class: "note-list warn" }, ...metadata.warnings.map((item) => h("li", { text: item }))),
          )
        : null,
      metadata.missing_data.length
        ? h(
            "details",
            { class: "fold" },
            h(
              "summary",
              {},
              icon("alert", 14),
              h("span", { text: `Missing engineering data (${metadata.missing_data.length})` }),
            ),
            h(
              "ul",
              { class: "note-list" },
              ...metadata.missing_data.map((item) => h("li", { text: item })),
            ),
          )
        : null,
    );
  }

  private contentsCard(state: Readonly<AppState>): HTMLElement {
    const detail = state.modelDetail;
    if (!detail) {
      return card("Spatial & material data", { icon: "layers" }, emptyState("No IFC model selected.", "layers"));
    }
    const metadata = detail.metadata;
    const storeys = metadata.storeys ?? [];
    const materials = metadata.materials ?? [];

    const storeyTable = h(
      "table",
      { class: "data-table compact-table" },
      h(
        "thead",
        {},
        h("tr", {}, h("th", { text: "Storey" }), h("th", { text: "Elevation" })),
      ),
      h(
        "tbody",
        {},
        ...storeys.map((storey) =>
          h(
            "tr",
            {},
            h("td", { text: storey.name || "—", title: storey.global_id }),
            h("td", {
              class: "mono",
              text:
                storey.elevation_m === null
                  ? "not available"
                  : `${fmtNumber(storey.elevation_m, 3)} m`,
            }),
          ),
        ),
        storeys.length === 0 ? h("tr", {}, h("td", { attrs: { colspan: 2 }, text: "No IfcBuildingStorey entities." })) : null,
      ),
    );

    const materialRows = materials.map((material) => {
      const density = material.densities?.[0];
      const value = density ? fmtNumber(density.value, 3) : "—";
      return h(
        "tr",
        { title: material.global_id },
        h("td", { text: material.name || "—" }),
        h(
          "td",
          { class: "mono" },
          density
            ? h("span", { class: density.value > 10000 ? "text-warn" : "", text: value })
            : "—",
        ),
      );
    });

    const materialTable = h(
      "table",
      { class: "data-table compact-table" },
      h("thead", {}, h("tr", {}, h("th", { text: "Material" }), h("th", { text: "Density" }))),
      h(
        "tbody",
        {},
        ...materialRows,
        materials.length === 0
          ? h("tr", {}, h("td", { attrs: { colspan: 2 }, text: "No IfcMaterial entities." }))
          : null,
      ),
    );

    return card(
      "Spatial & material data",
      { icon: "layers", subtitle: "Extracted from IFC, not from the solver" },
      h("div", { class: "subhead", text: `Storeys · ${storeys.length}` }),
      h("div", { class: "table-scroll short" }, storeyTable),
      h("div", { class: "subhead", text: `Materials · ${materials.length}` }),
      h("div", { class: "table-scroll short" }, materialTable),
      h(
        "p",
        {
          class: "muted small",
          text: "Densities are reported exactly as found in IFC property sets. No missing property is inferred.",
        },
      ),
    );
  }

  private elementsCard(state: Readonly<AppState>): HTMLElement {
    if (!state.modelDetail) {
      return card(
        "Element index",
        { icon: "search" },
        emptyState("GlobalIds and IFC types appear after a model is loaded.", "search"),
      );
    }

    const search = h("input", {
      class: "input search-input",
      attrs: {
        type: "search",
        placeholder: "Search GlobalId, type, name, storey…",
        value: this.query,
        "aria-label": "Search IFC elements",
      },
    });
    search.addEventListener("input", () => {
      this.query = search.value;
      this.renderElementList();
    });

    this.elementHost = h("div", { class: "element-list" });
    queueMicrotask(() => this.renderElementList());

    return card(
      "Element index",
      {
        icon: "search",
        subtitle: `${state.elementIndex.size} GlobalIds`,
        actions: state.selectedGlobalId
          ? button("Clear", { variant: "ghost", small: true, onClick: () => this.actions.clearSelection() })
          : null,
      },
      search,
      this.elementHost,
    );
  }

  private renderElementList(): void {
    if (!this.elementHost) return;
    const state = this.store.state;
    const term = this.query.trim().toLowerCase();
    const all = [...state.elementIndex.values()];
    const filtered = term
      ? all.filter((element) => {
          const haystack = `${element.global_id} ${element.ifc_type} ${element.name} ${element.storey} ${element.material} ${element.object_type}`.toLowerCase();
          return haystack.includes(term);
        })
      : all;
    const limit = 120;
    const rows = filtered.slice(0, limit);

    clear(this.elementHost);
    this.elementHost.appendChild(
      h("div", {
        class: "list-caption",
        text: filtered.length
          ? `${filtered.length.toLocaleString()} match${filtered.length === 1 ? "" : "es"}${
              filtered.length > limit ? ` · showing first ${limit}` : ""
            }`
          : "No elements match the search.",
      }),
    );

    for (const element of rows) {
      const active = element.global_id === state.selectedGlobalId;
      const row = h(
        "button",
        {
          class: `element-row${active ? " active" : ""}`,
          attrs: { type: "button", title: element.global_id },
          on: { click: () => this.actions.selectElement(element.global_id) },
        },
        h(
          "span",
          { class: "element-main" },
          h("span", { class: "element-type", text: ifcTypeLabel(element.ifc_type) }),
          h("span", {
            class: "element-name",
            text: element.name || element.object_type || element.global_id,
          }),
        ),
        h(
          "span",
          { class: "element-meta" },
          element.storey ? h("span", { text: element.storey }) : null,
          h("span", { class: "mono", text: element.global_id.slice(0, 10) }),
        ),
      );
      this.elementHost.appendChild(row);
    }
    this.elementHost.appendChild(
      h(
        "p",
        { class: "muted small element-hint" },
        "Click an element here or in the 3D view. Selection uses the IFC GlobalId and does not imply mapped analysis results.",
      ),
    );
  }

  private miniMetric(label: string, value: string): HTMLElement {
    return h(
      "div",
      { class: "mini-metric" },
      h("span", { class: "mini-value", text: value }),
      h("span", { class: "mini-label", text: label }),
    );
  }
}
