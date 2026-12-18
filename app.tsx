import "./app.css";
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { MouseEvent } from "react";
import {
  definePluginApp,
  experimental_Icon as Icon,
  experimental_useSidebarThreads as useSidebarThreads,
  experimental_ThreadActionsMenu as ThreadActionsMenu,
  experimental_ThreadActionsContextMenu as ThreadActionsContextMenu,
  useBbContext,
  useBbNavigate,
  useSdk,
  useSettings,
  experimental_usePluginId as usePluginId,
} from "@get-bb/plugin-sdk/app";
import { attentionThreads, messageAge, messageAgeBucket, needsUserAction, projectIdentity, searchSidebar, threadVisualState, unreadCompletion } from "./model.mjs";
import { enhanceSidebar, type ProjectMarkStyle, type ProjectVisualState } from "./sidebar";
import { useMessageTimes } from "./use-message-times";
import { matchProjectFolders, UNASSIGNED_FOLDER_KEY, type FolderCount } from "./project-folders";
import { FolderSettingsChanged, ProjectFolderEditor, ProjectFolderEditorButton } from "./project-folder-editor";
import type { CSSProperties } from "react";

// Derive from the public hook so this stays aligned with the installed SDK.
type SidebarThread = ReturnType<typeof useSidebarThreads>["threads"][number];
type SidebarProject = ReturnType<typeof useSidebarThreads>["projects"][number];

function closeMobileSidebar() {
  if (document.querySelector('[data-sidebar="panel"][aria-modal="true"][data-state="open"]')) {
    document.querySelector<HTMLButtonElement>('[data-sidebar="trigger"][aria-expanded="true"]')?.click();
  }
}

function QuestionIcon() {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M21 11.5a9 9 0 0 1-9 9 10 10 0 0 1-4-.9L3 21l1.4-4.6A9 9 0 1 1 21 11.5Z" />
    <path d="M9.6 8.8a2.5 2.5 0 0 1 4.8.9c0 1.7-2.4 1.9-2.4 3.5M12 16h.01" />
  </svg>;
}

function AttentionRow({ thread, projectName, age, ageBucket, onOpen, compact = false }: {
  thread: SidebarThread; projectName: string; age: ReturnType<typeof messageAge> | null; ageBucket?: string; onOpen?: () => void; compact?: boolean;
}) {
  const navigate = useBbNavigate();
  const { threadId } = useBbContext();
  const waiting = needsUserAction(thread);
  const completion = unreadCompletion(thread);
  const badge = waiting ? "waiting" : completion;
  const visualState = threadVisualState(thread);
  const waitingLabel = thread.indicator === "waiting-for-input" && thread.indicatorLabel || "Нужен ваш ответ или подтверждение";
  const label = waiting ? waitingLabel :
    completion === "success" ? "Готово · непрочитано" :
    completion === "error" ? "Завершилось с ошибкой · непрочитано" : "";
  const actionTarget = {
    ...thread,
    environment: thread.environment?.id ? { id: thread.environment.id, path: thread.environment.path } : null,
  };

  function open(event: MouseEvent<HTMLAnchorElement>) {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    // Preserve the native mobile drawer closing behavior when the source row
    // exists, including while our CSS lifts it out of the project group.
    const nativeAnchor = Array.from(document.querySelectorAll<HTMLAnchorElement>("a[data-sidebar-thread-id]"))
      .find((anchor) => anchor.dataset.sidebarThreadId === thread.id && !anchor.closest("[data-tf-inbox-mount]"));
    if (nativeAnchor) nativeAnchor.click();
    else {
      // A collapsed project has no mounted native row to close its drawer.
      closeMobileSidebar();
      navigate.toThread(thread.id);
    }
    onOpen?.();
  }

  return <ThreadActionsContextMenu thread={actionTarget}>
    <div className="tf-attention-row" data-needs-input={waiting || undefined} data-active={threadId === thread.id || undefined}>
      <a className="tf-attention-link" href={thread.href} onClick={open}
        data-sidebar-thread-id={thread.id} data-sidebar-thread-shortcut-target=""
        aria-label={[thread.displayTitle, projectName, label].filter(Boolean).join(". ")}
        aria-current={threadId === thread.id ? "page" : undefined}>
        {age && <span className="tf-thread-age" data-tf-age-bucket={ageBucket} title={age.title} aria-label={age.title}>{age.text}</span>}
        <span className="tf-attention-copy">
          <span className="tf-attention-title">{thread.displayTitle}</span>
          {!compact && <span className="tf-attention-project">{projectName}</span>}
        </span>
        {badge ?
          <span className="tf-status-badge" data-status={badge} title={label} aria-hidden="true">
            {badge === "success" ? <Icon name="Check" aria-hidden="true" /> : badge === "waiting" ? "?" : "×"}
          </span> : visualState === "running" &&
          <span className="tf-running-icon" title="Тред работает" role="img" aria-label="Тред работает">
            <span className="tf-running-spinner" aria-hidden="true" />
          </span>}
      </a>
      <ThreadActionsMenu thread={actionTarget} trigger={(props) =>
        <button {...props} className={[props.className, "tf-thread-menu"].filter(Boolean).join(" ")} aria-label={`Действия: ${thread.displayTitle}`}>
          <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/></svg>
        </button>
      } />
    </div>
  </ThreadActionsContextMenu>;
}

