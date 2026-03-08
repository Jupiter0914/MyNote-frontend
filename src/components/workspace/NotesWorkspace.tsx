import { NotebookPen, Search, Settings2, UserCircle2, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import {
  CATEGORY_COLOR_TOKENS,
  defaultCategories,
  mockNotes,
  type CategoryRecord,
  type NoteRecord,
  type WorkspacePrimaryView,
} from "../../data/notes";
import { EditorPanel } from "./EditorPanel";
import { NotesListPanel } from "./NotesListPanel";
import { OverviewPanel } from "./OverviewPanel";
import { Sidebar } from "./Sidebar";
import { TagSelector } from "./TagSelector";
import { createUid, normalizeText } from "./workspaceHelpers";
import type {
  CategoryWithCount,
  DraftState,
  OverviewMetrics,
  PrimaryView,
  SortMode,
  TimeFilter,
  TrendSummary,
  WorkspaceCounts,
} from "./workspaceTypes";

type NotesWorkspaceProps = {
  userName: string;
  onSignOut?: () => void;
};

const EMPTY_DRAFT: DraftState = {
  title: "",
  content: "",
  tags: [],
};

const recentWindowMs = 7 * 24 * 60 * 60 * 1000;

export function NotesWorkspace({ userName, onSignOut }: NotesWorkspaceProps) {
  const [categories, setCategories] = useState<CategoryRecord[]>(defaultCategories);
  const [notes, setNotes] = useState<NoteRecord[]>(mockNotes);

  const [activeView, setActiveView] = useState<WorkspacePrimaryView>("all");
  const [activeCategoryId, setActiveCategoryId] = useState<string | null>(null);

  const [searchText, setSearchText] = useState("");
  const [sortMode, setSortMode] = useState<SortMode>("updatedDesc");
  const [timeFilter, setTimeFilter] = useState<TimeFilter>("all");

  const [selectedNoteId, setSelectedNoteId] = useState<string | null>(null);
  const [editorDraft, setEditorDraft] = useState<DraftState | null>(null);

  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [createDraft, setCreateDraft] = useState<DraftState>(EMPTY_DRAFT);

  const categoryMap = useMemo(() => new Map(categories.map((category) => [category.id, category])), [categories]);

  const liveNotes = useMemo(() => notes.filter((note) => !note.deleted), [notes]);
  const trashNotes = useMemo(() => notes.filter((note) => note.deleted), [notes]);

  const selectedNote = useMemo(
    () => notes.find((note) => note.id === selectedNoteId) ?? null,
    [notes, selectedNoteId],
  );

  useEffect(() => {
    if (!selectedNoteId) return;
    const stillExists = notes.some((note) => note.id === selectedNoteId);
    if (!stillExists) {
      setSelectedNoteId(null);
      setEditorDraft(null);
    }
  }, [notes, selectedNoteId]);

  useEffect(() => {
    if (activeView === "category" && activeCategoryId && !categoryMap.has(activeCategoryId)) {
      setActiveView("all");
      setActiveCategoryId(null);
    }
  }, [activeCategoryId, activeView, categoryMap]);

  const sanitizeTags = (tags: string[]) => Array.from(new Set(tags)).filter((id) => categoryMap.has(id));

  const counts = useMemo<WorkspaceCounts>(() => {
    const now = Date.now();
    const start = new Date();
    start.setHours(0, 0, 0, 0);

    return {
      all: liveNotes.length,
      recent: liveNotes.filter((note) => now - new Date(note.updatedAt).getTime() <= recentWindowMs).length,
      trash: trashNotes.length,
      today: liveNotes.filter((note) => new Date(note.updatedAt).getTime() >= start.getTime()).length,
    };
  }, [liveNotes, trashNotes]);

  const categoryStats = useMemo<CategoryWithCount[]>(
    () =>
      categories.map((category) => ({
        ...category,
        count: liveNotes.filter((note) => note.tags.includes(category.id)).length,
      })),
    [categories, liveNotes],
  );

  const trend = useMemo<TrendSummary>(() => {
    const now = Date.now();
    const current = liveNotes.filter((note) => now - +new Date(note.updatedAt) <= recentWindowMs).length;
    const previous = liveNotes.filter((note) => {
      const age = now - +new Date(note.updatedAt);
      return age > recentWindowMs && age <= recentWindowMs * 2;
    }).length;

    const delta = current - previous;
    const percent = previous === 0 ? (current > 0 ? 100 : 0) : Math.round((delta / previous) * 100);

    return {
      delta,
      label: `${delta >= 0 ? "提升" : "下降"} ${Math.abs(percent)}%`,
    };
  }, [liveNotes]);

  const overviewMetrics = useMemo<OverviewMetrics>(() => {
    const activeCategoryCount = categoryStats.filter((category) => category.count > 0).length;
    const uncategorizedCount = liveNotes.filter((note) => note.tags.length === 0).length;
    const topCategory = [...categoryStats].sort((a, b) => b.count - a.count)[0];

    return {
      activeCategoryCount,
      uncategorizedCount,
      topCategoryName: topCategory && topCategory.count > 0 ? topCategory.name : "暂无",
    };
  }, [categoryStats, liveNotes]);

  const recentEdited = useMemo(
    () => [...liveNotes].sort((a, b) => +new Date(b.updatedAt) - +new Date(a.updatedAt)),
    [liveNotes],
  );

  const filteredNotes = useMemo(() => {
    const now = Date.now();
    const start = new Date();
    start.setHours(0, 0, 0, 0);

    let list: NoteRecord[];
    if (activeView === "all") {
      list = liveNotes;
    } else if (activeView === "recent") {
      list = liveNotes.filter((note) => now - +new Date(note.updatedAt) <= recentWindowMs);
    } else if (activeView === "trash") {
      list = trashNotes;
    } else if (activeView === "category" && activeCategoryId) {
      list = liveNotes.filter((note) => note.tags.includes(activeCategoryId));
    } else {
      list = liveNotes;
    }

    const keyword = normalizeText(searchText).toLowerCase();
    if (keyword) {
      list = list.filter((note) => `${note.title} ${note.content}`.toLowerCase().includes(keyword));
    }

    if (timeFilter === "today") {
      list = list.filter((note) => +new Date(note.updatedAt) >= start.getTime());
    }

    if (timeFilter === "sevenDays") {
      list = list.filter((note) => now - +new Date(note.updatedAt) <= recentWindowMs);
    }

    const sorted = [...list];
    sorted.sort((left, right) => {
      if (sortMode === "updatedAsc") return +new Date(left.updatedAt) - +new Date(right.updatedAt);
      if (sortMode === "createdDesc") return +new Date(right.createdAt) - +new Date(left.createdAt);
      return +new Date(right.updatedAt) - +new Date(left.updatedAt);
    });

    return sorted;
  }, [activeCategoryId, activeView, liveNotes, searchText, sortMode, timeFilter, trashNotes]);

  const viewTitle =
    activeView === "all"
      ? "全部笔记"
      : activeView === "recent"
        ? "最近编辑"
        : activeView === "trash"
          ? "回收站"
          : activeView === "category"
            ? categoryMap.get(activeCategoryId ?? "")?.name ?? "分类笔记"
            : "全部笔记";

  const viewDescription =
    activeView === "all"
      ? "按搜索、排序与筛选快速定位你的笔记。"
      : activeView === "recent"
        ? "聚焦最近 7 天更新内容。"
        : activeView === "trash"
          ? "查看已删除笔记，可恢复或永久删除。"
          : activeView === "category"
            ? `当前分类：${categoryMap.get(activeCategoryId ?? "")?.name ?? "未命名分类"}`
            : "";

  const selectNote = (note: NoteRecord) => {
    setSelectedNoteId(note.id);
    setEditorDraft({
      title: note.title,
      content: note.content,
      tags: sanitizeTags(note.tags),
    });
  };

  const navigate = (view: PrimaryView) => {
    setActiveView(view);
    if (view !== "overview") {
      setSearchText((prev) => prev);
    }
    setActiveCategoryId(null);
  };

  const selectCategory = (id: string) => {
    setActiveView("category");
    setActiveCategoryId(id);
  };

  const addCategory = (name: string) => {
    const normalized = normalizeText(name);
    if (!normalized) return false;

    const duplicated = categories.find(
      (category) => category.name.toLowerCase() === normalized.toLowerCase(),
    );
    if (duplicated) {
      setActiveView("category");
      setActiveCategoryId(duplicated.id);
      return true;
    }

    const newCategory: CategoryRecord = {
      id: createUid("cat"),
      name: normalized,
      color: CATEGORY_COLOR_TOKENS[categories.length % CATEGORY_COLOR_TOKENS.length],
    };

    setCategories((prev) => [...prev, newCategory]);
    setActiveView("category");
    setActiveCategoryId(newCategory.id);
    return true;
  };

  const renameCategory = (id: string, name: string) => {
    const normalized = normalizeText(name);
    if (!normalized) return false;

    const duplicated = categories.find(
      (category) => category.id !== id && category.name.toLowerCase() === normalized.toLowerCase(),
    );

    if (duplicated) {
      setActiveView("category");
      setActiveCategoryId(duplicated.id);
      return true;
    }

    setCategories((prev) =>
      prev.map((category) => (category.id === id ? { ...category, name: normalized } : category)),
    );
    return true;
  };

  const deleteCategory = (id: string) => {
    setCategories((prev) => prev.filter((category) => category.id !== id));

    setNotes((prev) =>
      prev.map((note) => {
        const tags = note.tags.filter((tagId) => tagId !== id);
        if (tags.length === note.tags.length) return note;
        return {
          ...note,
          tags,
          updatedAt: new Date().toISOString(),
        };
      }),
    );

    setCreateDraft((prev) => ({
      ...prev,
      tags: prev.tags.filter((tagId) => tagId !== id),
    }));

    setEditorDraft((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        tags: prev.tags.filter((tagId) => tagId !== id),
      };
    });

    if (activeView === "category" && activeCategoryId === id) {
      setActiveView("all");
      setActiveCategoryId(null);
    }
  };

  const openCreateModal = () => {
    const presetTags = activeView === "category" && activeCategoryId ? [activeCategoryId] : [];
    setCreateDraft({
      title: "",
      content: "",
      tags: presetTags,
    });
    setIsCreateModalOpen(true);
  };

  const toggleCreateTag = (id: string) => {
    setCreateDraft((prev) => ({
      ...prev,
      tags: prev.tags.includes(id)
        ? prev.tags.filter((tagId) => tagId !== id)
        : [...prev.tags, id],
    }));
  };

  const createNote = () => {
    const now = new Date().toISOString();
    const tags = sanitizeTags(createDraft.tags);

    const note: NoteRecord = {
      id: createUid("note"),
      title: normalizeText(createDraft.title) || "未命名笔记",
      content: createDraft.content.trim() || "（暂无内容）",
      tags,
      createdAt: now,
      updatedAt: now,
    };

    setNotes((prev) => [note, ...prev]);
    setActiveView("all");
    setActiveCategoryId(null);
    setIsCreateModalOpen(false);
    setCreateDraft(EMPTY_DRAFT);
    selectNote(note);
  };

  const onDraftPatch = (patch: Partial<DraftState>) => {
    setEditorDraft((prev) => (prev ? { ...prev, ...patch } : prev));
  };

  const toggleDraftTag = (id: string) => {
    setEditorDraft((prev) => {
      if (!prev) return prev;

      return {
        ...prev,
        tags: prev.tags.includes(id)
          ? prev.tags.filter((tagId) => tagId !== id)
          : [...prev.tags, id],
      };
    });
  };

  const saveDraft = () => {
    if (!selectedNote || !editorDraft || selectedNote.deleted) return;

    const now = new Date().toISOString();
    const title = normalizeText(editorDraft.title) || "未命名笔记";
    const content = editorDraft.content.trim() || "（暂无内容）";
    const tags = sanitizeTags(editorDraft.tags);

    setNotes((prev) =>
      prev.map((note) =>
        note.id === selectedNote.id
          ? {
              ...note,
              title,
              content,
              tags,
              updatedAt: now,
            }
          : note,
      ),
    );

    setEditorDraft({
      title,
      content,
      tags,
    });
  };

  const moveToTrash = (id: string) => {
    setNotes((prev) =>
      prev.map((note) =>
        note.id === id
          ? {
              ...note,
              deleted: true,
              updatedAt: new Date().toISOString(),
            }
          : note,
      ),
    );
  };

  const restore = (id: string) => {
    setNotes((prev) =>
      prev.map((note) =>
        note.id === id
          ? {
              ...note,
              deleted: false,
              updatedAt: new Date().toISOString(),
            }
          : note,
      ),
    );
  };

  const deleteForever = (id: string) => {
    setNotes((prev) => prev.filter((note) => note.id !== id));

    if (selectedNoteId === id) {
      setSelectedNoteId(null);
      setEditorDraft(null);
    }
  };

  return (
    <section className="notes-workspace">
      <header className="notes-workspace-header">
        <div className="notes-workspace-header__title">
          <p>MyNote Workspace</p>
          <h1>三栏笔记工作台</h1>
        </div>

        <div className="notes-workspace-header__actions">
          <button type="button" className="notes-icon-btn" aria-label="搜索入口">
            <Search className="h-4 w-4" />
          </button>
          <button type="button" className="notes-icon-btn" aria-label="设置">
            <Settings2 className="h-4 w-4" />
          </button>

          <span className="notes-user-chip">
            <UserCircle2 className="h-4 w-4" />
            <span>{userName}</span>
          </span>

          {onSignOut ? (
            <button type="button" className="notes-btn notes-btn-secondary" onClick={onSignOut}>
              退出登录
            </button>
          ) : null}
        </div>
      </header>

      <div className="notes-workspace-main">
        <Sidebar
          userName={userName}
          activeView={activeView}
          activeCategoryId={activeCategoryId}
          counts={counts}
          categories={categoryStats}
          onNavigate={navigate}
          onSelectCategory={selectCategory}
          onAddCategory={addCategory}
          onRenameCategory={renameCategory}
          onDeleteCategory={deleteCategory}
        />

        {activeView === "overview" ? (
          <OverviewPanel
            counts={counts}
            metrics={overviewMetrics}
            trend={trend}
            categoryStats={categoryStats}
          />
        ) : (
          <NotesListPanel
            title={viewTitle}
            description={viewDescription}
            notes={filteredNotes}
            selectedNoteId={selectedNoteId}
            categoryMap={categoryMap}
            searchText={searchText}
            sortMode={sortMode}
            timeFilter={timeFilter}
            onSearchTextChange={setSearchText}
            onSortModeChange={setSortMode}
            onTimeFilterChange={setTimeFilter}
            onCreateNote={openCreateModal}
            onSelectNote={selectNote}
            onMoveToTrash={moveToTrash}
            onRestore={restore}
            onDeleteForever={deleteForever}
          />
        )}

        <EditorPanel
          activeView={activeView}
          selectedNote={selectedNote}
          draft={editorDraft}
          categories={categories}
          recentEdited={recentEdited}
          counts={counts}
          trend={trend}
          metrics={overviewMetrics}
          onSelectRecent={(note) => {
            setActiveView("recent");
            selectNote(note);
          }}
          onDraftPatch={onDraftPatch}
          onToggleDraftTag={toggleDraftTag}
          onSave={saveDraft}
          onMoveToTrash={moveToTrash}
          onRestore={restore}
          onDeleteForever={deleteForever}
        />
      </div>

      {isCreateModalOpen ? (
        <div className="notes-modal-backdrop" onClick={() => setIsCreateModalOpen(false)}>
          <div className="notes-modal" onClick={(event) => event.stopPropagation()}>
            <div className="notes-modal__head">
              <h2>新建笔记</h2>
              <button type="button" className="notes-icon-btn" onClick={() => setIsCreateModalOpen(false)}>
                <X className="h-4 w-4" />
              </button>
            </div>

            <label className="notes-field-block">
              <span>标题</span>
              <input
                type="text"
                className="notes-field"
                value={createDraft.title}
                onChange={(event) =>
                  setCreateDraft((prev) => ({
                    ...prev,
                    title: event.target.value,
                  }))
                }
                placeholder="输入笔记标题"
              />
            </label>

            <div className="notes-field-block">
              <span>分类标签（多选）</span>
              <TagSelector categories={categories} tags={createDraft.tags} onToggle={toggleCreateTag} />
            </div>

            <label className="notes-field-block">
              <span>内容</span>
              <textarea
                className="notes-field notes-field--textarea create"
                value={createDraft.content}
                onChange={(event) =>
                  setCreateDraft((prev) => ({
                    ...prev,
                    content: event.target.value,
                  }))
                }
                placeholder="写下这条笔记的内容..."
              />
            </label>

            <div className="notes-modal__actions">
              <button
                type="button"
                className="notes-btn notes-btn-secondary"
                onClick={() => setIsCreateModalOpen(false)}
              >
                取消
              </button>
              <button type="button" className="notes-btn notes-btn-primary" onClick={createNote}>
                <NotebookPen className="h-4 w-4" />
                创建笔记
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </section>
  );
}
