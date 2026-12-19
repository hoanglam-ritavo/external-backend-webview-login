import type { Response } from "express";
import { random } from "../utils/security.js";

const outcomes = {
  start: ["Đang kết nối với Rita Võ ID…", "Xác nhận yêu cầu trong ứng dụng nếu được hỏi."],
  http: [
    "Đã nhận callback thử nghiệm. (001)",
    "State và cookie hợp lệ. HTTP chỉ hỗ trợ mô phỏng. Hãy dùng HTTPS để đăng nhập thật.",
  ],
  rejected: ["Xác thực thất bại", "Hãy quay lại mục Ứng dụng và mở lại dự án."],
  warning: [
    "Chưa xác nhận được việc thu hồi quyền truy cập",
    "Lượt này đã kết thúc. Hãy mở lại dự án để thử lại.",
  ],
  invalid: ["Lượt đăng nhập không hợp lệ hoặc đã hết hạn", "Hãy mở lại dự án từ Rita Võ ID."],
  busy: ["Tạm thời không thể đăng nhập", "Vui lòng mở lại dự án sau ít phút."],
  syncFailed: ["Chưa thể đồng bộ hồ sơ", "Vui lòng mở lại dự án để thử lại."],
};
export function landing(
  res: Response,
  kind: keyof typeof outcomes,
  start?: { message: object; launchId?: string },
) {
  const nonce = random();
  const [title, detail] = outcomes[kind];
  res.set(
    "Content-Security-Policy",
    `default-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'`,
  );
  const bridge = start
    ? `<script nonce="${nonce}">
 window.addEventListener("load",function(){
 try {
 ${start.launchId ? 'sessionStorage.setItem("x.launch",' + JSON.stringify(start.launchId) + ");" : ""}
 window.ReactNativeWebView.postMessage(${JSON.stringify(JSON.stringify(start.message)).replaceAll("<", "\\u003c")});
 }catch{
 document.querySelector("h1").textContent="Mở từ Rita Võ ID";
 document.querySelector("p").textContent="Trong Rita Võ ID, vào mục Ứng dụng và chọn dự án này.";
 }
 },{once:true});
 </script>`
    : "";
  res.status(kind === "invalid" ? 400 : kind === "busy" ? 503 : 200).type("html").send(`<!doctype html>
 <html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
 <title>${title}</title><style nonce="${nonce}">
 :root{color-scheme:light dark}body{margin:0;display:grid;place-items:center;min-height:100dvh;background:light-dark(#f4f6f8,#10171d);color:light-dark(#142b39,#ecf6fa);font:16px/1.6 system-ui}
 main{margin:20px;padding:28px;border:1px solid #899baa45;border-radius:22px;background:light-dark(white,#18232e);max-width:25rem}
 b{font-size:13px;letter-spacing:.05em;color:light-dark(#006b63,#60ddbe)}h1{font-size:23px;line-height:1.35;margin:24px 0 8px}p{margin:0;opacity:.78}
 </style></head><body><main><b>PROJECT X &nbsp; / &nbsp; RITA VÕ ID</b><h1>${title}</h1><p>${detail}</p></main>${bridge}</body></html>`);
}
