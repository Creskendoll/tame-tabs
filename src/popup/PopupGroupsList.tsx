import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import type { BackgroundRequest, WindowGroupSnapshot } from '../shared/messages';
import { ColorPicker } from '../ui/ColorPicker';
import { useI18n } from '../ui/useI18n';
import { normalizeGroupTitle, shouldShowReset } from '../ui/useWindowGroups';

interface PopupGroupsListProps {
  snapshot: WindowGroupSnapshot | null;
  runAction: (request: BackgroundRequest) => Promise<boolean>;
}

export default function PopupGroupsList({ snapshot, runAction }: PopupGroupsListProps) {
  const { t } = useI18n();
  const [groupsOpen, setGroupsOpen] = useState(false);
  const [expandedGroupId, setExpandedGroupId] = useState<number | null>(null);
  const [editingGroupId, setEditingGroupId] = useState<number | null>(null);
  const [draftTitle, setDraftTitle] = useState('');
  const suppressBlurRef = useRef(false);
  const editInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (editingGroupId !== null) editInputRef.current?.focus();
  }, [editingGroupId]);

  if (!snapshot || snapshot.groups.length === 0) return null;

  function startEditing(groupId: number, title: string) {
    suppressBlurRef.current = false;
    setDraftTitle(title);
    setEditingGroupId(groupId);
  }

  async function commitEdit(group: WindowGroupSnapshot['groups'][number]) {
    if (editingGroupId !== group.groupId) return;
    setEditingGroupId(null);
    const title = normalizeGroupTitle(draftTitle);
    if (!title || title === group.title) return;
    await runAction({ type: 'RENAME_MANAGED_GROUP', groupId: group.groupId, title });
  }

  function handleEditKeyDown(
    event: KeyboardEvent<HTMLInputElement>,
    group: WindowGroupSnapshot['groups'][number],
  ) {
    if (event.key === 'Enter') {
      event.preventDefault();
      suppressBlurRef.current = true;
      void commitEdit(group);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      suppressBlurRef.current = true;
      setEditingGroupId(null);
    }
  }

  return (
    <section aria-label={t('popup.tabGroups')} className="rounded-field bg-base-200">
      <button
        type="button"
        aria-expanded={groupsOpen}
        className="w-full flex items-center justify-between px-4 py-2 text-left"
        onClick={() => setGroupsOpen((open) => !open)}
      >
        <span className="text-sm font-medium">{t('popup.tabGroups')}</span>
        <span className="flex items-center gap-2 text-xs text-base-content/60">
          <span>{snapshot.groups.length}</span>
          <svg
            className={`h-4 w-4 shrink-0 transition-transform ${groupsOpen ? 'rotate-180' : ''}`}
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="m6 9 6 6 6-6" />
          </svg>
        </span>
      </button>
      {groupsOpen ? (
        <div className="max-h-72 overflow-y-auto divide-y divide-base-300/60 border-t border-base-300/60">
          {snapshot.groups.map((group) => {
            const expanded = expandedGroupId === group.groupId;
            const editing = editingGroupId === group.groupId;
            const title = group.title || t('grouped.untitledGroup');
            const resetTitle =
              group.managedByTameTabs && group.defaultTitle ? group.defaultTitle : null;
            const showReset = resetTitle !== null && shouldShowReset(group.title, resetTitle);
            const actionButtons = (
              <>
                {editing ? null : (
                  <button
                    type="button"
                    className="btn btn-ghost btn-xs btn-square"
                    aria-label={t('grouped.renameGroupAria', { title })}
                    title={t('grouped.renameGroupAria', { title })}
                    onClick={() => startEditing(group.groupId, group.title)}
                  >
                    <svg
                      className="h-4 w-4"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <path d="M12 20h9" />
                      <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z" />
                    </svg>
                  </button>
                )}
                {showReset ? (
                  <button
                    type="button"
                    className="btn btn-ghost btn-xs btn-square"
                    aria-label={t('grouped.resetTitleAria', { title: resetTitle })}
                    title={t('grouped.resetTitleAria', { title: resetTitle })}
                    onClick={() =>
                      void runAction({
                        type: 'RENAME_MANAGED_GROUP',
                        groupId: group.groupId,
                        title: resetTitle,
                      })
                    }
                  >
                    <svg
                      className="h-4 w-4"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
                      <path d="M3 3v5h5" />
                    </svg>
                  </button>
                ) : null}
                <button
                  type="button"
                  className="btn btn-ghost btn-xs btn-square text-error"
                  aria-label={t('grouped.dissolveGroupAria', { title })}
                  title={t('grouped.dissolveGroupAria', { title })}
                  onClick={() =>
                    void runAction({
                      type: 'DISSOLVE_MANAGED_GROUP',
                      groupId: group.groupId,
                    })
                  }
                >
                  <svg
                    className="h-4 w-4"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M4 5v14a1 1 0 0 0 1 1h14" />
                    <path d="M13 5h5a1 1 0 0 1 1 1v5" />
                    <path d="m9 15 6-6" />
                    <path d="M10 9h5v5" />
                  </svg>
                </button>
              </>
            );
            return (
              <div key={group.groupId} data-group-id={group.groupId}>
                <div className="group/row flex items-center gap-2 px-2 py-2 hover:bg-base-300 focus-within:bg-base-300">
                  <ColorPicker
                    compact
                    value={group.color}
                    onChange={(color) =>
                      void runAction({
                        type: 'RECOLOR_MANAGED_GROUP',
                        groupId: group.groupId,
                        color,
                      })
                    }
                    ariaLabel={t('grouped.groupColorAria', { title })}
                  />
                  {editing ? (
                    <input
                      ref={editInputRef}
                      type="text"
                      className="input input-xs flex-1 min-w-0"
                      aria-label={t('grouped.groupTitleAria')}
                      value={draftTitle}
                      onChange={(event) => setDraftTitle(event.target.value)}
                      onKeyDown={(event) => handleEditKeyDown(event, group)}
                      onBlur={() => {
                        if (suppressBlurRef.current) {
                          suppressBlurRef.current = false;
                          return;
                        }
                        void commitEdit(group);
                      }}
                    />
                  ) : (
                    <button
                      type="button"
                      aria-expanded={expanded}
                      aria-label={
                        expanded
                          ? t('grouped.collapseGroupAria', { title })
                          : t('grouped.expandGroupAria', { title })
                      }
                      className="flex-1 min-w-0 truncate text-left text-sm"
                      onClick={() => setExpandedGroupId(expanded ? null : group.groupId)}
                    >
                      {title}
                    </button>
                  )}
                  {editing ? (
                    <div className="shrink-0 flex items-center">{actionButtons}</div>
                  ) : (
                    <div className="relative shrink-0 flex items-center justify-end pr-2">
                      <span className="text-xs text-base-content/60 transition-opacity group-hover/row:opacity-0 group-focus-within/row:opacity-0">
                        {group.tabs.length}
                      </span>
                      <div className="pointer-events-none absolute right-0 flex items-center rounded-field bg-base-200 pl-2 opacity-0 transition-opacity group-hover/row:pointer-events-auto group-hover/row:bg-base-300 group-hover/row:opacity-100 group-focus-within/row:pointer-events-auto group-focus-within/row:bg-base-300 group-focus-within/row:opacity-100">
                        {actionButtons}
                      </div>
                    </div>
                  )}
                </div>
                {expanded ? (
                  <ul className="pl-8 pr-2 pb-2 space-y-2">
                    {group.tabs.map((tab) => {
                      const tabTitle =
                        tab.title || tab.url || t('grouped.tabFallback', { id: tab.tabId });
                      return (
                        <li
                          key={tab.tabId}
                          className="group/tab relative flex items-center rounded-field hover:bg-base-300 focus-within:bg-base-300"
                        >
                          <button
                            type="button"
                            className="flex-1 min-w-0 truncate text-left text-xs px-2 py-2"
                            title={tab.url}
                            onClick={() =>
                              void runAction({
                                type: 'FOCUS_TAB',
                                tabId: tab.tabId,
                                windowId: snapshot.windowId,
                              })
                            }
                          >
                            {tabTitle}
                          </button>
                          <button
                            type="button"
                            className="btn btn-ghost btn-xs btn-square pointer-events-none absolute right-0 bg-base-200 opacity-0 transition-opacity group-hover/tab:pointer-events-auto group-hover/tab:bg-base-300 group-hover/tab:opacity-100 group-focus-within/tab:pointer-events-auto group-focus-within/tab:bg-base-300 group-focus-within/tab:opacity-100"
                            aria-label={t('grouped.ungroupTabAria', { title: tabTitle })}
                            title={t('grouped.ungroup')}
                            onClick={() =>
                              void runAction({ type: 'UNGROUP_TAB', tabId: tab.tabId })
                            }
                          >
                            <svg
                              className="h-4 w-4"
                              viewBox="0 0 24 24"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="1.5"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              aria-hidden="true"
                            >
                              <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
                              <path d="m16 17 5-5-5-5" />
                              <path d="M21 12H9" />
                            </svg>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                ) : null}
              </div>
            );
          })}
        </div>
      ) : null}
    </section>
  );
}
