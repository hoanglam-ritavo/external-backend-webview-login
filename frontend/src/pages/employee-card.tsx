import type { DisplayProfile, SessionStatus } from "../../../shared/contracts/session.js";
import { Icon } from "../components/icon.js";
import type { useSession } from "../hooks/use-session.js";

export const format = (time: number | string) =>
  new Intl.DateTimeFormat("vi-VN", {
    hour: "2-digit",
    minute: "2-digit",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(new Date(time));

export function EmployeeCard({
  profile: p,
  details = false,
  demo,
}: {
  profile: DisplayProfile;
  details?: boolean;
  demo: boolean;
}) {
  const initials = p.name
    .trim()
    .split(/\s+/)
    .slice(-2)
    .map((word) => word[0])
    .join("")
    .toUpperCase();
  return (
    <div className="identity">
      <svg viewBox="0 0 220 180" className="waves" aria-hidden="true">
        {Array.from({ length: 20 }, (_, i) => (
          <path
            key={i}
            d={`M${10 + i * 5} 195 Q 190 ${165 - i * 4} 143 ${105 - i * 4} T 245 ${25 - i * 4}`}
          />
        ))}
      </svg>
      <div className="person">
        <span className="avatar" aria-hidden="true">
          {initials}
        </span>
        <div>
          <strong>{p.name}</strong>
          <span>{details ? p.maskedEmail : p.employee_id || "Chưa cập nhật"}</span>
          {!details && <span>{p.department || "Chưa cập nhật"}</span>}
        </div>
      </div>
      <div className="verified">
        <Icon name={demo ? "user" : "shield"} />
        {demo ? "Hồ sơ minh họa" : "Xác thực bởi Rita Võ ID"}
        {!details && <Icon name="right" />}
      </div>
    </div>
  );
}

export function Profile({ profile: p, demo }: { profile: DisplayProfile; demo: boolean }) {
  return (
    <>
      <h1>Hồ sơ của tôi</h1>
      <EmployeeCard profile={p} details demo={demo} />
      <section className="panel">
        <h2>Thông tin nhân viên</h2>
        <dl>
          <div>
            <dt>Mã nhân viên</dt>
            <dd>{p.employee_id || "Chưa cập nhật"}</dd>
          </div>
          <div>
            <dt>Phòng ban</dt>
            <dd>{p.department || "Chưa cập nhật"}</dd>
          </div>
          <div>
            <dt>Trạng thái</dt>
            <dd className="active">{p.active ? "Đang hoạt động" : "Ngừng hoạt động"}</dd>
          </div>
        </dl>
      </section>
      <section className="panel">
        <h2>Nguồn dữ liệu</h2>
        <dl>
          <div>
            <dt>Hồ sơ</dt>
            <dd>{demo ? "Dữ liệu mẫu" : "Rita Võ ID"}</dd>
          </div>
          <div>
            <dt>{demo ? "Tạo lúc" : "Đồng bộ lần cuối"}</dt>
            <dd>{format(p.lastSyncedAt)}</dd>
          </div>
        </dl>
      </section>
    </>
  );
}

export function Account({
  session,
  controller,
  demo,
  confirm,
}: {
  session: SessionStatus;
  controller: ReturnType<typeof useSession>;
  demo: boolean;
  confirm: () => void;
}) {
  const {
    run,
    state: { busy, notice },
  } = controller;
  return (
    <>
      <h1>Tài khoản</h1>
      <section className="panel">
        <h2>Phiên đăng nhập</h2>
        <dl>
          <div>
            <dt>Kết nối</dt>
            <dd className="active">{demo ? "Mô phỏng" : "Đã xác thực"}</dd>
          </div>
          <div>
            <dt>Quyền truy cập đến</dt>
            <dd>{format(session.accessExpiresAt)}</dd>
          </div>
          <div>
            <dt>Phiên kết thúc lúc</dt>
            <dd>{format(session.expiresAt)}</dd>
          </div>
          <div>
            <dt>Làm mới lần cuối</dt>
            <dd>{session.lastRefreshedAt ? format(session.lastRefreshedAt) : "Chưa làm mới"}</dd>
          </div>
        </dl>
      </section>
      <section className="panel actions">
        <h2>Thông tin kết nối</h2>
        <button disabled={!!busy} onClick={() => run("private")}>
          <Icon name="code" />
          {busy === "private" ? "Đang kiểm tra…" : "Kiểm tra API riêng"}
        </button>
        <button disabled={!!busy} onClick={() => run("refresh")}>
          <Icon name="refresh" />
          {busy === "refresh" ? "Đang làm mới…" : "Làm mới phiên"}
        </button>
        {notice && <p role="status">{notice}</p>}
      </section>
      <button className="danger" onClick={confirm}>
        <Icon name="logout" />
        Đăng xuất
      </button>
    </>
  );
}
