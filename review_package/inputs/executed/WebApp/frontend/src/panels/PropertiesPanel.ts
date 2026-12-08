import type { AppActions, AppState, Store } from "../state";
import { badge, button, card, clear, copyButton, emptyState, h, icon, kv } from "../ui/dom";
import { fmtNumber, ifcTypeLabel } from "../ui/format";
import type { PropertyGroup } from "../types";

function formatValue(value: unknown): string {
  if (value === null || value === undefined) return "—";
  if (typeof value === "string") return value || "—";
  if (typeof value === "number") return fmtNumber(value, 6);
  if (typeof value === "boolean") return value ? "true" : "false";
  if (Array.isArray(value)) {
    return value.map((item) => formatValue(item)).join(", ") || "—";
  }
  if (typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>).slice(0, 6);
    return entries.map(([key, item]) => `${key}: ${formatValue(item)}`).join("; ");
  }
  return String(value);
}

export class PropertiesPanel {
  private store: Store;
  private actions: AppActions;
  private root: HTMLElement;
  private unsubscribe: (() => void) | null = null;

  constructor(store: Store, actions: AppActions) {
    this.store = store;
    this.actions = actions;
    this.root = h("div", { class: "panel-stack" });
  }

  mount(container: HTMLElement): void {
    container.appendChild(this.root);
    this.unsubscribe = this.store.subscribe((state, changed) => {
      if (
        changed.has("selectedElement") ||
        changed.has("selectedGlobalId") ||
        changed.has("elementLoading") ||
        changed.has("modelDetail")
      ) {
        this.render(state);
      }
    });
    this.render(this.store.state);
  }

  private render(state: Readonly<AppState>): void {
    clear(this.root);
    this.root.appendChild(this.selectionCard(state));
  }

  private selectionCard(state: Readonly<AppState>): HTMLElement {
    if (state.elementLoading) {
      return card(
        "Selected element",
        { icon: "search" },
        h(
          "div",
          { class: "loading-block" },
          h("span", { class: "spinner" }),
          h("p", { text: "Reading IFC properties and property sets…" }),
        ),
      );
    }

    if (!state.selectedElement) {
      return card(
        "Selected element",
        {
          icon: "cube",
          subtitle: state.selectedGlobalId ? state.selectedGlobalId : undefined,
          actions: state.selectedGlobalId
            ? button("Clear", { variant: "ghost", small: true, onClick: () => this.actions.clearSelection() })
            : null,
        },
        emptyState(
          state.modelDetail
            ? "Click a building element in the 3D view, or choose one from the element index. IFC properties are fetched by GlobalId/express ID."
            : "Load an IFC model to inspect elements.",
          "cube",
        ),
        h(
          "div",
          { class: "info-strip" },
          icon("info", 14),
          h("span", {
            text: "Element selection is independent of simulation results. No result colours are applied without a verified element-level mapping.",
          }),
        ),
      );
    }

    const element = state.selectedElement;
    const groups = element.property_groups ?? [];
    const quantities = element.quantity_groups ?? [];
    const totalProperties = groups.reduce((sum, group) => sum + group.properties.length, 0);

    return card(
      "Selected element",
      {
        icon: "cube",
        subtitle: ifcTypeLabel(element.ifc_type),
        actions: h(
          "div",
          { class: "card-actions" },
          copyButton(element.global_id, "GlobalId"),
          button("Clear", { variant: "ghost", small: true, onClick: () => this.actions.clearSelection() }),
        ),
      },
      h(
        "div",
        { class: "element-hero" },
        h("div", { class: "element-hero-type", text: ifcTypeLabel(element.ifc_type) }),
        h("div", { class: "element-hero-name", text: element.name || element.type_name || "Unnamed element" }),
        h("div", { class: "element-hero-gid mono", text: element.global_id }),
      ),
      h(
        "div",
        { class: "kv-list" },
        kv("Express ID", String(element.express_id), { mono: true }),
        kv("Storey", element.storey || "—"),
        kv("Material", element.material || "—"),
        kv("Object type", element.object_type || "—"),
        kv("Predefined type", element.predefined_type || "—"),
        kv("Tag", element.tag || "—"),
        kv("Type object", element.type_name || "—"),
        kv("Description", element.description || "—"),
      ),
      h(
        "div",
        { class: "section-row" },
        h("h4", { text: `Property sets · ${groups.length}` }),
        badge(`${totalProperties} properties`, "neutral"),
      ),
      groups.length
        ? h(
            "div",
            { class: "property-groups" },
            ...groups.map((group) => this.propertyGroup(group)),
          )
        : h("p", { class: "muted small", text: "No IfcPropertySet attached to this element." }),
      quantities.length
        ? h(
            "div",
            { class: "section-row" },
            h("h4", { text: `Quantity sets · ${quantities.length}` }),
            h("span"),
          )
        : null,
      ...quantities.map((group) => this.propertyGroup(group)),
      h(
        "p",
        { class: "muted small" },
        element.note ||
          "Properties are read directly from the stored IFC. They are not converted to analysis parameters in this panel.",
      ),
    );
  }

  private propertyGroup(group: PropertyGroup): HTMLElement {
    return h(
      "details",
      { class: "fold property-group" },
      h(
        "summary",
        {},
        h("span", { text: group.name || "Unnamed property set" }),
        badge(String(group.properties.length), "neutral"),
      ),
      h(
        "div",
        { class: "kv-list" },
        ...group.properties.map((property) =>
          kv(property.name || "value", formatValue(property.value), { class: "property-kv" }),
        ),
      ),
    );
  }
}
