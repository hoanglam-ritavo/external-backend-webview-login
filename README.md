# Project X · Đăng nhập WebView bằng Rita Võ ID

Ví dụ TypeScript dành cho nhóm tích hợp một ứng dụng web vào màn hình Ứng dụng của Rita Võ ID Mobile. C là máy chủ Express 5, D là giao diện React/Vite. Hai phần cùng một origin. Backend Rita ID (A) và Mobile (B) đã có sẵn bên ngoài project này.

- [Luồng xác thực và thiết kế phiên](ARCHITECTURE.md)
- [Hợp đồng API và WebView](docs/api.md)
- [Cấu hình HTTPS và xử lý sự cố](docs/operations.md)

## Sử dụng Project X

- **Tổng quan** hiển thị người dùng, phòng ban, tiến độ và tối đa năm công việc gần đây. Chạm vào thẻ nhân viên để xem hồ sơ.
- **Công việc** cho phép tạo, lọc, xem, sửa, hoàn thành, mở lại và xóa có xác nhận. Dữ liệu gắn với UUID Rita ID qua snapshot riêng của X.
- **Hồ sơ** hiển thị thông tin chỉ đọc từ lần đăng nhập gần nhất, email đã che và avatar chữ cái.
- **Tài khoản** cho phép kiểm tra API, làm mới phiên hoặc đăng xuất khỏi X. Nút Quay lại trong trang chi tiết quay về trang trước của X. Thanh trên của Rita ID và Back Android rời WebView.

Trước lần chạy đầu tiên sau nâng cấp, dừng X và sao lưu tệp SQLite theo [hướng dẫn vận hành](docs/operations.md).

## Đăng nhập thật trên máy development

Để mã hóa kết nối trong mạng dev, chạy `npm run https:prepare -- 172.16.6.76 172.16.6.0/24 --internal-ca` một lần tại X sau khi thay IP và CIDR. Lệnh chỉ tạo mẫu trong `.https-dev`. Cần cấu hình DNS, chứng chỉ tin cậy và OAuth client trước khi đổi URL trên Portal.

Nếu đã có `.https-dev`, dùng `npm run https:update-ip -- 172.16.6.76 172.16.6.0/24 --dry-run` để xem trước. Bỏ `--dry-run` để cập nhật Caddyfile và bản ghi DNS mẫu. Xem checklist HTTP và Portal trong hướng dẫn vận hành.

Xem [hướng dẫn HTTPS cho Windows](docs/operations.md) để dùng [Caddyfile mẫu](Caddyfile.example) và [cấu hình X](.env.https.example). A và X chạy HTTP trên máy dev. B truy cập hai hostname HTTPS và mở D với hồ sơ đã xác thực. Kiểm tra kết nối trước khi chuyển URL trên Portal.

Chạy `npm run https:check:offline` để kiểm tra cấu hình mẫu và các lỗi thường gặp với dữ liệu giả. Lệnh này chạy độc lập với DNS, Caddy, chứng chỉ và tài khoản thật. Sau khi cấu hình hạ tầng, chạy kiểm tra trực tuyến theo [hướng dẫn vận hành](docs/operations.md).

## Đăng nhập qua HTTP trong development

Dùng Node.js 24 và npm. Chạy từ thư mục gốc của X. Lệnh sao chép dưới đây dành cho PowerShell khi chưa có tệp môi trường.

```powershell
npm ci
Copy-Item -LiteralPath .env.example -Destination .env
```

Chỉ dùng mạng cô lập, tài khoản dev và dữ liệu phi sản xuất. HTTP để lộ mã đăng nhập, cookie và hồ sơ trên đường truyền. Dùng OAuth Client dev riêng. Đặt RITA_CLIENT_ID và RITA_CLIENT_SECRET của client đó tại C. Thay IP ví dụ bằng địa chỉ máy chạy X. Chỉ dùng HTTP đến A khi A chạy cùng máy qua loopback, nếu khác máy phải dùng HTTPS.

```dotenv
NODE_ENV=development
HOST=0.0.0.0
PORT=3004
APP_BASE_URL=http://172.16.6.76:3004
RITA_API_URL=http://127.0.0.1:4000
```

Chạy `npm run dev`. Khi Express đã mở cổng, terminal hiển thị một lần thông tin khởi động.

```text
============================================================
[INFO] External Backend started successfully
============================================================

  Environment    : development
  Mode           : HTTP Development
  Listening      : 0.0.0.0:3004
  App Base URL   : http://172.16.6.76:3004

  Health Check   : http://127.0.0.1:3004/health
  WebView Start  : http://172.16.6.76:3004/sso/mobile/start
  Redirect URI   : http://172.16.6.76:3004/sso/mobile/callback

============================================================
```

`Environment` cho biết môi trường Node.js, còn `Mode` cho biết luồng đăng nhập. `Listening` là địa chỉ và cổng thực tế của Express. `App Base URL` là địa chỉ dùng để tạo `WebView Start` và `Redirect URI` khi đăng ký trên Developer Portal.

Mở `Health Check` trên máy chạy X. Nếu muốn kiểm tra đường truyền LAN, mở `http://172.16.6.76:3004/health` trên điện thoại với IP đã thay ở trên. Mở start trực tiếp bằng trình duyệt qua HTTP sẽ nhận 426. Chỉ Mobile đã hỗ trợ API mới gửi tín hiệu tương thích.

## Đăng ký trên Developer Portal

