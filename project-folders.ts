import { projectIdentity } from "./model.mjs";

export interface ProjectFolderMember { project: string; label: string }
export interface ProjectFolder { name: string; members: ProjectFolderMember[] }
export interface ProjectFolderMatch { name: string; label: string }
export interface FolderProject { id: string; name: string; isPersonal?: boolean }
export interface FolderCount { total: number; fresh: number }
export const UNASSIGNED_FOLDER_KEY = "__all__";
export const UNASSIGNED_FOLDER_NAME = "Все";

export interface ProjectFolderViewOptions {
  accordion?: boolean;
  showCounts?: boolean;
  folderCounts?: ReadonlyMap<string, FolderCount>;
  personalProjectIds?: ReadonlySet<string>;
  onChange?: (allCollapsed: boolean, hasFolders: boolean) => void;
}

const normalize = (value: string) => value.normalize("NFKC").trim().toLowerCase();

function setAttr(el: HTMLElement, name: string, value: string) {
  if (el.getAttribute(name) !== value) el.setAttribute(name, value);
}

function toggleAttr(el: HTMLElement, name: string, force: boolean) {
  if (el.hasAttribute(name) !== force) el.toggleAttribute(name, force);
}

function setStyleVar(el: HTMLElement, name: string, value: string) {
  if (el.style.getPropertyValue(name) !== value) el.style.setProperty(name, value);
}

/** One folder per line: Folder | Project: label | Another project: label */
export function parseProjectFolders(value: string): ProjectFolder[] | null {
  const folders: ProjectFolder[] = [];
  const names = new Set<string>();
  const projects = new Set<string>();
  for (const line of value.split(/\r?\n/).filter(line => line.trim())) {
    const [name, ...entries] = line.split("|").map(field => field.trim());
    if (!name || entries.length < 1 || names.has(normalize(name))) return null;
    names.add(normalize(name));
    const members: ProjectFolderMember[] = [];
    for (const entry of entries) {
      const [project, label = "", ...extra] = entry.split(":").map(field => field.trim());
      if (!project || extra.length || projects.has(normalize(project))) return null;
      projects.add(normalize(project));
      members.push({ project, label });
    }
    folders.push({ name, members });
  }
  return folders;
}

export function findFolderProject(reference: string, projects: readonly FolderProject[]) {
  const key = normalize(reference);
  const available = projects.filter(project => !project.isPersonal);
  return available.find(project => project.id === key) ?? available.find(project => normalize(project.name) === key);
}

export function matchProjectFolders(value: unknown, projects: readonly FolderProject[]) {
  const matches = new Map<string, ProjectFolderMatch>();
  if (typeof value !== "string") return matches;
  for (const folder of parseProjectFolders(value) ?? []) {
    for (const member of folder.members) {
      const project = findFolderProject(member.project, projects);
      if (project && !matches.has(project.id)) matches.set(project.id, { name: folder.name, label: member.label });
    }
  }
  return matches;
}

const COLLAPSED_KEY = "thread-focus.collapsed-project-folders";

function readCollapsed(doc: Document): Set<string> {
  try {
    const value: unknown = JSON.parse(doc.defaultView?.localStorage.getItem(COLLAPSED_KEY) ?? "[]");
    if (Array.isArray(value)) return new Set(value.filter((item): item is string => typeof item === "string"));
  } catch { /* Private browsing may block storage. */ }
  return new Set();
}

