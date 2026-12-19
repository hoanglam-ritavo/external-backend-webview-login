# Hợp đồng WebView và API

[Kiến trúc](../ARCHITECTURE.md) · [Vận hành](operations.md)

## Handoff

C trả trang HTML có script nonce ở `GET /sso/mobile/start`. Khi load xong, trang ghi launch ID vào sessionStorage cho HTTPS hoặc HTTP mô phỏng có giao diện và gọi `window.ReactNativeWebView.postMessage` đúng một lần với chuỗi JSON sau. Các giá trị minh họa state và challenge phải được sinh mới ở mỗi lượt.

```json
{
  "type": "RITA_OAUTH_AUTHORIZE",
  "client_id": "registered-client-id",
  "redirect_uri": "https://x.example.com/sso/mobile/callback",
  "response_type": "code",
  "scope": "openid profile email",
  "state": "random-base64url-43-characters",
  "code_challenge": "sha256-base64url-43-characters",
  "code_challenge_method": "S256"
}
```

B tự bổ sung webview_project_id. Callback chỉ nhận hai query parameter code 32 ký tự hex thường và state 43 ký tự Base64URL. C từ chối credential trong Authorization gửi từ bên ngoài. B phải duy trì cùng WebView và cookie tạm.

Với HTTP development, B hỗ trợ giao diện gửi `X-Rita-WebView-Simulation: 1` tại start. C ghi nhận theo transaction và thêm `webViewMode: "http_simulation"` vào message. Đây chỉ là tín hiệu tương thích. Không có header thì giữ trang biên nhận cũ. Callback hợp lệ chuyển 303 tới /sso/mobile/app. D có nhãn Dữ liệu mẫu và dùng cùng năm API phiên bên dưới với prefix /sso/mobile/simulation/ thay cho /sso/mobile/api/. Cookie external_x.demo_access và external_x.demo_refresh chỉ dùng cho dữ liệu mẫu, HttpOnly, SameSite=Strict, Path=/sso/mobile. C không gọi A, không dùng secret, SQLite hoặc phiên HTTPS trong chế độ này.

Với HTTPS, C gọi A theo RITA_API_URL, giữ nguyên prefix như /api nếu có. Timeout từng request 10 giây. Không tự thử lại khi đã gửi code.

| Method | Đường dẫn tại A | Dữ liệu |
| --- | --- | --- |
| POST | /auth/oauth/token | JSON grant_type=authorization_code, client_id, client_secret, code, redirect_uri, code_verifier |
| GET | /.well-known/jwks.json | Khóa công khai dùng để xác minh access token |
| GET | /auth/oauth/userinfo | Bearer access token của Rita ID |
| POST | /auth/oauth/revoke | JSON token, client_id, client_secret nếu có refresh token |

## Endpoint tại X

| Method | Đường dẫn | Kết quả |
| --- | --- | --- |
| GET | /health | 200 với ok=true, chỉ kiểm tra listener |
| GET | /sso/mobile/start | HTML, cookie tạm, thay phiên cũ |
| GET | /sso/mobile/callback | 303 sang app khi thành công, hoặc HTML mô phỏng / báo lỗi |
| GET | /sso/mobile/app | React shell, kiểm tra phiên qua API |
| GET | /sso/mobile/api/session | csrf, accessExpiresAt, expiresAt, lastRefreshedAt (epoch ms hoặc null cho lần refresh đầu) |
| GET | /sso/mobile/api/me | name, maskedEmail, employee_id, active, lastSyncedAt (ISO UTC) |
| GET | /sso/mobile/api/private/example | message |
| POST | /sso/mobile/api/refresh | Hai cookie mới và trạng thái phiên |
| POST | /sso/mobile/api/logout | Thu hồi phiên X, xóa cookie, loggedOut=true |

Các route /api/ chỉ có trên HTTPS. D gửi cookie cùng origin và header X-WebView-Launch bằng giá trị x.launch. POST yêu cầu Origin khớp, X-CSRF-Token từ session và body JSON rỗng `{}`. Không dùng query trong các API phiên. Cookie phiên HTTPS có prefix __Host-, Secure, HttpOnly, SameSite=Lax và Path=/.

Lỗi API gồm 400 invalid_request, 401 session_invalid hoặc access_expired, 403 invalid_origin hoặc invalid_csrf và 503 temporarily_unavailable. Khi callback hoàn tất nhưng xác thực, thu hồi hoặc đồng bộ thất bại, C hiển thị HTML thông báo chung với HTTP 200 để B không che trang. Kiểm tra kết quả đăng nhập qua phiên X. Callback không hợp lệ trả 400.
