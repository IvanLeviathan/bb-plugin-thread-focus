import { messageAge, projectIdentity } from "./model.mjs";
import { projectFolderView, type ProjectFolderMatch } from "./project-folders.ts";

const PROJECT = "[data-sidebar-sticky-project-item][data-sidebar-project-id]";
const MOUNT = "[data-tf-inbox-mount]";
const THREAD_ROW = "[data-sidebar-rename-row]";
const WINDOWED_ITEM = "[data-sidebar-windowed-item]";
const PROJECT_THREAD_LIMIT = 5;

export interface SidebarSnapshot {
  projects: readonly { id: string; name: string }[];
  attentionIds: ReadonlySet<string>;
  messageTimes?: ReadonlyMap<string, number | null>;
  now?: number;
  searching?: boolean;
  threadStates?: ReadonlyMap<string, "running" | "waiting">;
  pinnedProjectNames?: ReadonlyMap<string, string>;
  projectFolders?: ReadonlyMap<string, ProjectFolderMatch>;
  showProjectMonograms?: boolean;
  showMessageAge?: boolean;
  useSidebarSpacing?: boolean;
}

/** Decorate BB's native list without moving any React-owned nodes. */
export function enhanceSidebar(doc: Document, onMounts: (nodes: HTMLElement[]) => void) {
  let snapshot: SidebarSnapshot = { projects: [], attentionIds: new Set() };
  let mounts: HTMLElement[] = [];
  const marks = new Map<HTMLElement, HTMLElement>();
  const groups = new Set<HTMLElement>();
  let rows = new Set<HTMLElement>();
  const hiddenRows = new Set<HTMLElement>();
  const expandedProjects = new Set<string>();
  const projectToggles = new Map<HTMLElement, HTMLButtonElement>();
  let limitedRows = new Set<HTMLElement>();
  const ages = new Map<HTMLElement, HTMLElement>();
  const pinnedLabels = new Map<HTMLElement, HTMLElement>();
  const ageTitles = new Map<HTMLElement, { node: HTMLElement; previous: string | null; owned: string }>();
  const searchStacks = new Set<HTMLElement>();
  const folderView = projectFolderView(doc);
  let frame: number | null = null;
  let disposed = false;

  function removePinnedLabel(row: HTMLElement) {
    pinnedLabels.get(row)?.remove();
    pinnedLabels.delete(row);
    row.removeAttribute("data-tf-pinned-project");
  }

  function removeAge(row: HTMLElement) {
    ages.get(row)?.remove();
    ages.delete(row);
    const tooltip = ageTitles.get(row);
    if (tooltip && tooltip.node.getAttribute("title") === tooltip.owned) {
      if (tooltip.previous === null) tooltip.node.removeAttribute("title");
      else tooltip.node.setAttribute("title", tooltip.previous);
    }
    ageTitles.delete(row);
  }

  function updateAge(row: HTMLElement, leading: HTMLElement, id: string, now: number) {
    if (snapshot.showMessageAge === false) {
      removeAge(row);
      return;
    }
    let age = ages.get(row);
    if (!age || age.parentElement !== leading) {
      removeAge(row);
      age = doc.createElement("span");
      age.className = "tf-thread-age";
      leading.prepend(age);
      ages.set(row, age);
      ageTitles.set(row, { node: leading, previous: leading.getAttribute("title"), owned: "" });
    }
    const display = messageAge(snapshot.messageTimes?.get(id), now);
    if (age.textContent !== display.text) age.textContent = display.text;
    if (age.title !== display.title) { age.title = display.title; age.setAttribute("aria-label", display.title); }
    // The native anchor handles pointer actions and inherits this tooltip.
    ageTitles.get(row)!.owned = display.title;
    if (leading.title !== display.title) leading.title = display.title;
  }

  function removeRow(row: HTMLElement) {
    removeAge(row);
    removePinnedLabel(row);
    row.removeAttribute("data-tf-thread-row");
    row.removeAttribute("data-tf-run-state");
  }

  function removeMonogram(header: HTMLElement) {
    marks.get(header)?.remove();
    marks.delete(header);
    header.removeAttribute("data-tf-monogram");
    header.style.removeProperty("--tf-hue");
  }

  function updateProjectThreadLists(projectGroups: NodeListOf<HTMLElement>) {
    const activeToggles = new Set<HTMLElement>();
    const nextLimitedRows = new Set<HTMLElement>();
    const attentionIds = mounts.length ? snapshot.attentionIds : undefined;
    for (const group of projectGroups) {
      const projectId = group.dataset.sidebarProjectId!;
      const expanded = expandedProjects.has(projectId);
      const overflow = new Set<HTMLElement>();
      let count = 0;
      for (const item of group.querySelectorAll<HTMLElement>(`a[data-sidebar-thread-id], ${WINDOWED_ITEM}`)) {
        if (item.matches(WINDOWED_ITEM)) {
          if (!expanded && count >= PROJECT_THREAD_LIMIT) overflow.add(item);
          // BB's placeholders list thread IDs even when the native rows are offscreen.
          const entries = item.dataset.sidebarWindowedNav;
          if (entries) {
            for (const entry of entries.split(" ")) {
              if (!attentionIds?.has(entry.split(":", 1)[0])) count++;
            }
          }
        } else {
          const row = item.closest<HTMLElement>(THREAD_ROW);
          if (!row || attentionIds?.has(item.dataset.sidebarThreadId!)) continue;
          count++;
          if (!expanded && count > PROJECT_THREAD_LIMIT) overflow.add(row);
        }
      }
      if (count <= PROJECT_THREAD_LIMIT) continue;

      activeToggles.add(group);
      let button = projectToggles.get(group);
      if (!button) {
        const toggle = doc.createElement("button");
        toggle.type = "button";
        toggle.className = "tf-project-threads-toggle";
        toggle.onclick = () => {
          const id = group.dataset.sidebarProjectId!;
          const isExpanded = expandedProjects.delete(id);
          if (!isExpanded) expandedProjects.add(id);
          refresh();
          if (isExpanded) toggle.scrollIntoView?.({ block: "nearest" });
        };
        projectToggles.set(group, toggle);
        button = toggle;
      }
      const label = expanded ? "Свернуть" : "Показать ещё";
      if (button.textContent !== label) button.textContent = label;
      button.setAttribute("aria-expanded", String(expanded));
      if (group.lastElementChild !== button) group.append(button);
      for (const row of overflow) nextLimitedRows.add(row);
    }
    for (const [group, button] of projectToggles) if (!activeToggles.has(group)) {
      button.onclick = null;
      button.remove();
      projectToggles.delete(group);
    }
    for (const row of limitedRows) if (!nextLimitedRows.has(row)) row.removeAttribute("data-tf-thread-overflow");
    for (const row of nextLimitedRows) row.setAttribute("data-tf-thread-overflow", "");
    limitedRows = nextLimitedRows;
  }

  function refresh() {
    if (frame !== null) doc.defaultView!.cancelAnimationFrame(frame);
    frame = null;
    if (disposed) return;
    const nextMounts: HTMLElement[] = [];
    for (const stack of doc.querySelectorAll<HTMLElement>("[data-sidebar-sticky-stack]")) {
      const content = stack.querySelector<HTMLElement>('[data-sidebar="group-content"]');
      if (!content) continue;
      if (snapshot.searching) { stack.dataset.tfSearching = ""; searchStacks.add(stack); }
      else { stack.removeAttribute("data-tf-searching"); searchStacks.delete(stack); }
      let mount = mounts.find((node) => node.parentElement === content);
      if (!mount) {
        mount = doc.createElement("div");
        mount.dataset.tfInboxMount = "";
        mount.dataset.bbPlugin = "thread-focus";
      }
      if (content.firstElementChild !== mount) content.prepend(mount);
      nextMounts.push(mount);
    }
    for (const stack of searchStacks) if (!stack.isConnected) {
      stack.removeAttribute("data-tf-searching"); searchStacks.delete(stack);
    }
    for (const mount of mounts) if (!nextMounts.includes(mount)) mount.remove();
    if (nextMounts.length !== mounts.length || nextMounts.some((node, i) => node !== mounts[i])) {
      mounts = nextMounts;
      onMounts(mounts);
    }

    const names = new Map(snapshot.projects.map((project) => [project.id, project.name]));
    const showMonograms = snapshot.showProjectMonograms !== false;
    const useSpacing = snapshot.useSidebarSpacing !== false;
    const currentHeaders = new Set<HTMLElement>();
    const currentGroups = new Set<HTMLElement>();
    const projectGroups = doc.querySelectorAll<HTMLElement>(PROJECT);
    for (const group of projectGroups) {
      const header = group.querySelector<HTMLElement>('[data-sidebar="group-label"]');
      const name = names.get(group.dataset.sidebarProjectId ?? "");
      if (!header || !name) continue;
      if (useSpacing) {
        group.dataset.tfProject = "";
        currentGroups.add(group);
        groups.add(group);
      }
      if (!showMonograms) continue;
      currentHeaders.add(header);
      const identity = projectIdentity(name);
      let mark = marks.get(header);
      if (!mark || mark.parentElement !== header) {
        mark?.remove();
        mark = doc.createElement("span");
        mark.className = "tf-project-mark";
        mark.setAttribute("aria-hidden", "true");
        header.prepend(mark);
        marks.set(header, mark);
      }
      if (mark.textContent !== identity.monogram) mark.textContent = identity.monogram;
      if (header.dataset.tfMonogram !== identity.monogram) header.dataset.tfMonogram = identity.monogram;
      if (header.style.getPropertyValue("--tf-hue") !== String(identity.hue)) {
        header.style.setProperty("--tf-hue", String(identity.hue));
      }
    }
    for (const header of marks.keys()) if (!currentHeaders.has(header)) removeMonogram(header);
    for (const group of groups) if (!currentGroups.has(group)) {
      group.removeAttribute("data-tf-project");
      groups.delete(group);
    }
    folderView.update(snapshot.projectFolders ?? new Map(), showMonograms);

    const nextHidden = new Set<HTMLElement>();
    const currentRows = new Set<HTMLElement>();
    const now = snapshot.now ?? Date.now();
    for (const anchor of doc.querySelectorAll<HTMLElement>("[data-sidebar-sticky-stack] a[data-sidebar-thread-id]")) {
      if (anchor.closest(MOUNT)) continue;
      const id = anchor.dataset.sidebarThreadId ?? "";
      const row = anchor.closest<HTMLElement>(THREAD_ROW);
      const leading = anchor.parentElement;
      if (!row || !leading) continue;
      currentRows.add(row);
      row.toggleAttribute("data-tf-thread-row", useSpacing);
      updateAge(row, leading, id, now);
      const state = snapshot.threadStates?.get(id);
      if (state) row.dataset.tfRunState = state;
      else row.removeAttribute("data-tf-run-state");

      const projectName = snapshot.pinnedProjectNames?.get(id);
      const title = projectName && !row.closest(PROJECT) ? leading.querySelector<HTMLElement>(".bb-thread-title") : null;
      if (title && projectName) {
        let label = pinnedLabels.get(row);
        if (!label || label.parentElement !== title) {
          removePinnedLabel(row);
          label = doc.createElement("span");
          label.className = "tf-pinned-project-name";
          title.append(label);
          pinnedLabels.set(row, label);
          row.dataset.tfPinnedProject = "";
        }
        if (label.textContent !== projectName) label.textContent = projectName;
      } else if (pinnedLabels.has(row)) {
        removePinnedLabel(row);
      }
      if (mounts.length && snapshot.attentionIds.has(id)) {
        // Only hide the row itself; its native menus and handlers stay mounted.
        nextHidden.add(row);
      }
    }
    for (const row of rows) if (!currentRows.has(row)) removeRow(row);
    rows = currentRows;
    for (const row of hiddenRows) if (!nextHidden.has(row)) {
      row.removeAttribute("data-tf-attention-source");
      hiddenRows.delete(row);
    }
    for (const row of nextHidden) {
      row.dataset.tfAttentionSource = "";
      hiddenRows.add(row);
    }
    updateProjectThreadLists(projectGroups);
  }

  function schedule() {
    if (!disposed && frame === null) frame = doc.defaultView!.requestAnimationFrame(refresh);
  }
  const observer = new doc.defaultView!.MutationObserver((records) => {
    if (records.some((record) => !(record.target instanceof doc.defaultView!.Element) || !record.target.closest(MOUNT))) schedule();
  });
  observer.observe(doc.body, { childList: true, subtree: true, attributes: true,
    attributeFilter: ["data-sidebar-project-id", "data-sidebar-windowed-nav"] });
  refresh();

  return {
    update(next: SidebarSnapshot) { snapshot = next; refresh(); },
    dispose() {
      disposed = true;
      observer.disconnect();
      if (frame !== null) doc.defaultView!.cancelAnimationFrame(frame);
      folderView.dispose();
      for (const header of marks.keys()) removeMonogram(header);
      for (const group of groups) group.removeAttribute("data-tf-project");
      for (const row of hiddenRows) row.removeAttribute("data-tf-attention-source");
      for (const row of limitedRows) row.removeAttribute("data-tf-thread-overflow");
      for (const button of projectToggles.values()) {
        button.onclick = null;
        button.remove();
      }
      limitedRows.clear(); projectToggles.clear(); expandedProjects.clear();
      for (const row of rows) removeRow(row);
      for (const mount of mounts) mount.remove();
      for (const stack of searchStacks) stack.removeAttribute("data-tf-searching");
      searchStacks.clear();
      rows.clear(); groups.clear(); hiddenRows.clear(); mounts = [];
    },
  };
}