function ProjectSearchLink({ project, count, environmentLabel, showMonogram, onOpen }: {
  project: SidebarProject; count: number; environmentLabel?: string; showMonogram: boolean; onOpen: () => void;
}) {
  const navigate = useBbNavigate();
  const identity = showMonogram ? projectIdentity(project.name) : null;
  function open(event: MouseEvent<HTMLAnchorElement>) {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    closeMobileSidebar();
    navigate.toProject(project.id);
    onOpen();
  }
  return <a className="tf-search-project" href={project.href} onClick={open} title={`Открыть проект ${project.name}`}>
    {identity && <span className="tf-project-mark" style={{ "--tf-hue": identity.hue } as CSSProperties} aria-hidden="true">{identity.monogram}</span>}
    <span className="tf-search-project-name">{project.isPersonal ? "Личные треды" : project.name}</span>
    {environmentLabel && <span className="tf-project-role" title={environmentLabel}>{environmentLabel}</span>}
    <span className="tf-search-count" aria-label={`Тредов: ${count}`}>{count}</span>
  </a>;
}

function SearchField({ query, onChange }: { query: string; onChange: (query: string) => void }) {
  const input = useRef<HTMLInputElement>(null);
  return <div className="tf-search-field">
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4.5 4.5"/></svg>
    <input ref={input} type="search" value={query} placeholder="Проекты и треды" aria-label="Поиск проектов и тредов"
      autoComplete="off" spellCheck={false} onChange={event => onChange(event.target.value)}
      onKeyDown={event => { if (event.key === "Escape" && query) { event.preventDefault(); event.stopPropagation(); onChange(""); } }} />
    {query && <button className="tf-search-clear" type="button" aria-label="Очистить поиск" onClick={() => { onChange(""); input.current?.focus(); }}>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true"><path d="m7 7 10 10M7 17 17 7"/></svg>
    </button>}
  </div>;
}