/** Keep BB's project and sortable nodes in place. CSS orders their presentation. */
export function projectFolderView(doc: Document) {
  const collapsed = readCollapsed(doc);
  const lists = new Set<HTMLElement>();
  const rows = new Set<HTMLElement>();
  const labels = new Map<HTMLElement, HTMLElement>();
  const buttons = new Map<HTMLElement, Map<string, HTMLButtonElement>>();
  let matches: ReadonlyMap<string, ProjectFolderMatch> = new Map();
  let showMonograms = true;
  let options: ProjectFolderViewOptions = {};
  let activeFolderKeys = new Set<string>();

  function persistCollapsed() {
    try { doc.defaultView?.localStorage.setItem(COLLAPSED_KEY, JSON.stringify([...collapsed])); }
    catch { /* Keep the current window state even without storage. */ }
  }

  function removeRow(row: HTMLElement) {
    row.removeAttribute("data-tf-folder-row");
    row.removeAttribute("data-tf-folder-member");
    row.removeAttribute("data-tf-folder-last");
    row.removeAttribute("data-tf-folder-hidden");
    row.style.removeProperty("--tf-folder-order");
    labels.get(row)?.remove();
    labels.delete(row);
  }

  function createFolderIcon() {
    const icon = doc.createElement("span");
    icon.className = "tf-folder-icon";
    icon.setAttribute("aria-hidden", "true");
    icon.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z"/></svg>`;
    return icon;
  }

  function notify() {
    const hasFolders = activeFolderKeys.size > 0;
    const allCollapsed = hasFolders && [...activeFolderKeys].every(key => collapsed.has(key));
    options.onChange?.(allCollapsed, hasFolders);
  }

  function update(next: ReadonlyMap<string, ProjectFolderMatch>, monograms = showMonograms, nextOptions: ProjectFolderViewOptions = options) {
    matches = next;
    showMonograms = monograms;
    options = nextOptions;
    const nextFolderKeys = new Set<string>();
    const membersByList = new Map<HTMLElement, Map<HTMLElement, ProjectFolderMatch>>();
    if (matches.size) for (const row of doc.querySelectorAll<HTMLElement>('[data-sidebar-visibility-group^="project:"]')) {
      const match = matches.get(row.dataset.sidebarVisibilityGroup!.slice("project:".length));
      const list = row.parentElement;
      if (!match || !list || !row.querySelector("[data-sidebar-sticky-project-item]")) continue;
      if (!membersByList.has(list)) membersByList.set(list, new Map());
      membersByList.get(list)!.set(row, match);
    }
    const usedRows = new Set<HTMLElement>();
    for (const [list, members] of membersByList) {
      lists.add(list);
      setAttr(list, "data-tf-project-folders", "");
      const children = Array.from(list.children).filter((child): child is HTMLElement => child instanceof doc.defaultView!.HTMLElement && !child.hasAttribute("data-tf-folder-heading"));
      const grouped = new Map<string, HTMLElement[]>();
      const leadingRows: HTMLElement[] = [];
      const unassignedRows: HTMLElement[] = [];
      const tailRows: HTMLElement[] = [];
      let seenProject = false;
      for (const row of children) {
        const parent = members.get(row);
        if (parent) {
          seenProject = true;
          if (!grouped.has(parent.name)) grouped.set(parent.name, []);
          grouped.get(parent.name)!.push(row);
          continue;
        }
        const visGroup = row.dataset.sidebarVisibilityGroup;
        const projectId = visGroup?.startsWith("project:") ? visGroup.slice("project:".length) : null;
        const isProject = Boolean(projectId && row.querySelector("[data-sidebar-sticky-project-item]"));
        const isPersonal = Boolean(projectId && options.personalProjectIds?.has(projectId));
        if (isProject && !isPersonal) {
          seenProject = true;
          unassignedRows.push(row);
        } else if (isPersonal || seenProject) {
          tailRows.push(row);
        } else {
          leadingRows.push(row);
        }
      }

      const activeHeadingNames = new Set(grouped.keys());
      if (unassignedRows.length > 0) activeHeadingNames.add(UNASSIGNED_FOLDER_KEY);
      const headings = buttons.get(list) ?? new Map();
      buttons.set(list, headings);
      for (const [name, button] of headings) if (!activeHeadingNames.has(name)) { button.remove(); headings.delete(name); }
      const placed = new Set<string>();
      let order = 0;

      for (const row of leadingRows) {
        if (row.hasAttribute("data-tf-folder-member")) removeRow(row);
        setAttr(row, "data-tf-folder-row", "");
        setStyleVar(row, "--tf-folder-order", String(order++));
        usedRows.add(row);
      }

      function ensureHeading(headingId: string, label: string, folderKey: string, insertBeforeEl: HTMLElement, isPseudo = false) {
        nextFolderKeys.add(folderKey);
        let button = headings.get(headingId);
        if (!button) {
          button = doc.createElement("button");
          button.type = "button";
          button.dataset.tfFolderHeading = "";
          if (isPseudo) button.dataset.tfFolderPseudo = "all";
          const chevron = doc.createElement("span");
          chevron.className = "tf-folder-chevron";
          chevron.setAttribute("aria-hidden", "true");
          const icon = createFolderIcon();
          const title = doc.createElement("span");
          title.className = "tf-folder-title";
          title.textContent = label;
          const count = doc.createElement("span");
          count.className = "tf-folder-count";
          count.setAttribute("aria-hidden", "true");
          count.setAttribute("hidden", "");
          button.append(icon, title, count, chevron);
          button.onclick = () => {
            if (collapsed.has(folderKey)) {
              if (options.accordion) {
                for (const otherKey of activeFolderKeys) if (otherKey !== folderKey) collapsed.add(otherKey);
              }
              collapsed.delete(folderKey);
            } else {
              collapsed.add(folderKey);
            }
            persistCollapsed();
            update(matches, showMonograms, options);
          };
          headings.set(headingId, button);
        }
        const countEl = button?.querySelector?.(".tf-folder-count") as HTMLElement | null;
        const countInfo = options.showCounts ? options.folderCounts?.get(folderKey) : undefined;
        if (countEl) {
          if (countInfo && countInfo.total > 0) {
            const text = countInfo.fresh > 0 ? `${countInfo.fresh}/${countInfo.total}` : String(countInfo.total);
            if (countEl.textContent !== text) countEl.textContent = text;
            toggleAttr(countEl, "data-tf-has-fresh", countInfo.fresh > 0);
            const title = countInfo.fresh > 0
              ? `Свежих тредов: ${countInfo.fresh}, всего: ${countInfo.total}`
              : `Всего тредов: ${countInfo.total}`;
            if (countEl.title !== title) countEl.title = title;
            toggleAttr(countEl, "hidden", false);
          } else {
            toggleAttr(countEl, "hidden", true);
          }
        }
        const isCollapsed = collapsed.has(folderKey);
        if (button.parentElement !== list || button.nextElementSibling !== insertBeforeEl) list.insertBefore(button, insertBeforeEl);
        setAttr(button, "aria-expanded", String(!isCollapsed));
        setStyleVar(button, "--tf-folder-order", String(order++));
        return isCollapsed;
      }

      for (const row of children) {
        const parent = members.get(row);
        if (!parent || placed.has(parent.name)) continue;
        placed.add(parent.name);
        const folderKey = normalize(parent.name);
        const groupRows = grouped.get(parent.name)!;
        const isCollapsed = ensureHeading(parent.name, parent.name, folderKey, row);
        for (let i = 0; i < groupRows.length; i++) {
          const memberRow = groupRows[i];
          usedRows.add(memberRow);
          setAttr(memberRow, "data-tf-folder-member", "");
          toggleAttr(memberRow, "data-tf-folder-last", i === groupRows.length - 1);
          setStyleVar(memberRow, "--tf-folder-order", String(order++));
          toggleAttr(memberRow, "data-tf-folder-hidden", isCollapsed);
          const alias = members.get(memberRow)!.label;
          const header = memberRow.querySelector('[data-sidebar-sticky-project-item] [data-sidebar="group-label"]');
          if (alias && header) {
            let label = labels.get(memberRow);
            if (!label || label.parentElement !== header) {
              label?.remove();
              label = doc.createElement("span");
              label.className = "tf-project-role";
              header.insertBefore(label, header.lastElementChild);
              labels.set(memberRow, label);
            }
            if (label.textContent !== alias) label.textContent = alias;
          } else if (labels.has(memberRow)) {
            labels.get(memberRow)?.remove();
            labels.delete(memberRow);
          }
        }
      }

      if (unassignedRows.length > 0) {
        const isCollapsed = ensureHeading(UNASSIGNED_FOLDER_KEY, UNASSIGNED_FOLDER_NAME, UNASSIGNED_FOLDER_KEY, unassignedRows[0], true);
        for (let i = 0; i < unassignedRows.length; i++) {
          const memberRow = unassignedRows[i];
          usedRows.add(memberRow);
          setAttr(memberRow, "data-tf-folder-member", "");
          toggleAttr(memberRow, "data-tf-folder-last", i === unassignedRows.length - 1);
          setStyleVar(memberRow, "--tf-folder-order", String(order++));
          toggleAttr(memberRow, "data-tf-folder-hidden", isCollapsed);
          if (labels.has(memberRow)) {
            labels.get(memberRow)?.remove();
            labels.delete(memberRow);
          }
        }
      }

      for (const row of tailRows) {
        if (row.hasAttribute("data-tf-folder-member")) removeRow(row);
        setAttr(row, "data-tf-folder-row", "");
        setStyleVar(row, "--tf-folder-order", String(order++));
        usedRows.add(row);
      }
    }
    for (const row of rows) if (!usedRows.has(row)) removeRow(row);
    rows.clear();
    for (const row of usedRows) rows.add(row);
    for (const list of lists) if (!membersByList.has(list)) {
      list.removeAttribute("data-tf-project-folders");
      for (const button of buttons.get(list)?.values() ?? []) button.remove();
      buttons.delete(list);
      lists.delete(list);
    }
    activeFolderKeys = nextFolderKeys;
    notify();
  }

  function toggleAll() {
    if (!activeFolderKeys.size) return;
    const allCollapsed = [...activeFolderKeys].every(key => collapsed.has(key));
    if (allCollapsed) {
      for (const key of activeFolderKeys) collapsed.delete(key);
    } else {
      for (const key of activeFolderKeys) collapsed.add(key);
    }
    persistCollapsed();
    update(matches, showMonograms, options);
  }

  return { update, toggleAll, dispose: () => update(new Map()) };
}
