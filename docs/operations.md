# Cấu hình HTTPS và xử lý sự cố

[Khởi động](../README.md) · [API](api.md)

## Đăng nhập thật khi phát triển trên Windows

Dùng hai tên DNS riêng cùng trỏ tới IPv4 nội bộ của máy chạy A, X và Caddy. B truy cập cả hai qua HTTPS cổng 443. Chỉ các kết nối giữa các tiến trình trên máy này dùng HTTP. Ví dụ dưới đây dành cho một máy trong LAN dev cô lập, không có proxy trung gian hay tiền tố /api.

### Kiểm tra trước khi cấu hình

- Tại X, chạy `npm run https:check:offline`. Bộ kiểm thử đọc .env.https.example và Caddyfile.example, dùng thông tin giả và mô phỏng DNS, TLS, proxy, JWKS, HTML và JS/CSS. Vẫn cần kiểm tra cú pháp bằng Caddy và chạy kiểm tra trực tuyến khi có hạ tầng thật.
- Tại Rita ID Mobile, chạy lệnh `webview:check` bằng npm để kiểm tra source Android. Nếu kiểm tra báo patch cũ, cài lại dependency theo lockfile và giữ postinstall. Bản đã cài trên điện thoại vẫn cần lần build native riêng để nhận patch HTTP. Bản hỗ trợ chuyển trang HTTPS có thể dùng HTTPS trực tiếp.
- Kiểm tra trực tuyến báo lỗi DNS khi hai tên không cùng trỏ đến IP mong đợi. Với lỗi TLS, kiểm tra chuỗi chứng chỉ và tên miền. Lỗi 502/503 thường liên quan đến cổng dịch vụ sau proxy. Đối với lỗi 403/404, kiểm tra định tuyến, Host, X-Forwarded-Proto và giới hạn mạng. Tên bước JWKS, Frontend, JS hoặc CSS xác định tài nguyên gặp lỗi.

### 1. Chuẩn bị trước khi đổi URL

