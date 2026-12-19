import { isSimulation } from "./api/session.js";
import { useSession } from "./hooks/use-session.js";
import { Icon } from "./components/icon.js";
import { Workspace } from "./pages/workspace.js";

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
  const controller = useSession();
  const { phase, profile, session, notice } = controller.state;
  const demo = isSimulation();
  return (
    <main>
      <header className="brand">
        <div>
          <span aria-hidden="true" className="mark">
            X
          </span>
          Project X
        </div>
        {demo ? (
          <small className="sample">Dữ liệu mẫu</small>
        ) : (
          <small>
            <Icon name="shield" /> Rita Võ ID
          </small>
        )}
      </header>
      {phase === "ready" && profile && session ? (
        <Workspace controller={controller} profile={profile} session={session} demo={demo} />
      ) : (
        <section className="panel message" role="status">
          <h1>{messages[phase]}</h1>
          {phase === "loading" ? (
            <div className="skeleton" />
          ) : phase === "error" ? (
            <>
              <p>{notice}</p>
              <button className="primary" onClick={() => controller.run("retry")}>
                Thử lại
              </button>
            </>
          ) : phase === "closed" ? (
            <p>Dùng nút Quay lại để rời màn hình.</p>
          ) : (
            phase !== "closing" && <p>Quay lại mục Ứng dụng trong Rita Võ ID và mở lại dự án.</p>
          )}
        </section>
      )}
    </main>
  );
}