function SidebarEnhancements() {
  const { threads, projects } = useSidebarThreads();
  const { values, isLoading } = useSettings();
  const showSearch = values?.showSearch !== false;
  const showProjectFolders = values?.showProjectFolders !== false;
  const projectThreadLimit = typeof values?.projectThreadLimit === "number" ? values.projectThreadLimit : 3;
  const staleAfterDays = typeof values?.staleAfterDays === "number" ? values.staleAfterDays : 7;
  const dimStaleThreads = values?.dimStaleThreads !== false;
  const collapseStaleThreads = values?.collapseStaleThreads !== false;
  const hideEmptyFolderProjects = values?.hideEmptyFolderProjects !== false;
  const showCollapsedCounts = values?.showCollapsedCounts !== false;
  const accordionFolders = values?.accordionFolders === true;
  const compactSidebar = values?.compactSidebar !== false;
  const showWaitingSection = values?.showWaitingSection !== false;
  const showRunningSection = values?.showRunningSection !== false;
  const showCompletedSection = values?.showCompletedSection !== false;
  const showProjectMonograms = values?.showProjectMonograms !== false;
  const projectMarkStyle: ProjectMarkStyle = (
    values?.projectMarkStyle === "dot-status" ||
    values?.projectMarkStyle === "dot-hash" ||
    values?.projectMarkStyle === "subtle-monogram" ||
    values?.projectMarkStyle === "monogram" ||
    values?.projectMarkStyle === "none"
  ) ? values.projectMarkStyle : "dot-status";
  const calmProjectCounts = values?.calmProjectCounts !== false;
  const dimEmptyProjects = values?.dimEmptyProjects !== false;
  const showMessageAge = values?.showMessageAge !== false;
  const showPinnedProjectNames = values?.showPinnedProjectNames !== false;
  const colorNativeStatuses = values?.colorNativeStatuses !== false;
  const useSidebarSpacing = values?.useSidebarSpacing !== false;
  const [folderState, setFolderState] = useState({ allCollapsed: false, hasFolders: false });
  const sdk = useSdk();
  const pluginId = usePluginId();
  const storedSetting = typeof values?.projectFolders === "string" ? values.projectFolders : "";
  const [recentSave, setRecentSave] = useState<{ previous: string; value: string } | null>(null);
  const folderSetting = recentSave?.previous === storedSetting ? recentSave.value : storedSetting;
  const [editorMount, setEditorMount] = useState<HTMLElement | null>(null);
  const projectFolders = useMemo(() =>
    showProjectFolders ? matchProjectFolders(folderSetting, projects) : undefined,
  [showProjectFolders, folderSetting, projects]);
  const [query, setQuery] = useState("");
  const searching = showSearch && query.trim().length > 0;
  const results = searching ? searchSidebar(projects, threads, query, projectFolders) : [];
  const [now, setNow] = useState(Date.now);
  const messageTimes = useMessageTimes(threads, now, showMessageAge);
  const attention = showWaitingSection || showRunningSection || showCompletedSection ? attentionThreads(threads) : [];
  const sections = [
    { kind: "waiting", title: "Нужно ваше действие", countLabel: "Ожидают ответа", icon: <QuestionIcon />,
      items: showWaitingSection ? attention.filter(needsUserAction) : [] },
    { kind: "running", title: "В работе", countLabel: "Тредов в работе", icon: <Icon name="Play" aria-hidden="true" />,
      items: showRunningSection ? attention.filter(thread => threadVisualState(thread) === "running") : [] },
    { kind: "completed", title: "Завершённые", countLabel: "Непрочитанных завершений", icon: <Icon name="Check" aria-hidden="true" />,
      items: showCompletedSection ? attention.filter(unreadCompletion) : [] },
  ].filter(section => section.items.length > 0);
  const [mounts, setMounts] = useState<HTMLElement[]>([]);
  const controller = useRef<ReturnType<typeof enhanceSidebar> | null>(null);

  useEffect(() => {
    if (!showSearch) setQuery("");
    if (!showProjectFolders) setEditorMount(null);
  }, [showSearch, showProjectFolders]);

  useEffect(() => {
    if (recentSave && recentSave.previous !== storedSetting) setRecentSave(null);
  }, [recentSave, storedSetting]);

  async function saveProjectFolders(value: string, previous: string) {
    const current = await sdk.plugins.getSettings({ pluginId });
    if ((current.values.projectFolders ?? "") !== previous) throw new FolderSettingsChanged();
    await sdk.plugins.updateSettings({ pluginId, values: { projectFolders: value } });
    setRecentSave({ previous: storedSetting, value });
  }

  useEffect(() => {
    if (!showMessageAge) return;
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 60_000);
    const refresh = () => { if (!document.hidden) setNow(Date.now()); };
    document.addEventListener("visibilitychange", refresh);
    return () => { window.clearInterval(timer); document.removeEventListener("visibilitychange", refresh); };
  }, [showMessageAge]);

  useEffect(() => {
    const instance = enhanceSidebar(document, setMounts);
    controller.current = instance;
    return () => { instance.dispose(); controller.current = null; };
  }, []);
  useEffect(() => {
    const threadStates = new Map<string, "running" | "waiting">();
    const projectNames = new Map(projects.filter(project => !project.isPersonal).map(project => [project.id, project.name]));
    const personalProjectIds = new Set(projects.filter(project => project.isPersonal).map(project => project.id));
    const pinnedProjectNames = new Map<string, string>();
    const projectCounts = new Map<string, FolderCount>();
    const projectStates = new Map<string, ProjectVisualState>();
    const folderCounts = new Map<string, FolderCount>();
    for (const thread of threads) {
      const state = colorNativeStatuses && threadVisualState(thread);
      if (state) threadStates.set(thread.id, state);
      const projectName = projectNames.get(thread.projectId);
      if (showPinnedProjectNames && thread.isPinned && projectName) pinnedProjectNames.set(thread.id, projectName);
      if (!thread.isHidden && !thread.isArchived) {
        const rawVisual = threadVisualState(thread);
        const isWaiting = needsUserAction(thread);
        const isFresh = messageAgeBucket(messageTimes.get(thread.id), now, staleAfterDays) === "fresh" || Boolean(rawVisual);
        const prevState = projectStates.get(thread.projectId);
        if (isWaiting) projectStates.set(thread.projectId, "waiting");
        else if (isFresh && prevState !== "waiting") projectStates.set(thread.projectId, "active");
        else if (!prevState) projectStates.set(thread.projectId, "idle");
        const pCount = projectCounts.get(thread.projectId) ?? { total: 0, fresh: 0 };
        pCount.total++;
        if (isFresh) pCount.fresh++;
        projectCounts.set(thread.projectId, pCount);
        const folder = projectFolders?.get(thread.projectId);
        if (folder) {
          const folderKey = folder.name.normalize("NFKC").trim().toLowerCase();
          const fCount = folderCounts.get(folderKey) ?? { total: 0, fresh: 0 };
          fCount.total++;
          if (isFresh) fCount.fresh++;
          folderCounts.set(folderKey, fCount);
        } else if (!personalProjectIds.has(thread.projectId)) {
          const allCount = folderCounts.get(UNASSIGNED_FOLDER_KEY) ?? { total: 0, fresh: 0 };
          allCount.total++;
          if (isFresh) allCount.fresh++;
          folderCounts.set(UNASSIGNED_FOLDER_KEY, allCount);
        }
      }
    }
    for (const project of projects) {
      if (!projectStates.has(project.id)) projectStates.set(project.id, "empty");
    }
    controller.current?.update({
      projects,
      attentionIds: new Set(sections.flatMap(section => section.items.map(thread => thread.id))),
      messageTimes, now, searching, threadStates, pinnedProjectNames, projectFolders,
      showProjectMonograms, showMessageAge, useSidebarSpacing,
      projectThreadLimit, staleAfterDays, dimStaleThreads, collapseStaleThreads,
      hideEmptyFolderProjects, showCollapsedCounts, accordionFolders, compactSidebar,
      projectMarkStyle, calmProjectCounts, dimEmptyProjects, projectStates,
      projectCounts, folderCounts, personalProjectIds,
      onFoldersChange: (allCollapsed, hasFolders) => {
        setFolderState(prev => prev.allCollapsed === allCollapsed && prev.hasFolders === hasFolders ? prev : { allCollapsed, hasFolders });
      },
    });
  });

  const names = new Map(projects.map((project) => [project.id, project.isPersonal ? "Личные треды" : project.name]));
  const showFolderEditor = showProjectFolders && !isLoading;
  const showCollapseAll = showProjectFolders && folderState.hasFolders;
  const showToolbar = showSearch || showFolderEditor || showCollapseAll;
  const ageFor = (thread: SidebarThread) => showMessageAge ? messageAge(messageTimes.get(thread.id), now) : null;
  const bucketFor = (thread: SidebarThread) => showMessageAge ? messageAgeBucket(messageTimes.get(thread.id), now, staleAfterDays) : undefined;
  if (!showToolbar && !sections.length) return null;
  return mounts.map((mount, index) => createPortal(
    <div className="tf-sidebar-tools" data-bb-plugin="thread-focus" data-tf-indent-threads={useSidebarSpacing || undefined} data-tf-compact={compactSidebar || undefined}>
      {showToolbar && <div className="tf-sidebar-toolbar">
        {showSearch && <SearchField query={query} onChange={setQuery} />}
        {showCollapseAll && <button
          type="button"
          className="tf-folder-editor-trigger tf-collapse-all-trigger"
          title={folderState.allCollapsed ? "Развернуть все группы" : "Свернуть все группы"}
          aria-label={folderState.allCollapsed ? "Развернуть все группы" : "Свернуть все группы"}
          onClick={() => controller.current?.toggleAllFolders()}
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            {folderState.allCollapsed
              ? <><path d="m7 9 5-4 5 4"/><path d="m7 15 5 4 5-4"/></>
              : <><path d="m7 6 5 4 5-4"/><path d="m7 18 5-4 5 4"/></>}
          </svg>
        </button>}
        {showFolderEditor && <ProjectFolderEditorButton onClick={() => setEditorMount(mount)} />}
      </div>}
      {showFolderEditor && editorMount === mount && <ProjectFolderEditor value={folderSetting} projects={projects} onSave={saveProjectFolders} onDismiss={() => setEditorMount(null)} />}
      {searching ? <section className="tf-search-results" aria-label="Результаты поиска">
        {!results.length && <p className="tf-search-empty" role="status">Ничего не найдено</p>}
        {results.map(({ project, threads: found }) => <div className="tf-search-group" key={project.id}>
          <ProjectSearchLink
            project={project}
            count={found.length}
            environmentLabel={projectFolders?.get(project.id)?.label}
            showMonogram={showProjectMonograms}
            onOpen={() => setQuery("")}
          />
          {found.map(thread => <AttentionRow key={thread.id} thread={thread} projectName={names.get(project.id) ?? project.name} age={ageFor(thread)} ageBucket={bucketFor(thread)} onOpen={() => setQuery("")} compact />)}
          {!found.length && <p className="tf-search-empty">В проекте пока нет тредов</p>}
        </div>)}
      </section> : sections.map(({ kind, title, countLabel, icon, items }) =>
        <section key={kind} className="tf-inbox" data-kind={kind} aria-label={title}>
          <div className="tf-inbox-heading">
            <span className="tf-heading-icon">{icon}</span>
            <span>{title}</span>
            <span className="tf-inbox-count" aria-label={`${countLabel}: ${items.length}`} role="status">{items.length}</span>
          </div>
          <div className="tf-inbox-rows">{items.map((thread) =>
            <AttentionRow key={thread.id} thread={thread} projectName={names.get(thread.projectId) ?? "Проект"} age={ageFor(thread)} ageBucket={bucketFor(thread)} />
          )}</div>
        </section>)}
    </div>, mount, String(index),
  ));
}

export default definePluginApp((app) => {
  app.slots.experimental_appOverlay({ id: "sidebar-enhancements", component: SidebarEnhancements });
});
