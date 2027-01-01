import React, { FC, useCallback, useEffect, useMemo, useRef, useState } from "react";
import toast from "react-hot-toast";
import { shallowEqual } from "react-redux";
import { useAppSelector } from "@/app/store";
import { ChatContext } from "@/types/common";

export interface StickerItem {
  id: string;
  name: string;
  category: string;
  owner: string;
  tags: string;
  filename: string;
  mime_type: string;
  width: number;
  height: number;
  url: string;
  created_at: number;
}

interface Props {
  open: boolean;
  onClose: () => void;
  context: ChatContext;
  targetId: number;
  onSent?: () => void;
}

const SCOPE_KEY = "VC_SP_SCOPE";
const RECENT_KEY = "VC_SP_RECENT_IDS";

function getRecentIds(): string[] {
  try {
    const arr = JSON.parse(localStorage.getItem(RECENT_KEY) || "[]");
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

function recordRecent(id: string) {
  const next = [id, ...getRecentIds().filter((x) => x !== id)].slice(0, 24);
  localStorage.setItem(RECENT_KEY, JSON.stringify(next));
}

const StickerPicker: FC<Props> = ({ open, onClose, context, targetId, onSent }) => {
  const uid = useAppSelector((store) => store.authData.user?.uid, shallowEqual);
  const token = useAppSelector((store) => store.authData.token, shallowEqual);

  const [scope, setScope] = useState<"shared" | "mine">(() =>
    localStorage.getItem(SCOPE_KEY) === "mine" ? "mine" : "shared"
  );
  const [stickers, setStickers] = useState<StickerItem[]>([]);
  const [categories, setCategories] = useState<string[]>(["默认"]);
  const [activeTab, setActiveTab] = useState<string>("__all__");
  const [catMenuOpen, setCatMenuOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [sortMode, setSortMode] = useState(false);
  const [batchMode, setBatchMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [sending, setSending] = useState(false);
  const [dragOverPanel, setDragOverPanel] = useState(false);

  const [editing, setEditing] = useState<StickerItem | null>(null);
  const [editName, setEditName] = useState("");
  const [editCat, setEditCat] = useState("默认");

  const dragRef = useRef<{
    sticker: StickerItem;
    startX: number;
    startY: number;
    active: boolean;
    hoverType: "item" | "category" | null;
    hoverValue: string | null;
  } | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [ghostPos, setGhostPos] = useState<{ x: number; y: number; url: string } | null>(null);
  const [dropTargetId, setDropTargetId] = useState<string | null>(null);
  const [dropTargetCat, setDropTargetCat] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const catTriggerRef = useRef<HTMLButtonElement>(null);
  const catMenuRef = useRef<HTMLDivElement>(null);

  const apiHeaders = useCallback(
    (extra: Record<string, string> = {}) => {
      const h: Record<string, string> = { ...extra };
      if (uid) h["X-VC-UID"] = String(uid);
      return h;
    },
    [uid]
  );

  const loadStickers = useCallback(
    async (targetScope: "shared" | "mine" = scope) => {
      try {
        const resp = await fetch(`/_stickers/list?scope=${encodeURIComponent(targetScope)}`, {
          headers: apiHeaders(),
        });
        if (!resp.ok) return;
        const data = await resp.json();
        const nextStickers: StickerItem[] = data.stickers || [];
        const nextCats: string[] =
          data.categories && data.categories.length ? data.categories : ["默认"];
        setStickers(nextStickers);
        setCategories(nextCats);
        setActiveTab((prev) =>
          prev !== "__all__" && prev !== "__recent__" && !nextCats.includes(prev) ? "__all__" : prev
        );
      } catch (e) {
        console.error("[StickerPicker] load failed:", e);
      }
    },
    [scope, apiHeaders]
  );

  useEffect(() => {
    if (open) {
      loadStickers(scope);
    } else {
      setCatMenuOpen(false);
      setEditing(null);
      setSortMode(false);
      setBatchMode(false);
      setSelectedIds(new Set());
    }
  }, [open, scope, loadStickers]);

  const currentUploadCat = useCallback(() => {
    if (activeTab === "__all__" || activeTab === "__recent__") return "默认";
    return activeTab;
  }, [activeTab]);

  const visibleStickers = useMemo(() => {
    let list = stickers;
    if (activeTab === "__recent__") {
      const recentIds = getRecentIds();
      const byId = new Map(stickers.map((s) => [s.id, s]));
      list = recentIds.map((id) => byId.get(id)).filter(Boolean) as StickerItem[];
    } else if (activeTab !== "__all__") {
      list = stickers.filter((s) => (s.category || "默认") === activeTab);
    }
    const q = search.trim().toLowerCase();
    if (q) {
      list = list.filter((s) =>
        `${s.name || ""} ${s.tags || ""} ${s.category || ""}`.toLowerCase().includes(q)
      );
    }
    return list;
  }, [stickers, activeTab, search]);

  const catCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const s of stickers) {
      const c = s.category || "默认";
      map.set(c, (map.get(c) || 0) + 1);
    }
    return map;
  }, [stickers]);

  const recentCount = useMemo(() => {
    const set = new Set(getRecentIds());
    return stickers.filter((s) => set.has(s.id)).length;
  }, [stickers]);

  const sendSticker = useCallback(
    async (sticker: StickerItem) => {
      if (sending || !targetId) return;
      const authToken =
        token || (localStorage.getItem("VOCECHAT_TOKEN") || "").replace(/^"|"$/g, "");
      if (!authToken) {
        toast.error("未检测到登录状态，请刷新重试");
        return;
      }
      setSending(true);
      try {
        const imgResp = await fetch(sticker.url);
        const blob = await imgResp.blob();
        const contentType = sticker.mime_type || blob.type || "image/png";
        const filename = sticker.filename || `sticker_${sticker.id}.png`;

        const prepResp = await fetch("/api/resource/file/prepare", {
          method: "POST",
          headers: { "x-api-key": authToken, "content-type": "application/json" },
          body: JSON.stringify({ content_type: contentType, filename }),
        });
        if (!prepResp.ok) throw new Error(`prepare HTTP ${prepResp.status}`);
        const prepData = await prepResp.json();
        const fileId = typeof prepData === "string" ? prepData : prepData.file_id;

        const fd = new FormData();
        fd.append("file_id", fileId);
        fd.append("chunk_data", blob, filename);
        fd.append("chunk_is_last", "true");
        const upResp = await fetch("/api/resource/file/upload", {
          method: "POST",
          headers: { "x-api-key": authToken },
          body: fd,
        });
        if (!upResp.ok) throw new Error(`upload HTTP ${upResp.status}`);
        const upData = await upResp.json();

        const sendUrl =
          context === "channel" ? `/api/group/${targetId}/send` : `/api/user/${targetId}/send`;
        const sendResp = await fetch(sendUrl, {
          method: "POST",
          headers: { "x-api-key": authToken, "content-type": "vocechat/file" },
          body: JSON.stringify({ path: upData.path }),
        });
        if (!sendResp.ok) throw new Error(`send HTTP ${sendResp.status}`);

        recordRecent(sticker.id);
        onSent?.();
        onClose();
      } catch (err) {
        console.error("[StickerPicker] send failed:", err);
        toast.error("发送表情失败");
      } finally {
        setSending(false);
      }
    },
    [sending, targetId, token, context, onSent, onClose]
  );

  const uploadFiles = useCallback(
    async (fileList: FileList | File[]) => {
      const files = Array.from(fileList || []).filter((f) => f.type.startsWith("image/"));
      if (!files.length) return;
      const targetCat = scope === "mine" ? currentUploadCat() : "默认";
      let added = 0;
      let dupShared = 0;
      let dupMine = 0;
      for (const f of files) {
        const fd = new FormData();
        fd.append("file", f);
        const baseName = (f.name || "").replace(/\.[^.]+$/, "");
        fd.append("name", baseName && baseName !== "image" ? baseName : "");
        fd.append("category", targetCat);
        fd.append("scope", "mine");
        const r = await fetch("/_stickers/upload", {
          method: "POST",
          headers: apiHeaders(),
          body: fd,
        });
        if (r.ok) {
          const data = await r.json();
          if (data.duplicate_in === "shared") dupShared++;
          else if (data.duplicate_in === "mine") dupMine++;
          else added++;
        }
      }
      if (added > 0) {
        const extra = dupShared + dupMine > 0 ? `（跳过重复 ${dupShared + dupMine} 个）` : "";
        toast.success(`已收录 ${added} 个表情到「我的/${targetCat}」${extra}`);
        if (scope === "mine") await loadStickers("mine");
      } else if (dupShared > 0) {
        toast("公共表情库里已经存在这张表情了");
      } else if (dupMine > 0) {
        toast("「我的」表情库里已经存在这张表情了");
      } else {
        toast.error("上传失败，请检查图片格式");
      }
    },
    [scope, currentUploadCat, apiHeaders, loadStickers]
  );

  useEffect(() => {
    if (!open) return;
    const onPaste = (ev: ClipboardEvent) => {
      if (editing) return;
      const tag = document.activeElement?.tagName;
      if (tag === "TEXTAREA" || (document.activeElement as HTMLElement)?.isContentEditable) return;
      const items = ev.clipboardData?.items;
      if (!items) return;
      const imgs: File[] = [];
      for (const item of Array.from(items)) {
        if (item.type.startsWith("image/")) {
          const f = item.getAsFile();
          if (f) imgs.push(f);
        }
      }
      if (imgs.length) {
        ev.preventDefault();
        uploadFiles(imgs);
      }
    };
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") {
        if (editing) setEditing(null);
        else if (catMenuOpen) setCatMenuOpen(false);
        else onClose();
      }
    };
    document.addEventListener("paste", onPaste);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("paste", onPaste);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open, editing, catMenuOpen, uploadFiles, onClose]);

  useEffect(() => {
    if (!open) return;
    const onMove = (ev: PointerEvent) => {
      const st = dragRef.current;
      if (!st) return;
      const dx = ev.clientX - st.startX;
      const dy = ev.clientY - st.startY;
      if (!st.active && Math.hypot(dx, dy) > 6) {
        st.active = true;
        setDraggingId(st.sticker.id);
      }
      if (!st.active) return;

      setGhostPos({ x: ev.clientX, y: ev.clientY, url: st.sticker.url });
      st.hoverType = null;
      st.hoverValue = null;
      setDropTargetId(null);
      setDropTargetCat(null);

      const els = document.elementsFromPoint(ev.clientX, ev.clientY);
      for (const el of els) {
        if (catTriggerRef.current && (el === catTriggerRef.current || catTriggerRef.current.contains(el))) {
          setCatMenuOpen(true);
          return;
        }
        const catRow = (el as HTMLElement).closest?.("[data-sp-cat]") as HTMLElement | null;
        if (catRow) {
          const catName = catRow.dataset.spCat || "";
          if (catName && catName !== "__all__" && catName !== "__recent__") {
            st.hoverType = "category";
            st.hoverValue = catName;
            setDropTargetCat(catName);
            return;
          }
        }
        const itemEl = (el as HTMLElement).closest?.("[data-sp-sid]") as HTMLElement | null;
        if (itemEl && activeTab !== "__recent__") {
          const tgtId = itemEl.dataset.spSid || "";
          if (tgtId && tgtId !== st.sticker.id) {
            st.hoverType = "item";
            st.hoverValue = tgtId;
            setDropTargetId(tgtId);
            return;
          }
        }
      }
    };

    const onUp = async () => {
      const st = dragRef.current;
      if (!st) return;
      dragRef.current = null;
      setDraggingId(null);
      setGhostPos(null);
      setDropTargetId(null);
      setDropTargetCat(null);

      if (!st.active) {
        sendSticker(st.sticker);
        return;
      }

      setCatMenuOpen(false);
      if (st.hoverType === "category" && st.hoverValue) {
        const r = await fetch(`/_stickers/${st.sticker.id}`, {
          method: "PATCH",
          headers: apiHeaders({ "content-type": "application/json" }),
          body: JSON.stringify({ category: st.hoverValue }),
        });
        if (r.ok) {
          toast.success(`已移入分类「${st.hoverValue}」`);
          await loadStickers();
        }
      } else if (st.hoverType === "item" && st.hoverValue) {
        const r = await fetch("/_stickers/reorder", {
          method: "POST",
          headers: apiHeaders({ "content-type": "application/json" }),
          body: JSON.stringify({ source_id: st.sticker.id, target_id: st.hoverValue }),
        });
        if (r.ok) await loadStickers();
      }
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
  }, [open, activeTab, sendSticker, apiHeaders, loadStickers]);

  if (!open) return null;

  const activeTabLabel =
    activeTab === "__all__" ? "全部" : activeTab === "__recent__" ? "最近" : activeTab;

  const allVisibleSelected =
    visibleStickers.length > 0 && visibleStickers.every((s) => selectedIds.has(s.id));

  return (
    <>
      <div
        ref={panelRef}
        onClick={(ev) => {
          if (
            catMenuOpen &&
            catMenuRef.current &&
            !catMenuRef.current.contains(ev.target as Node) &&
            catTriggerRef.current &&
            !catTriggerRef.current.contains(ev.target as Node)
          ) {
            setCatMenuOpen(false);
          }
        }}
        onDragOver={(ev) => {
          if (Array.from(ev.dataTransfer.types || []).includes("Files")) {
            ev.preventDefault();
            setDragOverPanel(true);
          }
        }}
        onDragLeave={(ev) => {
          if (!panelRef.current?.contains(ev.relatedTarget as Node)) {
            setDragOverPanel(false);
          }
        }}
        onDrop={(ev) => {
          setDragOverPanel(false);
          if (ev.dataTransfer.files?.length) {
            ev.preventDefault();
            uploadFiles(ev.dataTransfer.files);
          }
        }}
        className={`relative mt-1 w-full md:mt-0 md:absolute md:right-0 md:bottom-full md:mb-2 md:z-50 md:w-[376px] rounded-xl border bg-white dark:bg-gray-800 text-gray-800 dark:text-gray-100 shadow-lg md:shadow-2xl overflow-hidden select-none ${
          dragOverPanel
            ? "border-primary-400 ring-2 ring-primary-400/40"
            : "border-gray-200 dark:border-gray-700"
        }`}
      >
        {/* Header: VoceChat native light/dark style */}
        <div className="flex items-center justify-between gap-2 px-3 py-2 border-b border-gray-200/80 dark:border-gray-700 bg-gray-50/90 dark:bg-gray-800">
          <div className="inline-flex rounded-lg bg-gray-200/80 dark:bg-gray-700 p-0.5 text-xs">
            <button
              type="button"
              onClick={() => {
                setScope("shared");
                setActiveTab("__all__");
                setBatchMode(false);
                setSelectedIds(new Set());
                localStorage.setItem(SCOPE_KEY, "shared");
              }}
              className={`px-2.5 py-1 rounded-md transition ${
                scope === "shared"
                  ? "bg-white dark:bg-gray-600 text-primary-500 dark:text-white font-medium shadow-xs"
                  : "text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200"
              }`}
            >
              公共
            </button>
            <button
              type="button"
              onClick={() => {
                setScope("mine");
                setActiveTab("__all__");
                setBatchMode(false);
                setSelectedIds(new Set());
                localStorage.setItem(SCOPE_KEY, "mine");
              }}
              className={`px-2.5 py-1 rounded-md transition ${
                scope === "mine"
                  ? "bg-white dark:bg-gray-600 text-primary-500 dark:text-white font-medium shadow-xs"
                  : "text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200"
              }`}
            >
              我的
            </button>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="px-2.5 h-7 rounded-lg bg-primary-400 hover:bg-primary-500 text-white text-xs font-medium whitespace-nowrap transition"
            >
              + 上传
            </button>
            <button
              type="button"
              title="关闭"
              onClick={onClose}
              className="w-7 h-7 rounded-lg flex items-center justify-center border border-gray-200 dark:border-gray-600 text-gray-500 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-700 transition"
            >
              <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M18 6 6 18" />
                <path d="m6 6 12 12" />
              </svg>
            </button>
          </div>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            multiple
            className="hidden"
            onChange={async (ev) => {
              if (ev.target.files?.length) {
                await uploadFiles(ev.target.files);
                ev.target.value = "";
              }
            }}
          />
        </div>

        {/* Compact Toolbar: Category dropdown + Search + Batch */}
        <div className="relative flex items-center gap-1.5 px-2.5 py-1.5 border-b border-gray-200/80 dark:border-gray-700 bg-white dark:bg-gray-800">
          <button
            ref={catTriggerRef}
            type="button"
            onClick={(ev) => {
              ev.stopPropagation();
              setCatMenuOpen((v) => !v);
            }}
            className={`inline-flex items-center gap-1 h-7 max-w-[116px] px-2 rounded-lg border text-xs shrink-0 transition ${
              catMenuOpen
                ? "border-primary-400 bg-primary-400/10 text-primary-500 dark:text-primary-300"
                : "border-gray-200 dark:border-gray-600 bg-gray-100 dark:bg-gray-700/70 text-gray-700 dark:text-gray-200"
            }`}
          >
            <span className="truncate">{activeTabLabel}</span>
            <svg className="w-3 h-3 shrink-0 opacity-70" viewBox="0 0 20 20" fill="currentColor">
              <path fillRule="evenodd" d="M5.23 7.21a.75.75 0 011.06.02L10 11.168l3.71-3.938a.75.75 0 111.08 1.04l-4.25 4.5a.75.75 0 01-1.08 0l-4.25-4.5a.75.75 0 01.02-1.06z" clipRule="evenodd" />
            </svg>
          </button>

          {catMenuOpen && (
            <div
              ref={catMenuRef}
              className="absolute left-2.5 top-9 z-30 w-48 max-h-56 overflow-y-auto rounded-xl border border-gray-200 dark:border-gray-600 bg-white dark:bg-gray-800 shadow-xl p-1 flex flex-col gap-0.5"
            >
              {[
                { key: "__all__", label: "全部", count: stickers.length },
                { key: "__recent__", label: "最近使用", count: recentCount },
              ].map((item) => (
                <button
                  key={item.key}
                  type="button"
                  data-sp-cat={item.key}
                  onClick={() => {
                    setActiveTab(item.key);
                    setCatMenuOpen(false);
                  }}
                  className={`flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs ${
                    activeTab === item.key
                      ? "bg-primary-400/15 text-primary-500 dark:text-primary-300 font-medium"
                      : "text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-700"
                  }`}
                >
                  <span>{item.label}</span>
                  <span className="text-gray-400">{item.count}</span>
                </button>
              ))}
              <div className="h-px bg-gray-200 dark:bg-gray-700 my-1" />
              {categories.map((cat) => (
                <div
                  key={cat}
                  data-sp-cat={cat}
                  onClick={() => {
                    setActiveTab(cat);
                    setCatMenuOpen(false);
                  }}
                  className={`flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs cursor-pointer ${
                    dropTargetCat === cat
                      ? "bg-primary-400 text-white"
                      : activeTab === cat
                      ? "bg-primary-400/15 text-primary-500 dark:text-primary-300 font-medium"
                      : "text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-700"
                  }`}
                >
                  <span className="truncate">{cat}</span>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="text-gray-400">{catCounts.get(cat) || 0}</span>
                    {cat !== "默认" && (
                      <button
                        type="button"
                        onClick={async (ev) => {
                          ev.stopPropagation();
                          if (!confirm(`删除分类「${cat}」？（表情包会移回「默认」）`)) return;
                          const r = await fetch(
                            `/_stickers/categories/${encodeURIComponent(cat)}?scope=${encodeURIComponent(scope)}`,
                            { method: "DELETE", headers: apiHeaders() }
                          );
                          if (r.ok) {
                            if (activeTab === cat) setActiveTab("__all__");
                            toast.success(`已删除分类「${cat}」`);
                            await loadStickers();
                          }
                        }}
                        className="px-1 rounded hover:bg-red-500 hover:text-white text-gray-400"
                      >
                        ×
                      </button>
                    )}
                  </div>
                </div>
              ))}
              <div className="h-px bg-gray-200 dark:bg-gray-700 my-1" />
              <button
                type="button"
                onClick={async () => {
                  const name = prompt("新建分类名称（如：日常、沙雕、动漫）：");
                  if (!name || !name.trim()) return;
                  const r = await fetch("/_stickers/categories", {
                    method: "POST",
                    headers: apiHeaders({ "content-type": "application/json" }),
                    body: JSON.stringify({ name: name.trim(), scope }),
                  });
                  if (r.ok) {
                    setActiveTab(name.trim());
                    setCatMenuOpen(false);
                    toast.success(`已创建分类「${name.trim()}」`);
                    await loadStickers();
                  }
                }}
                className="px-2.5 py-1.5 rounded-lg text-xs text-primary-500 hover:bg-primary-400/10 font-medium text-center"
              >
                + 新建分类
              </button>
            </div>
          )}

          <div className="relative flex-1 min-w-0">
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="搜索..."
              className="w-full h-7 px-2.5 pr-6 rounded-lg border border-gray-200 dark:border-gray-600 bg-gray-100 dark:bg-gray-700/70 text-xs text-gray-800 dark:text-gray-100 placeholder-gray-400 outline-none focus:border-primary-400"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch("")}
                className="absolute right-1.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 text-xs"
              >
                ×
              </button>
            )}
          </div>

          <button
            type="button"
            title={sortMode ? "退出拖动排序" : "开启拖动排序/归类"}
            onClick={() => {
              setSortMode((v) => !v);
              setBatchMode(false);
              setSelectedIds(new Set());
            }}
            className={`px-2 h-7 rounded-lg text-xs whitespace-nowrap shrink-0 transition ${
              sortMode
                ? "bg-primary-400 text-white"
                : "bg-gray-100 dark:bg-gray-700/70 border border-gray-200 dark:border-gray-600 text-gray-600 dark:text-gray-300"
            }`}
          >
            排序
          </button>

          <button
            type="button"
            onClick={() => {
              setBatchMode((v) => !v);
              setSortMode(false);
              setSelectedIds(new Set());
            }}
            className={`px-2 h-7 rounded-lg text-xs whitespace-nowrap shrink-0 transition ${
              batchMode
                ? "bg-primary-400 text-white"
                : "bg-gray-100 dark:bg-gray-700/70 border border-gray-200 dark:border-gray-600 text-gray-600 dark:text-gray-300"
            }`}
          >
            管理
          </button>
        </div>

        {/* Batch action bar */}
        {batchMode && (
          <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 bg-primary-400/10 border-b border-primary-400/20 text-xs">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  const next = new Set(selectedIds);
                  if (allVisibleSelected) {
                    visibleStickers.forEach((s) => next.delete(s.id));
                  } else {
                    visibleStickers.forEach((s) => next.add(s.id));
                  }
                  setSelectedIds(next);
                }}
                className="px-2 h-6 rounded-md bg-white dark:bg-gray-700 border border-gray-200 dark:border-gray-600"
              >
                {allVisibleSelected ? "取消全选" : "全选"}
              </button>
              <select
                value=""
                onChange={async (e) => {
                  const targetCat = e.target.value;
                  if (!targetCat || selectedIds.size === 0) return;
                  const ids = Array.from(selectedIds);
                  const r = await fetch("/_stickers/batch-move", {
                    method: "POST",
                    headers: apiHeaders({ "content-type": "application/json" }),
                    body: JSON.stringify({ ids, category: targetCat }),
                  });
                  if (r.ok) {
                    toast.success(`已将 ${ids.length} 个表情移入「${targetCat}」`);
                    setBatchMode(false);
                    setSelectedIds(new Set());
                    await loadStickers();
                  }
                }}
                className="h-6 px-1.5 rounded-md bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-600 text-xs max-w-[96px]"
              >
                <option value="">移至分类...</option>
                {categories.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={selectedIds.size === 0}
                onClick={async () => {
                  const ids = Array.from(selectedIds);
                  if (!ids.length) return;
                  if (!confirm(`确定永久删除选中的 ${ids.length} 个表情包吗？`)) return;
                  const r = await fetch("/_stickers/batch-delete", {
                    method: "POST",
                    headers: apiHeaders({ "content-type": "application/json" }),
                    body: JSON.stringify({ ids }),
                  });
                  if (r.ok) {
                    const data = await r.json();
                    toast.success(`已批量删除 ${data.deleted} 个表情包`);
                    setBatchMode(false);
                    setSelectedIds(new Set());
                    await loadStickers();
                  }
                }}
                className="px-2 h-6 rounded-md bg-red-500 text-white disabled:opacity-40"
              >
                删除 ({selectedIds.size})
              </button>
              <button
                type="button"
                onClick={() => {
                  setBatchMode(false);
                  setSelectedIds(new Set());
                }}
                className="px-2 h-6 rounded-md bg-white dark:bg-gray-700 border border-gray-200 dark:border-gray-600"
              >
                完成
              </button>
            </div>
          </div>
        )}

        {/* Compact responsive scrollable grid: mobile 5 cols / 184px tall, desktop 4 cols / 244px tall */}
        <div
          className="grid grid-cols-5 md:grid-cols-4 gap-1.5 md:gap-2 p-2 overflow-y-auto overflow-x-hidden h-[184px] md:h-[244px]"
          style={{ gridAutoRows: "72px" }}
        >
          {visibleStickers.length === 0 ? (
            <div className="col-span-full flex flex-col items-center justify-center text-xs text-gray-400 text-center py-6 leading-relaxed">
              <span>当前分类暂无表情包</span>
              <span>点「+ 上传」、拖入图片、Ctrl+V 粘贴，或点击聊天图片 ★ 收藏</span>
            </div>
          ) : (
            visibleStickers.map((s) => {
              const isSelected = selectedIds.has(s.id);
              const isDragging = draggingId === s.id;
              const isDropTarget = dropTargetId === s.id;
              return (
                <div
                  key={s.id}
                  data-sp-sid={s.id}
                  title={s.name}
                  onClick={(ev) => {
                    if (sortMode || (ev.target as HTMLElement).closest("[data-sp-act]")) return;
                    if (batchMode) {
                      setSelectedIds((prev) => {
                        const next = new Set(prev);
                        if (next.has(s.id)) next.delete(s.id);
                        else next.add(s.id);
                        return next;
                      });
                      return;
                    }
                    sendSticker(s);
                  }}
                  onPointerDown={(ev) => {
                    if (!sortMode || ev.button !== 0 || (ev.target as HTMLElement).closest("[data-sp-act]")) return;
                    dragRef.current = {
                      sticker: s,
                      startX: ev.clientX,
                      startY: ev.clientY,
                      active: false,
                      hoverType: null,
                      hoverValue: null,
                    };
                  }}
                  className={`group relative h-[72px] rounded-lg p-1 flex flex-col items-center justify-between cursor-pointer transition ${
                    sortMode ? "touch-none cursor-grab" : ""
                  } ${
                    isDragging ? "opacity-35" : ""
                  } ${
                    isDropTarget || isSelected
                      ? "ring-2 ring-primary-400 bg-primary-400/15"
                      : "bg-gray-100/80 dark:bg-gray-700/50 hover:bg-primary-400/15"
                  }`}
                >
                  {batchMode && (
                    <span
                      className={`absolute top-1 left-1 w-4 h-4 rounded-full text-[10px] flex items-center justify-center border ${
                        isSelected
                          ? "bg-primary-400 border-primary-400 text-white"
                          : "border-gray-400 bg-black/30 text-transparent"
                      }`}
                    >
                      ✓
                    </span>
                  )}
                  <div className="w-full h-[48px] flex items-center justify-center overflow-hidden">
                    <img
                      src={s.url}
                      alt={s.name}
                      loading="lazy"
                      draggable={false}
                      className="max-w-full max-h-full object-contain pointer-events-none"
                    />
                  </div>
                  <div className="w-full text-[10px] leading-tight text-center truncate text-gray-500 dark:text-gray-300">
                    {s.name}
                  </div>
                  {!batchMode && (
                    <div
                      data-sp-act="1"
                      className="absolute top-0.5 right-0.5 hidden group-hover:flex gap-0.5"
                    >
                      <button
                        type="button"
                        title="改名 / 换分类"
                        onClick={(ev) => {
                          ev.stopPropagation();
                          setEditing(s);
                          setEditName(s.name || "");
                          setEditCat(s.category || "默认");
                        }}
                        className="w-4 h-4 rounded-full bg-black/65 hover:bg-primary-400 text-white text-[10px] flex items-center justify-center"
                      >
                        ✎
                      </button>
                      <button
                        type="button"
                        title="删除"
                        onClick={async (ev) => {
                          ev.stopPropagation();
                          if (!confirm(`确定删除表情包「${s.name}」吗？`)) return;
                          await fetch(`/_stickers/${s.id}`, {
                            method: "DELETE",
                            headers: apiHeaders(),
                          });
                          toast.success("已删除表情包");
                          await loadStickers();
                        }}
                        className="w-4 h-4 rounded-full bg-black/65 hover:bg-red-500 text-white text-[10px] flex items-center justify-center"
                      >
                        ×
                      </button>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* Inline Edit Modal */}
        {editing && (
          <div className="absolute inset-0 z-40 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
            <div className="w-full max-w-[260px] rounded-xl bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-600 p-3.5 shadow-xl flex flex-col gap-2.5">
              <div className="text-sm font-semibold">编辑表情包</div>
              <label className="flex flex-col gap-1 text-xs text-gray-500 dark:text-gray-300">
                名称
                <input
                  type="text"
                  value={editName}
                  maxLength={40}
                  onChange={(e) => setEditName(e.target.value)}
                  className="px-2 py-1.5 rounded-lg border border-gray-200 dark:border-gray-600 bg-gray-50 dark:bg-gray-900 text-gray-900 dark:text-white text-xs outline-none focus:border-primary-400"
                />
              </label>
              <label className="flex flex-col gap-1 text-xs text-gray-500 dark:text-gray-300">
                分类
                <select
                  value={editCat}
                  onChange={(e) => setEditCat(e.target.value)}
                  className="px-2 py-1.5 rounded-lg border border-gray-200 dark:border-gray-600 bg-gray-50 dark:bg-gray-900 text-gray-900 dark:text-white text-xs outline-none"
                >
                  {categories.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </label>
              <div className="flex items-center justify-between gap-2 pt-1">
                {scope === "mine" ? (
                  <button
                    type="button"
                    onClick={async () => {
                      const r = await fetch(`/_stickers/${editing.id}/share`, {
                        method: "POST",
                        headers: apiHeaders(),
                      });
                      if (r.ok) {
                        const data = await r.json();
                        toast.success(
                          data.is_new ? "已分享到公共表情包库" : "公共库已有这张表情包"
                        );
                        setEditing(null);
                      }
                    }}
                    className="px-2 py-1 rounded-lg bg-gray-100 dark:bg-gray-700 text-xs"
                  >
                    分享到公共
                  </button>
                ) : (
                  <span />
                )}
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={() => setEditing(null)}
                    className="px-2.5 py-1 rounded-lg bg-gray-100 dark:bg-gray-700 text-xs"
                  >
                    取消
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      const name = editName.trim();
                      if (!name) {
                        toast.error("名称不能为空");
                        return;
                      }
                      const r = await fetch(`/_stickers/${editing.id}`, {
                        method: "PATCH",
                        headers: apiHeaders({ "content-type": "application/json" }),
                        body: JSON.stringify({ name, category: editCat }),
                      });
                      if (r.ok) {
                        toast.success(`已更新为「${name}」`);
                        setEditing(null);
                        await loadStickers();
                      }
                    }}
                    className="px-2.5 py-1 rounded-lg bg-primary-400 text-white text-xs"
                  >
                    保存
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Drag Ghost */}
      {ghostPos && (
        <div
          className="fixed z-[9999] w-14 h-14 rounded-lg border-2 border-primary-400 bg-white/95 dark:bg-gray-800/95 p-1 flex items-center justify-center pointer-events-none shadow-xl"
          style={{ left: ghostPos.x, top: ghostPos.y, transform: "translate(-50%, -50%)" }}
        >
          <img src={ghostPos.url} alt="" className="max-w-full max-h-full object-contain" />
        </div>
      )}
    </>
  );
};

export default StickerPicker;
