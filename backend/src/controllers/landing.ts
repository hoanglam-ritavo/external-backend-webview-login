import type { Response } from "express";
import { random } from "../utils/security.js";

const outcomes = {
  start: ["Đang kết nối với Rita Võ ID…", "Xác nhận yêu cầu trong ứng dụng nếu được hỏi."],
  upgrade: [
    "Cần cập nhật Rita Võ ID",
    "Hãy cài bản Mobile hỗ trợ đăng nhập HTTP development rồi mở lại dự án.",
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
  start?: { message: object; launchId: string },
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
 sessionStorage.setItem("x.launch",${JSON.stringify(start.launchId)});
 window.ReactNativeWebView.postMessage(${JSON.stringify(JSON.stringify(start.message)).replaceAll("<", "\\u003c")});
 }catch{
 document.querySelector("h1").textContent="Mở từ Rita Võ ID";
 document.querySelector("p").textContent="Trong Rita Võ ID, vào mục Ứng dụng và chọn dự án này.";
 }
 },{once:true});
 </script>`
    : "";
  res
    .status(kind === "upgrade" ? 426 : kind === "invalid" ? 400 : kind === "busy" ? 503 : 200)
    .type("html").send(`<!doctype html>
 <html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
 <title>${title}</title><style nonce="${nonce}">
 :root{color-scheme:light dark}*{box-sizing:border-box}
 body{margin:0;display:grid;place-items:center;min-height:100dvh;background:light-dark(#f2f6f6,#0e171c);color:light-dark(#142b39,#ecf6fa);font:16px/1.6 system-ui}
 h1{margin:24px 0 8px}p{margin:0;opacity:.78}
 main{margin:18px 0;max-width:25rem;border:1px solid #899baa45;width:calc(100% - 36px);padding:24px;background:light-dark(#fff,#17252d);border-radius:26px;box-shadow:0 16px 40px #052d3510}
 header{display:flex;align-items:center;gap:10px;font-weight:700}header i{font-style:normal;display:grid;place-items:center;border-radius:12px;background:#92efcd;color:#064438;width:38px;height:38px;font-size:22px}
 h1{font-size:clamp(21px,6vw,26px);letter-spacing:-.5px;line-height:1.32}
 </style></head><body><main><header><i aria-hidden="true">X</i> Project X</header><h1>${title}</h1><p>${detail}</p></main>${bridge}</body></html>`);
}