1. Dùng project thử nghiệm đã có hoặc tạo mới. Đảm bảo A đã có cột chọn client cho WebView. Chọn trạng thái Vận hành (`PRODUCTION`) để project xuất hiện trong danh mục của B.
2. Tại **Ứng dụng OAuth**, tạo hoặc liên kết client confidential hỗ trợ `authorization_code` và đủ quyền `openid profile email`. Thêm Redirect URI chính xác theo bảng dưới. Giữ callback cũ nếu client còn dùng cho đăng nhập trình duyệt.
3. Trong **Tổng quan → Đăng nhập WebView**, điền URL khởi tạo, chọn đúng ứng dụng OAuth, kiểm tra danh sách callback rồi lưu. C gửi định danh OAuth công khai `client_id`. Portal lưu UUID nội bộ `webViewOAuthClientId`. Hai giá trị có vai trò riêng.
4. Đặt NODE_ENV=development trên A và X, dùng Portal development và EXPO_PUBLIC_RITA_BUILD_PROFILE=development trên B. A cần migration WebViewCode1797870000000. Android cần bản native chứa patch WebView API mới. Preview và production dùng HTTPS.
5. Đăng nhập B, mở Ứng dụng và chọn dự án. Cấp quyền nếu A yêu cầu. X xác minh hồ sơ từ A, lưu snapshot và mở bốn tab với phiên riêng. Kiểm tra công việc đã tạo vẫn còn khi mở lại. Đồng ý cấp quyền được lưu tại A theo tài khoản, client và scope cho cả hai giao thức.

| Mục đích | HTTP LAN development | HTTPS |
| --- | --- | --- |
| URL đăng nhập WebView | `http://172.16.6.76:3004/sso/mobile/start` | `https://x.example.com/sso/mobile/start` |
| Redirect URI của client | `http://172.16.6.76:3004/sso/mobile/callback` | `https://x.example.com/sso/mobile/callback` |
| Trang D sau đăng nhập | `http://172.16.6.76:3004/sso/mobile/app` | `https://x.example.com/sso/mobile/app` |

## Cấu hình

Node nạp `.env` từ thư mục gốc. Biến do tiến trình cung cấp có ưu tiên cao hơn. Khởi động lại khi thay đổi. Không đưa tệp này vào Git hoặc dùng tiền tố `VITE_` cho credential.

| Biến | Giá trị |
| --- | --- |
| NODE_ENV | development hoặc production (mặc định production) |
| HOST / PORT | mặc định 127.0.0.1 và 3004 |
| APP_BASE_URL | origin công khai, mặc định http://localhost:3004 chỉ hợp lệ trong development |
| RITA_CLIENT_ID | bắt buộc, thay placeholder trong tệp mẫu |
| RITA_CLIENT_SECRET | bắt buộc với cả hai giao thức, chỉ C đọc |
| RITA_API_URL | bắt buộc, HTTPS hoặc HTTP loopback trong development, giữ prefix API nếu có |
| TRUST_LOOPBACK_PROXY | mặc định false, bật cho reverse proxy TLS cùng máy đã kiểm soát |
| WEBVIEW_SNAPSHOT_DB_PATH | mặc định ./data/webview-snapshots.sqlite |
| WEBVIEW_ACCESS_TOKEN_TTL_SECONDS | mặc định 900, nhỏ hơn thời hạn phiên |
| WEBVIEW_REFRESH_TOKEN_TTL_SECONDS | mặc định 28800, tối đa 86400 |
| WEBVIEW_MAX_SESSION_ENTRIES | mặc định 1000 phiên trong RAM |

## Lệnh npm

| Lệnh | Mục đích |
| --- | --- |
| `npm run dev` | Chạy tsx watch và Vite middleware ở chế độ HTTPS development, HTTP đóng gói giao diện tĩnh khi khởi động, khởi động lại sau khi sửa frontend |
| `npm run build` | Kiểm tra kiểu và build C/D vào dist |
| `npm start` | Chạy bản đã build, đặt NODE_ENV=production cho triển khai HTTPS |
| `npm run typecheck` | Kiểm tra TypeScript strict |
| `npm run lint` | ESLint |
| `npm test` | Vitest, Supertest, React Testing Library và SQLite riêng |
| `npm run test:integration` | Mô phỏng Mobile, code, JWT ký bằng RSA thử nghiệm, UserInfo và phiên X |
| `npm run https:prepare -- 172.16.6.76 172.16.6.0/24 --internal-ca` | Tạo bộ cấu hình HTTPS dev riêng, bỏ cờ cuối nếu dùng PEM có sẵn |
| `npm run https:update-ip -- 172.16.6.76 172.16.6.0/24` | Đổi IP trong cấu hình HTTPS hiện có và sao lưu hai tệp gốc |
| `npm run https:start` | Chạy X đã build với .https-dev/x.env và SQLite riêng |
| `npm run https:verify -- 172.16.6.76` | Kiểm tra HTTPS từ máy dev với cấu hình riêng |
| `npm run https:check -- https://id-dev.ritavo.test 172.16.6.76` | Kiểm tra proxy dev từ máy chạy X, thay hostname và IP trước khi dùng |
| `npm run docs:check` | Kiểm tra tài liệu, đường dẫn và scripts |
| `npm run format` | Định dạng source và test bằng Prettier |

Bộ test dùng dữ liệu hư cấu, không cần tệp .env hay máy ảo. Bộ giả lập dịch vụ Rita ID chỉ có trong tests. SQLite và phiên RAM phù hợp với example một tiến trình. Đánh giá lại lưu trữ phiên, vòng đời dữ liệu cá nhân, giám sát và giới hạn tải trước khi dùng cho hệ thống thực.
