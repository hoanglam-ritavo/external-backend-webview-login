import { useState } from "react";
import {
  type Task,
  type TaskDraft,
  titleLimit,
  descriptionLimit,
} from "../../../shared/contracts/task.js";
import { Icon } from "../components/icon.js";
import { format } from "./employee-card.js";

export function TaskList({
  items,
  open,
  toggle,
  disabled,
  add,
  filtered,
}: {
  items: Task[];
  open: (item: Task) => void;
  toggle: (item: Task) => void;
  disabled: boolean;
  add: () => void;
  filtered?: boolean;
}) {
  if (!items.length)
    return (
      <section className="panel empty">
        <Icon name="tasks" />
        <h2>{filtered ? "Không có công việc phù hợp" : "Chưa có công việc"}</h2>
        {!filtered && (
          <button onClick={add} className="link" disabled={disabled}>
            <Icon name="plus" />
            Tạo công việc đầu tiên
          </button>
        )}
      </section>
    );
  return (
    <ul className="list">
      {items.map((item) => (
        <li key={item.id}>
          <button
            className="toggle"
            disabled={disabled}
            aria-pressed={item.completed}
            aria-label={(item.completed ? "Mở lại " : "Hoàn thành ") + item.title}
            onClick={() => toggle(item)}
          >
            <span>{item.completed && <Icon name="check" />}</span>
          </button>
          <button className="row" onClick={() => open(item)}>
            <span>
              <strong className={item.completed ? "done" : ""}>{item.title}</strong>
              <small>
                {item.completed ? "Đã hoàn thành" : "Cập nhật"} ·{" "}
                {format(item.completedAt ?? item.updatedAt)}
              </small>
            </span>
            <Icon name="right" />
          </button>
        </li>
      ))}
    </ul>
  );
}

export function Detail({
  item,
  edit,
  remove,
  toggle,
  busy,
}: {
  item: Task;
  edit: () => void;
  remove: () => void;
  toggle: () => void;
  busy: boolean;
}) {
  return (
    <>
      <h1>Chi tiết công việc</h1>
      <article className="panel detail">
        <small className={item.completed ? "active" : ""}>
          {item.completed ? "Đã hoàn thành" : "Chưa hoàn thành"}
        </small>
        <h2>{item.title}</h2>
        <p>{item.description || "Chưa có mô tả"}</p>
        <dl>
          <div>
            <dt>Ngày tạo</dt>
            <dd>{format(item.createdAt)}</dd>
          </div>
          <div>
            <dt>Cập nhật</dt>
            <dd>{format(item.updatedAt)}</dd>
          </div>
          {item.completedAt && (
            <div>
              <dt>Hoàn thành</dt>
              <dd>{format(item.completedAt)}</dd>
            </div>
          )}
        </dl>
      </article>
      <div className="actions">
        <button className="primary" disabled={busy} onClick={toggle}>
          <Icon name={item.completed ? "refresh" : "check"} />
          {item.completed ? "Mở lại công việc" : "Đánh dấu hoàn thành"}
        </button>
        <button disabled={busy} onClick={edit}>
          <Icon name="edit" />
          Chỉnh sửa
        </button>
        <button disabled={busy} className="danger" onClick={remove}>
          <Icon name="trash" />
          Xóa công việc
        </button>
      </div>
    </>
  );
}

export function Editor({
  item,
  save,
  busy,
}: {
  item?: Task;
  save: (draft: TaskDraft) => void;
  busy: boolean;
}) {
  const [title, setTitle] = useState(item?.title ?? "");
  const [description, setDescription] = useState(item?.description ?? "");
  const valid = !!title.trim() && title.length <= titleLimit && description.length <= descriptionLimit;
  return (
    <>
      <h1>{item ? "Chỉnh sửa công việc" : "Tạo công việc"}</h1>
      <form
        className="panel actions"
        onSubmit={(event) => {
          event.preventDefault();
          if (valid && !busy) save({ title: title.trim(), description: description.trim() || null });
        }}
      >
        <label>
          Tiêu đề
          <input
            required
            disabled={busy}
            maxLength={titleLimit}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Bạn cần làm gì?"
          />
        </label>
        <label>
          Mô tả
          <textarea
            disabled={busy}
            maxLength={descriptionLimit}
            rows={5}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Thêm chi tiết (không bắt buộc)"
          />
        </label>
        <small>
          {description.length} / {descriptionLimit}
        </small>
        <button className="primary" disabled={busy || !valid}>
          {busy ? "Đang lưu…" : item ? "Lưu thay đổi" : "Tạo công việc"}
        </button>
      </form>
    </>
  );
}
