import { useEffect, useRef, useState } from "react";
import { Icon } from "../components/icon.js";
import { Account, EmployeeCard, Profile } from "./employee-card.js";
import { TaskList, Detail, Editor } from "./task-views.js";
import { useTasks } from "../hooks/use-tasks.js";
import type { useSession } from "../hooks/use-session.js";
import type { DisplayProfile, SessionStatus } from "../../../shared/contracts/session.js";
import type { Task, TaskDraft } from "../../../shared/contracts/task.js";

const tabs = { home: "Tổng quan", tasks: "Công việc", user: "Hồ sơ", settings: "Tài khoản" };
type Tab = keyof typeof tabs;
type Page = { tab: Tab; id?: string; editor?: boolean };
const filters = ["Tất cả", "Chưa xong", "Hoàn thành"];

function Confirm({
  logout,
  cancel,
  accept,
}: {
  logout: boolean;
  cancel: () => void;
  accept: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    if (dialog.showModal) dialog.showModal();
    else dialog.open = true;
    dialog.querySelector("button")?.focus();
    return () => dialog.close?.();
  }, []);
  return (
    <dialog ref={ref} aria-labelledby="question" onCancel={cancel}>
      <h2 id="question">{logout ? "Đăng xuất khỏi Project X?" : "Xóa công việc này?"}</h2>
      <p>
        {logout ? "Bạn vẫn đăng nhập trên Rita Võ ID." : "Bạn sẽ không thể khôi phục công việc đã xóa."}
      </p>
      <footer>
        <button onClick={cancel}>Hủy</button>
        <button className="danger" onClick={accept}>
          {logout ? "Đăng xuất ngay" : "Xác nhận xóa"}
        </button>
      </footer>
    </dialog>
  );
}

function Progress({ items, filter }: { items: Task[]; filter: (value: number) => void }) {
  const count = items.filter((t) => t.completed).length;
  const percent = items.length ? Math.round((count / items.length) * 100) : 0;
  return (
    <section className="panel progress">
      <div className="progress-dial">
        <svg viewBox="0 0 80 80" aria-hidden="true">
          <circle cx="40" cy="40" r="34" />
          {percent > 0 && (
            <circle cx="40" cy="40" r="34" pathLength="100" strokeDasharray={percent + " 100"} />
          )}
        </svg>
        <b>{percent}%</b>
      </div>
      <div>
        <h2>Tiến độ công việc</h2>
        <div className="counts">
          <button onClick={() => filter(1)}>
            <b>{items.length - count}</b> Chưa xong
          </button>
          <button onClick={() => filter(2)}>
            <b>{count}</b> Hoàn thành
          </button>
        </div>
      </div>
    </section>
  );
}

