import { isSimulation } from "./api/session.js";
import { useSession } from "./hooks/use-session.js";
import { Icon } from "./components/icon.js";
import { EmployeeCard } from "./pages/employee-card.js";

const messages = {
  loading: "Đang tải hồ sơ…",
  expired: "Phiên đăng nhập đã hết hạn",
  unauthorized: "Phiên đăng nhập không hợp lệ",
  error: "Chưa thể tải hồ sơ",
  closing: "Đang đăng xuất…",
  closed: "Đã đăng xuất khỏi Project X",
  unknown: "Chưa xác nhận được đăng xuất",
  ready: "",
};
export function App() {
  const { state, run, logout } = useSession();
  const { profile, phase, session, notice, busy } = state;
  return (
    <main className="mx-auto max-w-lg px-5 pb-10 sm:px-8">
      <header className="flex items-center justify-between py-6">
        <div className="flex items-center gap-2.5 font-bold text-lg tracking-tight">
          <span className="mark" aria-hidden="true">
            X
          </span>
          Project X
        </div>
        <small className="flex items-center gap-1.5">
          {isSimulation() ? (
            <span className="rounded-full bg-amber-100 px-3 py-1 font-semibold text-amber-950">
              Dữ liệu mẫu
            </span>
          ) : (
            <>
              <Icon name="shield" /> Rita Võ ID
            </>
          )}
        </small>
      </header>
      {phase === "ready" && profile && session ? (
        <>
          <EmployeeCard profile={profile} session={session} />
          <section className="space-y-3 mt-5" aria-label="Thao tác">
            <button className="primary" disabled={!!busy} onClick={() => run("private")}>
              <Icon name="code" />
              {busy === "private" ? "Đang kiểm tra…" : "Kiểm tra API riêng"}
            </button>
            <button disabled={!!busy} onClick={() => run("refresh")}>
              <Icon name="refresh" />
              {busy === "refresh" ? "Đang làm mới…" : "Làm mới phiên"}
            </button>
            <p className="text-center text-sm" role="status">
              {notice}
            </p>
            <button className="exit" onClick={logout}>
              <Icon name="logout" />
              Đăng xuất
            </button>
          </section>
        </>
      ) : (
        <section className="panel text-center mt-8 space-y-4" role="status">
          <h1 className="text-xl font-semibold">{messages[phase]}</h1>
          {phase === "error" ? (
            <>
              <p>{notice}</p>
              <button disabled={!!busy} onClick={() => run("retry")}>
                Thử lại
              </button>
            </>
          ) : phase === "closed" ? (
            <p>Dùng nút Quay lại để rời màn hình.</p>
          ) : (
            phase !== "loading" &&
            phase !== "closing" && <p>Quay lại mục Ứng dụng trong Rita Võ ID và mở lại dự án.</p>
          )}
        </section>
      )}
    </main>
  );
}
