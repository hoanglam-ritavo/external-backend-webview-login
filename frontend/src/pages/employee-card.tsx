import type { DisplayProfile, SessionStatus } from "../../../shared/contracts/session.js";
import { Icon } from "../components/icon.js";
const format = (time: string | number) =>
  new Intl.DateTimeFormat("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).format(new Date(time));
export function EmployeeCard({ profile, session }: { profile: DisplayProfile; session: SessionStatus }) {
  const initials = profile.name
    .trim()
    .split(/\s+/)
    .slice(-2)
    .map((word) => word[0])
    .join("")
    .toUpperCase();
  return (
    <>
      <h1 className="text-[1.7rem] font-semibold tracking-tight mb-4">Hồ sơ của tôi</h1>
      <article className="panel identity">
        <div className="flex gap-2 items-center text-sm font-medium">
          <Icon name="check" />
          Đăng nhập thành công
        </div>
        <div className="flex items-center gap-4 my-6">
          <div className="avatar">{initials}</div>
          <div className="min-w-0 wrap-anywhere">
            <h2 className="font-bold text-xl leading-tight">{profile.name}</h2>
            <p className="text-sm mt-1">{profile.maskedEmail}</p>
          </div>
        </div>
        <dl>
          <div>
            <dt>Mã nhân viên</dt>
            <dd>{profile.employee_id || "Chưa có"}</dd>
          </div>
          <div>
            <dt>Trạng thái</dt>
            <dd className="active">Đang hoạt động</dd>
          </div>
          <div>
            <dt>Đồng bộ lần cuối</dt>
            <dd>{format(profile.lastSyncedAt)}</dd>
          </div>
        </dl>
      </article>
      <section className="panel mt-4">
        <h2 className="flex gap-2 items-center font-semibold mb-3">
          <Icon name="clock" />
          Phiên đăng nhập
        </h2>
        <dl>
          <div>
            <dt>Quyền truy cập đến</dt>
            <dd>{format(session.accessExpiresAt)}</dd>
          </div>
          <div>
            <dt>Phiên kết thúc lúc</dt>
            <dd>{format(session.expiresAt)}</dd>
          </div>
        </dl>
      </section>
    </>
  );
}
