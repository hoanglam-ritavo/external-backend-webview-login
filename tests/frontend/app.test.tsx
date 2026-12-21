// @vitest-environment jsdom

import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { App } from "../../frontend/src/App.js";
import { sessionApi } from "../../frontend/src/api/session.js";
const launch = "x".repeat(43);
const status = {
  csrf: "csrf",
  accessExpiresAt: Date.now() + 900000,
  expiresAt: Date.now() + 28800000,
  lastRefreshedAt: null,
};
const profile = {
  name: "An Nguyễn",
  maskedEmail: "a***@example.test",
  employee_id: "00021",
  department: "Thiết kế",
  lastSyncedAt: new Date().toISOString(),
  active: true,
};
const api = vi.fn(async (url: string, _options?: RequestInit) => {
  if (url.endsWith("/tasks")) return Response.json([]);
  const data = url.endsWith("/me")
    ? profile
    : url.endsWith("example")
      ? { message: "API hoạt động" }
      : status;
  return Response.json(data);
});
beforeEach(() => {
  vi.stubGlobal("fetch", api);
  sessionStorage.setItem("x.launch", launch);
});
afterEach(() => {
  cleanup();
  sessionStorage.clear();
  vi.unstubAllGlobals();
  api.mockClear();
});
it("loads a masked profile and runs protected actions", async () => {
  render(<App />);
  expect(screen.getByText("Đang tải hồ sơ…")).toBeTruthy();
  await screen.findByText(profile.name);
  fireEvent.click(screen.getByText("Hồ sơ"));
  expect(screen.getByText(profile.department)).toBeTruthy();
  expect(screen.getByText(profile.maskedEmail)).toBeTruthy();
  fireEvent.click(screen.getByText("Tài khoản"));
  fireEvent.click(screen.getByText("Kiểm tra API riêng"));
  await screen.findByText("API hoạt động");
  fireEvent.click(screen.getByText("Làm mới phiên"));
  await screen.findByText("Đã làm mới quyền truy cập.");
  expect(api).toHaveBeenCalledWith(
    "/sso/mobile/api/refresh",
    expect.objectContaining({
      headers: expect.objectContaining({ "X-CSRF-Token": "csrf", "X-WebView-Launch": launch }),
    }),
  );
  fireEvent.click(screen.getByText("Đăng xuất"));
  fireEvent.click(screen.getByText("Đăng xuất ngay"));
  await screen.findByText("Đã đăng xuất khỏi Project X");
  expect(screen.queryByText(profile.name)).toBeNull();
});
it("handles mobile close and pagehide only once", async () => {
  render(<App />);
  await screen.findByText(profile.name);
  fireEvent(window, new Event("rita-webview-close"));
  fireEvent(window, new Event("pagehide"));
  await screen.findByText("Đã đăng xuất khỏi Project X");
  expect(api.mock.calls.filter(([url]) => url.endsWith("logout"))).toHaveLength(1);
  expect(sessionStorage.getItem("x.launch")).toBeNull();
});
it("does not load a profile without the launch id", async () => {
  sessionStorage.clear();
  render(<App />);
  await screen.findByText("Phiên đăng nhập không hợp lệ");
  expect(api).not.toHaveBeenCalled();
});
it("removes a profile when the session expires", async () => {
  api.mockResolvedValueOnce(Response.json({ ...status, expiresAt: Date.now() + 300 }));
  render(<App />);
  await screen.findByText(profile.name);
  await screen.findByText("Phiên đăng nhập đã hết hạn");
  expect(screen.queryByText(profile.name)).toBeNull();
  expect(sessionStorage.getItem("x.launch")).toBeNull();
});
it("does not claim success after logout fails", async () => {
  render(<App />);
  await screen.findByText(profile.name);
  // A task list request can still be pending when the profile becomes visible.
  vi.stubGlobal("fetch", (url: string, options?: RequestInit) =>
    url === "/sso/mobile/api/logout" ? Promise.reject(Error("offline")) : api(url, options),
  );
  fireEvent.click(screen.getByText("Tài khoản"));
  fireEvent.click(screen.getByText("Đăng xuất"));
  fireEvent.click(screen.getByText("Đăng xuất ngay"));
  await screen.findByText("Chưa xác nhận được đăng xuất");
  expect(screen.queryByText(profile.name)).toBeNull();
});
it("retries on network failure", async () => {
  api.mockRejectedValueOnce(Error("offline"));
  render(<App />);
  fireEvent.click(await screen.findByText("Thử lại"));
  await screen.findByText(profile.name);
});
it("refreshes only once across simultaneous expired requests", async () => {
  const client = sessionApi(launch);
  await client.bootstrap();
  const expired = () => Promise.resolve(Response.json({ error: "access_expired" }, { status: 401 }));
  api.mockImplementationOnce(expired).mockImplementationOnce(expired);
  await Promise.all([client.me(), client.privateExample()]);
  await waitFor(() => expect(api.mock.calls.filter(([url]) => url.endsWith("refresh"))).toHaveLength(1));
});

it("uses session headers for task writes and does not repeat an ambiguous create", async () => {
  const client = sessionApi(launch);
  await client.bootstrap();
  api.mockRejectedValueOnce(Error("offline"));
  await expect(client.tasks.create({ title: "Memo" })).rejects.toThrow();
  expect(api.mock.calls).toHaveLength(2);
  expect(api).toHaveBeenLastCalledWith(
    "/sso/mobile/api/tasks",
    expect.objectContaining({
      method: "POST",
      body: JSON.stringify({ title: "Memo" }),
      headers: expect.objectContaining({ "X-CSRF-Token": "csrf", "X-WebView-Launch": launch }),
    }),
  );
});
it("discards a task response arriving after a mobile close", async () => {
  let finish!: (response: Response) => void;
  api
    .mockResolvedValueOnce(Response.json(status))
    .mockResolvedValueOnce(Response.json(profile))
    .mockImplementationOnce(
      () =>
        new Promise<Response>((resolve) => {
          finish = resolve;
        }),
    );
  render(<App />);
  await waitFor(() => expect(api.mock.calls).toHaveLength(3));
  fireEvent(window, new Event("rita-webview-close"));
  await screen.findByText("Đã đăng xuất khỏi Project X");
  finish(Response.json([{ title: "outdated" }]));
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(screen.queryByText("outdated")).toBeNull();
  expect(screen.queryByText(profile.name)).toBeNull();
});
it("uses the employee API on HTTP and shows no seeded tasks", async () => {
  render(<App />);
  await screen.findByText(profile.name);
  await screen.findByText("0%");
  expect(screen.queryByText(/Dữ liệu mẫu|Nhân viên mẫu|DEMO-001/)).toBeNull();
  expect(api.mock.calls.map(([url]) => url)).toContain("/sso/mobile/api/tasks");
  expect(api.mock.calls.every(([url]) => url.startsWith("/sso/mobile/api/"))).toBe(true);
});
