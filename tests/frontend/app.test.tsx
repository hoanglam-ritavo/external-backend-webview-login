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
  lastSyncedAt: new Date().toISOString(),
  active: true,
};
const api = vi.fn(async (url: string, _options?: RequestInit) => {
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
  expect(screen.getByText(profile.maskedEmail)).toBeTruthy();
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
  api.mockRejectedValueOnce(Error("offline"));
  fireEvent.click(screen.getByText("Đăng xuất"));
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

it("labels HTTP demo data and addresses only simulation routes", async () => {
  document.documentElement.dataset.webviewMode = "http_simulation";
  try {
    render(<App />);
    await screen.findByText("Dữ liệu mẫu");
    await screen.findByText(profile.name);
    fireEvent.click(screen.getByText("Kiểm tra API riêng"));
    await screen.findByText("API hoạt động");
    expect(api.mock.calls.map(([url]) => url)).toEqual(
      ["session", "me", "private/example"].map((path) => "/sso/mobile/simulation/" + path),
    );
  } finally {
    delete document.documentElement.dataset.webviewMode;
  }
});
