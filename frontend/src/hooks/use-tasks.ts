import { useEffect, useRef, useState } from "react";
import type { Task, TaskDraft, TaskPatch } from "../../../shared/contracts/task.js";
import { isSimulation, type sessionApi } from "../api/session.js";

type TaskSource = ReturnType<typeof sessionApi>["tasks"];
function samples(): TaskSource {
  let counter = 0;
  let items: Task[] = [
    "Chuẩn bị nội dung họp nhóm",
    "Gửi bản tổng hợp tuần",
    "Kiểm tra tài liệu dự án",
    "Cập nhật lịch làm việc",
    "Xác nhận kế hoạch tháng",
  ].map((title, i) => {
    const at = new Date(Date.now() - (i + 1) * 3600000).toISOString();
    return {
      id: "demo-" + counter++,
      title,
      description: null,
      completed: i === 1 || i === 4,
      createdAt: at,
      updatedAt: at,
      completedAt: i === 1 || i === 4 ? at : null,
    };
  });
  return {
    async list() {
      return items;
    },
    async create(draft) {
      const at = new Date().toISOString();
      const task = {
        id: "demo-" + counter++,
        title: draft.title,
        description: draft.description ?? null,
        completed: false,
        createdAt: at,
        updatedAt: at,
        completedAt: null,
      };
      items = [task, ...items];
      return task;
    },
    async update(id, patch) {
      const prev = items.find((t) => t.id === id)!;
      const at = new Date().toISOString();
      const task = {
        ...prev,
        ...patch,
        updatedAt: at,
        completedAt: patch.completed === undefined ? prev.completedAt : patch.completed ? at : null,
      };
      items = [task, ...items.filter((t) => t.id !== id)];
      return task;
    },
    async remove(id) {
      items = items.filter((t) => t.id !== id);
      return { deleted: true };
    },
  };
}

export function useTasks(api: TaskSource, report: (error?: unknown) => void) {
  const [source] = useState(() => (isSimulation() ? samples() : api));
  const [items, setItems] = useState<Task[]>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const live = useRef(false);
  const lock = useRef(false);
  async function perform(action: () => Promise<Task[]>, write = false) {
    if (!live.current || lock.current) return false;
    lock.current = true;
    setBusy(true);
    try {
      const next = await action();
      if (!live.current) return false;
      report();
      setItems(next);
      setError("");
      return true;
    } catch (e) {
      if (live.current) {
        report(e);
        setError(
          write
            ? "Chưa xác nhận được thay đổi. Tải lại danh sách để kiểm tra."
            : "Chưa thể tải công việc.",
        );
      }
      return false;
    } finally {
      lock.current = false;
      if (live.current) setBusy(false);
    }
  }
  const reload = () => perform(() => source.list());
  useEffect(() => {
    live.current = true;
    void reload();
    return () => {
      live.current = false;
    };
  }, [source]);
  return {
    items,
    busy,
    error,
    reload,
    create: (draft: TaskDraft) => perform(async () => [await source.create(draft), ...items!], true),
    update: (id: string, patch: TaskPatch) =>
      perform(async () => [await source.update(id, patch), ...items!.filter((t) => t.id !== id)], true),
    remove: (id: string) =>
      perform(async () => {
        await source.remove(id);
        return items!.filter((t) => t.id !== id);
      }, true),
  };
}