- Thay `id-dev.ritavo.test`, `example-dev.ritavo.test`, `172.16.6.50` và `172.16.6.0/24` bằng tên, IP và dải mạng dev thực. Cả máy tính và điện thoại phải phân giải được hai tên. Sửa hosts trên Windows chỉ có tác dụng trên máy đó.
- Dùng chứng chỉ có SAN khớp từng tên và chuỗi tin cậy được B, WebView và Node chấp nhận. Tên .test chỉ minh họa DNS riêng. Ưu tiên tên miền thuộc quyền quản lý với chứng chỉ đã được thiết bị tin cậy. [Android có quy tắc riêng cho CA do người dùng cài](https://developer.android.com/privacy-and-security/security-config). Không bỏ kiểm tra TLS. Khi Node cần thêm CA nội bộ, đặt NODE_EXTRA_CA_CERTS tới tệp CA công khai được duyệt trước khi chạy công cụ.
- Chuẩn bị Caddy 2 trên PATH. Từ thư mục gốc X, sao chép [Caddyfile.example](../Caddyfile.example) thành Caddyfile.local nếu chưa có. Thay cả hai hostname, địa chỉ bind, CIDR và đường dẫn PEM. Đặt khóa riêng bên ngoài workspace và giới hạn quyền đọc. Mẫu không cấp chứng chỉ, không cài CA, không bật cổng 80, không lưu access log. [Caddy nhận kết nối trực tiếp và đặt lại forwarded headers](https://caddyserver.com/docs/caddyfile/directives/reverse_proxy).
- Chỉ cho phép máy dev và thiết bị cần dùng truy cập cổng 443. Chặn truy cập LAN trực tiếp đến 4000 và 3004. A mặc định lắng nghe nhiều interface. Cổng 443 của host Rita chuyển tiếp API A trừ Swagger, chỉ dùng trong mạng dev được kiểm soát.
- A cần môi trường dev riêng, `NODE_ENV=development`, `PORT=4000`, `TRUSTED_PROXY_CIDRS=127.0.0.1/32`. Khi cần khởi động lại, dừng hẳn tiến trình A cũ trước. Giữ Portal kết nối đúng A.

### 2. Cấu hình X và kiểm tra trước khi chuyển

Giữ lại cấu hình cũ để khôi phục. Áp dụng [mẫu HTTPS](../.env.https.example) vào tệp .env cục bộ của X, điền APP_BASE_URL và thông tin confidential client. Dùng Client ID công khai, không dùng UUID bản ghi. Chỉ C đọc secret. Tạo thư mục dữ liệu có quyền ghi riêng cho X. Đặt RITA_API_URL trỏ tới A trên cùng máy. Các lệnh npm sau đây chỉ chạy trong X với Node.js 24.

```powershell
caddy validate --config Caddyfile.local --adapter caddyfile
npm run build
npm start
```

Trong cửa sổ thứ hai, từ cùng thư mục, chạy `caddy run --config Caddyfile.local --adapter caddyfile`. Mẫu chỉ phục vụ các tài nguyên đã build, không đưa Vite middleware ra LAN. Sau khi sửa frontend, build lại X và khởi động lại tiến trình X. Nếu đổi Caddyfile, dừng tiến trình Caddy cũ trước khi chạy lại.

Trong cửa sổ thứ ba, thay origin API và địa chỉ proxy rồi chạy lệnh sau.

```powershell
npm run https:check -- https://id-dev.ritavo.test 172.16.6.50
```

Công cụ đọc cấu hình X, kiểm tra hai tên chỉ phân giải tới IPv4 dự kiến, xác minh TLS, JWKS công khai của A, HTML và tài nguyên JS/CSS của D. Công cụ không gửi secret, không tạo lượt đăng nhập và không theo redirect. Khi thành công, công cụ in callback và start. Kết quả chỉ xác nhận đường truyền từ máy chạy lệnh. Nếu kiểm tra thất bại, giữ nguyên cấu hình Portal và xử lý DNS, chứng chỉ, trạng thái tiến trình hoặc lỗi proxy trước.

### 3. Chuyển dự án và nghiệm thu

1. Tại Portal của A dev, giữ project ở trạng thái Vận hành. Chọn confidential client liên kết với project có authorization_code và đủ openid, profile, email. Đăng ký thêm callback HTTPS chính xác do lệnh kiểm tra in ra trước khi đổi URL khởi tạo. Giữ callback cũ để có thể khôi phục.
2. Trong Tổng quan, chọn đúng client, nhập start HTTPS, kiểm tra callback tương ứng và lưu thay đổi. Không đặt callback hoặc /app vào ô URL khởi tạo.
3. Đăng xuất B trước khi đổi môi trường. Đặt EXPO_PUBLIC_API_BASE_URL của B thành origin Rita HTTPS ở trên. Đăng nhập lại trên bản B hỗ trợ chuyển đến /sso/mobile/app. Bản vá Android riêng cho mô phỏng HTTP không quyết định luồng này.
4. Kiểm tra danh sách cuối tài liệu. Consent HTTP cũ không cấp quyền thật. A hỏi nếu thiếu quyền, sau đó ghi nhớ theo tài khoản, client và scope. Mở lại vẫn tạo phiên X mới. Giao diện D hiển thị họ tên, email che một phần và mã nhân viên từ UserInfo đã xác thực.
5. Nếu cần khôi phục, đăng xuất, phục hồi cấu hình X và B đã lưu, chuyển project về cặp start/client cũ có callback tương ứng và dừng proxy riêng. HTTP trở về chế độ mô phỏng. Không tự hạ cấp khi HTTPS lỗi.

## Môi trường HTTPS

Ví dụ dùng reverse proxy trên cùng máy với C, chứng chỉ tin cậy trên thiết bị và public origin HTTPS cổng 443. C lắng nghe HTTP trên loopback. Đặt secret cục bộ và thay các giá trị minh họa trước khi chạy.

```dotenv
NODE_ENV=production
HOST=127.0.0.1
PORT=3004
APP_BASE_URL=https://x.example.com
RITA_API_URL=https://id.example.com/api
RITA_CLIENT_ID=your-registered-client-id
RITA_CLIENT_SECRET=your-private-client-secret
TRUST_LOOPBACK_PROXY=true
```

Proxy chuyển cả /sso/mobile/ và các tài nguyên con sang listener của X. Giữ Host công khai, ghi đè X-Forwarded-Proto thành https, loại bỏ các header chuyển tiếp không đáng tin. Không ghi query, cookie, token, header hoặc body vào log. Không cache các trang đăng nhập. Không dùng chung hostname cookie với ứng dụng không liên quan. Không công khai Vite development server.

Chạy `npm run build`, sau đó `npm start`. HTTPS tự bật đồng bộ snapshot và tạo phiên. RITA_API_URL trỏ đúng môi trường của B. Khi NODE_ENV=development, C có thể dùng HTTP đến A trên localhost, 127.0.0.1 hoặc [::1] trên cùng máy. IP LAN qua HTTP không được dùng để gửi secret.

## Đọc log khởi động

Với cấu hình HTTPS ở trên, log có các dòng sau.

```text
  Listening      : 127.0.0.1:3004
  App Base URL   : https://x.example.com

  Health Check   : http://127.0.0.1:3004/health
  WebView Start  : https://x.example.com/sso/mobile/start
  Redirect URI   : https://x.example.com/sso/mobile/callback
```

Proxy nhận HTTPS trên cổng 443 và chuyển tiếp đến Express qua HTTP nội bộ. Dùng `Health Check` để kiểm tra Express trên máy chạy X. Với địa chỉ lắng nghe `0.0.0.0` hoặc `::`, URL kiểm tra dùng `127.0.0.1` hoặc `[::1]` tương ứng. Phản hồi thành công ở đây chưa xác nhận kết nối từ điện thoại hay cấu hình proxy.

## Chẩn đoán

| Hiện tượng | Kiểm tra |
| --- | --- |
| `[WARN] Server is listening on loopback only.` | Trong chế độ HTTP, đối chiếu HOST với IP LAN của APP_BASE_URL. Điện thoại không thể truy cập trực tiếp listener loopback |
| `[WARN] Listener port differs from APP_BASE_URL.` | Đối chiếu PORT với cổng HTTP công bố cho WebView |
| `[WARN] HTTPS requires a local TLS proxy.` | Kiểm tra proxy trên cùng máy, TRUST_LOOPBACK_PROXY và X-Forwarded-Proto |
| `[ERROR] Cannot start External Backend.` | Đọc dòng lỗi kế tiếp để xác định cổng bị chiếm, địa chỉ HOST không khả dụng hoặc thiếu quyền mở cổng. Tiến trình dừng với mã 1 |
| Không kết nối được | HOST, firewall, mạng thiết bị. localhost trên điện thoại trỏ về điện thoại |
| Health 200 nhưng start 404 | Host, protocol, port, APP_BASE_URL, cấu hình proxy và đường dẫn chính xác |
| Không xuất hiện trong danh sách | Trạng thái PRODUCTION của project, quyền tài khoản |
| Mở app hoặc website thay vì WebView | Cột web_view_oauth_client_id đã provision, đã chọn client phù hợp và lưu URL |
| B báo oauth sau LOADED | Kiểm tra đúng Client ID của project, grant, scope, Redirect URI, consent, phiên B và môi trường A. C chưa nhận callback ở bước này |
| Trang hướng dẫn tĩnh, HTTP_LEGACY | X chưa nhận X-Rita-WebView-Simulation tại start. Kiểm tra native patch trên bản cài và proxy chuyển tiếp header. Không tự thêm header để ép mở |
| HTTP_SIMULATION nhưng trắng trang | Kiểm tra tài nguyên JS/CSS, API /simulation, cookie và bản native. Đối chiếu APP_LOADED tại B và lỗi tài nguyên ở X |
| Consent hỏi lại | HTTP ghi nhớ riêng trên thiết bị theo API, tài khoản, project, client, URL và scope. Đăng xuất hoặc đổi tài khoản sẽ xóa lựa chọn. HTTPS kiểm tra quyền tại A |
| Thiếu hồ sơ thật | Nhãn Dữ liệu mẫu chỉ xuất hiện trên HTTP. Kiểm tra URL start và callback cùng origin HTTPS, client đã chọn và môi trường A |
| Callback 400 | Cookie cùng WebView, state, URL không thêm query, thời hạn, lượt đã dùng hoặc bị thay thế |
| Xác thực thất bại | Cấu hình secret, endpoint token, JWKS, UserInfo, đồng hồ hệ thống, account active. Mở lại từ B để nhận code mới |
| Chưa xác nhận thu hồi | Kiểm tra kết nối tới revoke. Không lưu token cho lần thử sau |
| Chưa đồng bộ hồ sơ | Quyền thư mục data, dung lượng và schema SQLite. Sao lưu trước khi xử lý |
| B chặn chuyển trang | Bản B hỗ trợ redirect, đúng HTTPS cùng origin và /sso/mobile/app không có query hoặc slash cuối |
| API trả 401 | Mở lại từ B, kiểm tra cookie Secure, launch ID, thời hạn và việc C có restart hay không |

## Nâng cấp dữ liệu Project X

Dừng tiến trình X, sao lưu tệp SQLite tại WEBVIEW_SNAPSHOT_DB_PATH và các tệp đi kèm nếu có trong thư mục riêng được bảo vệ. Bản sao chứa dữ liệu cá nhân. Không đặt bản sao trong thư mục public. Khi khởi động HTTPS, X tạo schema v2 cho tệp trống hoặc nâng cấp đúng schema v1 trong một giao dịch. Dữ liệu cũ được giữ nguyên, phòng ban sẽ cập nhật ở lần đăng nhập tiếp theo. Schema lạ khiến X dừng. Khi cần quay lại v1, dừng X, lưu riêng dữ liệu v2 rồi dùng bản sao v1 cùng phiên bản phần mềm tương ứng. Công việc mới không có trong bản sao v1.

## Checklist nghiệm thu trên thiết bị

- Kiểm tra bốn tab, nút quay lại nội bộ, bộ lọc và tiến độ. Thay đổi công việc bằng HTTPS, đóng rồi mở lại, kiểm tra hai tài khoản không thấy dữ liệu của nhau. HTTP mẫu khởi tạo lại sau mỗi lần mở. Bản cũ chỉ thấy hướng dẫn.

- Trong môi trường thử nghiệm, kiểm tra HTTP LAN nhận callback mô phỏng, bản B cũ dừng tại callback, bản mới mở phiên mẫu trong RAM, không có snapshot mới.
- Với HTTPS, kiểm tra màn hình D hiển thị đúng nhân viên, email đã che và trạng thái active. Xác nhận API riêng và thao tác làm mới hoạt động.
- Đăng xuất khỏi X, xác nhận hồ sơ biến mất và B vẫn đăng nhập.
- Đóng WebView bằng nút Quay lại, mở lại project, sau đó đổi tài khoản B trên cùng thiết bị. Xác nhận không hiện dữ liệu tài khoản trước.
- Khởi động lại C, xác nhận phiên cũ hết hiệu lực và đồng bộ lại cùng một snapshot khi mở lại bằng cùng UUID.
- Không thu thập dữ liệu cá nhân, cookie, code, state hay credential trong log kiểm thử.