export function Workspace({
  controller,
  profile,
  session,
  demo,
}: {
  controller: ReturnType<typeof useSession>;
  profile: DisplayProfile;
  session: SessionStatus;
  demo: boolean;
}) {
  const tasks = useTasks(controller.tasks, controller.onTaskResult);
  const [page, setPage] = useState<Page>({ tab: "home" });
  const [filter, setFilter] = useState(0);
  const [confirmation, setConfirmation] = useState<"delete" | "logout">();
  const { tab, id, editor } = page;
  const items = tasks.items;
  const current = items?.find((t) => t.id === id);
  const subpage = !!id || editor;
  const section = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (document.scrollingElement) document.scrollingElement.scrollTop = 0;
    section.current?.focus({ preventScroll: true });
  }, [page]);
  function go(tab: Tab, filter = 0) {
    setFilter(filter);
    setPage({ tab });
  }
  function back() {
    setPage(editor && id ? { tab, id } : { tab });
  }
  function add() {
    setPage({ tab, editor: true });
  }
  function open(item: Task) {
    setPage({ tab, id: item.id });
  }
  async function save(draft: TaskDraft) {
    if (id ? await tasks.update(id, draft) : await tasks.create(draft)) {
      if (!id) setFilter(0);
      back();
    }
  }
  async function confirm() {
    setConfirmation(undefined);
    if (confirmation === "logout") return controller.logout();
    if (id && (await tasks.remove(id))) back();
  }
  const blocked = tasks.busy || !!tasks.error;
  function toggle(t: Task) {
    if (!blocked) void tasks.update(t.id, { completed: !t.completed });
  }
  const actions = { open, toggle, add, disabled: blocked };
  const taskError = tasks.error && (
    <div role="alert" className="panel error">
      {tasks.error}
      <button
        className="link"
        disabled={tasks.busy}
        onClick={async () => {
          if (await tasks.reload()) go(tab);
        }}
      >
        Tải lại danh sách
      </button>
    </div>
  );
  const loading = <div className="skeleton" role="status" aria-label="Đang tải công việc" />;
  return (
    <>
      <div tabIndex={-1} ref={section} className="content">
        {subpage ? (
          <>
            <button className="link back" onClick={back} disabled={tasks.busy}>
              <Icon name="back" />
              Quay lại
            </button>
            {taskError}
            {editor ? (
              <Editor item={current} busy={blocked} save={save} />
            ) : (
              current && (
                <Detail
                  item={current}
                  busy={blocked}
                  edit={() => setPage({ ...page, editor: true })}
                  remove={() => setConfirmation("delete")}
                  toggle={() => toggle(current)}
                />
              )
            )}
          </>
        ) : tab === "home" ? (
          <>
            <div className="heading">
              <h1>Xin chào, {profile.name.trim().split(/\s+/).at(-1)}!</h1>
              <button
                className="new"
                aria-label="Tạo công việc"
                onClick={add}
                disabled={blocked || !items}
              >
                <Icon name="plus" />
              </button>
            </div>
            <button className="identity-link" onClick={() => go("user")}>
              <EmployeeCard profile={profile} demo={demo} />
            </button>
            {taskError}
            {items ? (
              <>
                <Progress items={items} filter={(n) => go("tasks", n)} />
                <div className="heading recent">
                  <h2>Gần đây</h2>
                  <button className="link" onClick={() => go("tasks")}>
                    Xem tất cả
                    <Icon name="right" />
                  </button>
                </div>
                <TaskList items={items.slice(0, 5)} {...actions} />
              </>
            ) : (
              !tasks.error && loading
            )}
          </>
        ) : tab === "tasks" ? (
          <>
            <div className="heading">
              <h1>Công việc</h1>
              <button
                className="new"
                aria-label="Tạo công việc"
                disabled={blocked || !items}
                onClick={add}
              >
                <Icon name="plus" />
              </button>
            </div>
            {demo && <p className="hint">Công việc mẫu chỉ được giữ trong lần mở này.</p>}
            <div className="filters">
              {filters.map((label, i) => (
                <button key={label} aria-pressed={filter === i} onClick={() => setFilter(i)}>
                  {label}
                </button>
              ))}
            </div>
            {taskError}
            {items ? (
              <TaskList
                items={items.filter((t) => !filter || t.completed === (filter === 2))}
                filtered={!!filter}
                {...actions}
              />
            ) : (
              !tasks.error && loading
            )}
          </>
        ) : tab === "user" ? (
          <Profile profile={profile} demo={demo} />
        ) : (
          <Account
            controller={controller}
            session={session}
            demo={demo}
            confirm={() => setConfirmation("logout")}
          />
        )}
      </div>
      {!subpage && (
        <nav aria-label="Điều hướng Project X">
          {(Object.keys(tabs) as Tab[]).map((key) => (
            <button key={key} aria-current={key === tab ? "page" : undefined} onClick={() => go(key)}>
              <Icon name={key} />
              {tabs[key]}
            </button>
          ))}
        </nav>
      )}
      {confirmation && (
        <Confirm
          logout={confirmation === "logout"}
          cancel={() => setConfirmation(undefined)}
          accept={confirm}
        />
      )}
    </>
  );
}
