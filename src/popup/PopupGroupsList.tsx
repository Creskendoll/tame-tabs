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
    <section className="space-y-2">
      <h2 className="text-xs font-medium opacity-70">{t('popup.tabGroups')}</h2>
      <div className="max-h-72 overflow-y-auto space-y-2">
        {snapshot.groups.map((group) => {
          const expanded = expandedGroupId === group.groupId;
          const editing = editingGroupId === group.groupId;
          const title = group.title || t('grouped.untitledGroup');
          const resetTitle =
            group.managedByTameTabs && group.defaultTitle ? group.defaultTitle : null;
          const showReset = resetTitle !== null && shouldShowReset(group.title, resetTitle);
          return (
            <div
              key={group.groupId}
              className={`collapse border border-base-300 bg-base-100 ${expanded ? 'collapse-open' : 'collapse-close'}`}
            >
              <div className="collapse-title p-2 min-h-0 flex items-center gap-1">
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
                    className="input input-bordered input-xs flex-1 min-w-0"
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
                    className="flex-1 min-w-0 flex items-center gap-1 text-left"
                    onClick={() => setExpandedGroupId(expanded ? null : group.groupId)}
                  >
                    <svg
                      className={`h-4 w-4 shrink-0 transition-transform ${expanded ? 'rotate-90' : ''}`}
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <path d="m9 18 6-6-6-6" />
                    </svg>
                    <span className="min-w-0 flex-1 truncate text-sm">{title}</span>
                    <span className="badge badge-ghost badge-xs shrink-0">{group.tabs.length}</span>
                  </button>
                )}
                <div className="shrink-0 flex items-center gap-1">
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
                      <path d="M18 6 6 18" />
                      <path d="m6 6 12 12" />
                    </svg>
                  </button>
                </div>
              </div>
              <div className="collapse-content px-2 pb-2 pt-0">
                <ul className="space-y-1">
                  {group.tabs.map((tab) => {
                    const tabTitle =
                      tab.title || tab.url || t('grouped.tabFallback', { id: tab.tabId });
                    return (
                      <li
                        key={tab.tabId}
                        className="flex items-center justify-between gap-2 rounded px-2 py-1 hover:bg-base-200"
                      >
                        <button
                          type="button"
                          className="flex-1 min-w-0 truncate text-left text-xs"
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
                          className="btn btn-ghost btn-xs"
                          aria-label={t('grouped.ungroupTabAria', { title: tabTitle })}
                          onClick={() => void runAction({ type: 'UNGROUP_TAB', tabId: tab.tabId })}
                        >
                          {t('grouped.ungroup')}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
