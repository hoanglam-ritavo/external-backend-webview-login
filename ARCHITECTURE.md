# Kiến trúc Project X

[Hướng dẫn chạy](README.md) · [API](docs/api.md)

Trong [môi trường HTTPS development](docs/operations.md), Caddy giữ nguyên Host và đường dẫn, chuyển tiếp qua loopback đến A hoặc X. APP_BASE_URL của X là origin HTTPS bên ngoài. C dùng RITA_API_URL trên loopback đến đúng A. Frontend được phục vụ từ bản build cùng origin với C. HTTP LAN trực tiếp vẫn dùng luồng mô phỏng riêng.

Khi chạy development, X chỉ ghi sự kiện `CALLBACK_RECEIVED` sau khi kiểm tra cookie và dùng state một lần. Trạng thái `HTTP_LEGACY` cho biết X chưa nhận tín hiệu từ WebView ở bước start. Nhánh này chỉ hiển thị trang hướng dẫn. Trạng thái `HTTP_SIMULATION` mở ứng dụng mẫu khi có launch ID hợp lệ. Trạng thái `HTTPS` đi tiếp đến trao đổi mã và đồng bộ hồ sơ. Sự kiện nhận callback chưa xác nhận đăng nhập thành công. X không ghi URL callback, mã, state, cookie hoặc hồ sơ vào các sự kiện này.

```mermaid
sequenceDiagram
    participant B as Rita ID Mobile
    participant A as Rita ID Backend
    participant C as Express X
    participant S as SQLite
    participant D as React X
    B->>A: GET /project/:projectId/webview
    B->>C: GET /sso/mobile/start
    C-->>B: Cookie tạm và RITA_OAUTH_AUTHORIZE
    B->>A: Authorize với webview_project_id
    opt Cần đồng ý
        B->>A: Consent
    end
    A-->>B: Code và state
    B->>C: GET callback trong cùng WebView
    alt HTTP development
        C-->>B: B cũ nhận biên nhận, B mới mở D và API mô phỏng trong RAM
    else HTTPS
        C->>A: Đổi code với PKCE và client secret
        C->>A: Xác minh JWT qua JWKS và đọc UserInfo
        opt Có refresh token Rita ID
            C->>A: Revoke
        end
        C->>S: Đồng bộ theo UUID Rita ID
        C-->>B: Hai cookie X và redirect 303
        B->>C: GET /sso/mobile/app
        C-->>D: Giao diện React
        D->>C: session, me, private/example
    end
```

## Trách nhiệm

- B xác định project và danh tính hiện tại, thực hiện authorize và consent. A kiểm tra đúng client đã chọn, callback đã đăng ký và quyền nhân viên. C xác minh kết quả độc lập.
- C tạo state, verifier, launch ID và cookie tạm. Lưu tối đa 128 lượt trong 10 phút. State và cookie phải khớp. Đánh dấu đã nhận callback đồng bộ trước khi chờ A. Lượt mở mới với cookie cũ vô hiệu hóa lượt trước, kể cả khi đang exchange.
- C dùng jose với RS256, kid, audience là Client ID, token_use là oauth_access, scope, sub và thời hạn. UserInfo._id phải trùng sub. Chỉ chấp nhận EMPLOYEE active có tên và email hợp lệ. Refresh token Rita ID nếu có được gửi thu hồi một lần cả khi xác minh lỗi. Không lưu token A để dùng tiếp. Access JWT của A có thể còn hiệu lực đến khi hết hạn.
- SQLite dùng tệp riêng, schema v2 gồm employee_snapshots và personal_tasks. Phòng ban lấy từ position.text nếu có. BEGIN IMMEDIATE bao quanh UPSERT. UUID nội bộ ổn định, rita_user_id duy nhất, employee_id là chuỗi nullable. Cập nhật last_synced_at mỗi lần, updated_at khi dữ liệu thay đổi. Tệp có họ tên và email thật, cần hạn chế quyền truy cập và giữ ngoài thư mục phục vụ web.
- Công việc thuộc về snapshot_id của phiên đã xác thực. Mọi truy vấn đều ràng buộc chủ sở hữu. C không nhận định danh chủ sở hữu từ D. Mỗi thao tác ghi cần cả quyền truy cập còn hạn, cookie phiên, launch ID, Origin và CSRF hợp lệ.
- D giữ bộ điều khiển phiên ở gốc ứng dụng, điều hướng bằng trạng thái React trong /sso/mobile/app. Chuyển tab không thay đổi URL hoặc gọi lại OAuth. Đóng, hết phiên hoặc mất quyền sẽ gỡ giao diện và loại bỏ dữ liệu của lần mở. Công việc HTTP dùng bộ nhớ React riêng, giữ nguyên năm API mô phỏng.
- Phiên X trong RAM gắn với snapshot ID và launch ID của từng WebView. Cookie HttpOnly mang token ngẫu nhiên. Máy chủ lưu hash, luân chuyển cả cặp, thu hồi khi phát hiện dùng lại refresh token. Refresh không kéo dài mốc tuyệt đối. D chỉ lưu launch ID trong sessionStorage và giữ CSRF trong bộ nhớ.
- D thử refresh một lần khi API đọc trả access_expired. Hợp nhất các lần refresh đang chờ. Logout hoặc sự kiện đóng xóa dữ liệu hiển thị trước khi gửi yêu cầu kết thúc phiên. Nếu mất mạng hoặc ứng dụng bị tắt đột ngột, phiên có thể tồn tại đến khi mở lại hoặc hết hạn.
- X chỉ đồng bộ với A lúc mở dự án. Việc thay đổi trạng thái người dùng tại A có thể chưa phản ánh vào phiên X đang mở. Khởi động lại C làm mất phiên RAM, vẫn giữ snapshot. Triển khai một tiến trình.
