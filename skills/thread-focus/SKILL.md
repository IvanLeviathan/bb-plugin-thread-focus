---
name: thread-focus
description: Project monograms and the automatic user-action inbox in BB's sidebar.
---

Thread Focus decorates the native Thread list plugin. It uses BB theme colors,
creates project monograms from project names, and lifts active, visible threads
with pending questions or approvals into “Нужно ваше действие” above all groups.
Answering the interaction moves the thread to “В работе” if work continues.
Running threads appear in this group below requests for user action, including
threads from collapsed projects. Pinned project threads show their project name
under the title. Pin and unpin use BB's native thread actions.

Unread successful and failed completions follow in “Завершённые” above the
native list, with the same root-thread completion rule as BB once work stops.
Opening a thread uses BB's read tracking. When it is read, its native row returns,
including Pinned if it is pinned.

Running indicators are green; pending questions/approvals are yellow and take
precedence over running status. Search rows use the same states. Waiting for a
host, unread messages and queued work alone do not count as running/user input.

Each project initially shows the first five thread rows in BB's current order.
“Показать ещё” reveals the remaining rows for that project. “Свернуть” shows
five again. Search still covers all projects and threads.

The search box above the list matches project names and thread titles, including
collapsed projects, case-insensitively with е/ё treated alike. Matching a project
lists its active visible threads; other queries retain only matching threads
under their project. It never changes collapse state. Clear with the button or
Escape; selecting a result also clears it. Search is local to the app window.

Thread rows are indented and show compact time since the last user/assistant message.
The tooltip shows the exact date. Times come from
one deferred tail segment per thread revision (three requests at a time, cached),
not from thread.updatedAt or read receipts. Labels refresh every minute.
Labels use <1м below one minute, minutes below one hour, hours below one day,
and days after that (5м, 3ч, 2д).
Unknown timestamps show a dash. Control provider icons via the native
Thread list showProviderIcons preference.

The plugin uses public live sidebar data; it does not change threads, projects,
pinning, sorting preferences, or archived/hidden state. Native project headers,
collapse controls, and menus remain in place. Inbox rows use BB's thread menus.

The projectFolders setting adds collapsible sidebar groups. Each line uses
`Group | Project: Dev | Another project: Prod`. Projects can be referenced by
exact name or ID, and labels are optional. Group names and labels also match
the sidebar search. The collapsed state lives in each browser or app profile.
Edit in Settings → Installed plugins → Thread Focus, or with `bb plugin config`.
The folder button beside sidebar search opens the visual editor. It supports
creating, renaming and dissolving a group, updating project labels, and adding
or removing individual members through the project picker. These operations
change only the plugin setting and do not delete projects or threads.

The following boolean settings are enabled by default and take effect immediately
in Settings → Installed plugins → Thread Focus or via `bb plugin config`:

- `showSearch` shows the sidebar search field.
- `showProjectFolders` shows project groups, environment labels and their editor.
  Turning it off keeps the saved groups available for re-enabling.
- `showWaitingSection`, `showRunningSection` and `showCompletedSection` show their
  respective sections. Turning off a section returns its threads to the native list.
- `showProjectMonograms` shows project and group initials, including in search.
- `showMessageAge` shows message ages and enables timeline reads for them.
- `showPinnedProjectNames` shows project names under native pinned rows.
- `colorNativeStatuses` colors running and waiting indicators in the native list.
- `useSidebarSpacing` enables thread indentation and project separators.

Disable Thread Focus in
Settings → Plugins to restore the native list. It requires BB 0.49 with SDK
0.6.132 or newer and the native Thread list layout's sidebar DOM attributes.
