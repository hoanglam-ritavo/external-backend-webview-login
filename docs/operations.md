# Cấu hình HTTPS và xử lý sự cố

[Khởi động](../README.md) · [API](api.md)

## Đăng nhập thật khi phát triển trên Windows

Dùng hai tên DNS riêng cùng trỏ tới IPv4 nội bộ của máy chạy A, X và Caddy. B truy cập cả hai qua HTTPS cổng 443. Chỉ các kết nối giữa các tiến trình trên máy này dùng HTTP. Ví dụ dưới đây dành cho một máy trong LAN dev cô lập, không có proxy trung gian hay tiền tố /api.

### Kiểm tra trước khi cấu hình

- Tại X, chạy `npm run https:check:offline`. Bộ kiểm thử đọc .env.https.example và Caddyfile.example, dùng thông tin giả và mô phỏng DNS, TLS, proxy, JWKS, HTML và JS/CSS. Vẫn cần kiểm tra cú pháp bằng Caddy và chạy kiểm tra trực tuyến khi có hạ tầng thật.
- Tại Rita ID Mobile, chạy lệnh `webview:check` bằng npm để kiểm tra source Android. Nếu kiểm tra báo patch cũ, cài lại dependency theo lockfile và giữ postinstall. Bản đã cài trên điện thoại vẫn cần lần build native riêng để nhận patch HTTP. Bản hỗ trợ chuyển trang HTTPS có thể dùng HTTPS trực tiếp.
- Kiểm tra trực tuyến báo lỗi DNS khi hai tên không cùng trỏ đến IP mong đợi. Với lỗi TLS, kiểm tra chuỗi chứng chỉ và tên miền. Lỗi 502/503 thường liên quan đến cổng dịch vụ sau proxy. Đối với lỗi 403/404, kiểm tra định tuyến, Host, X-Forwarded-Proto và giới hạn mạng. Tên bước JWKS, Frontend, JS hoặc CSS xác định tài nguyên gặp lỗi.

### Cấu hình riêng cho hai tên miền dev

Dùng cách này khi muốn giữ nguyên `.env` HTTP. Cần Node.js 24 và Caddy 2. Trong thư mục gốc Project X, thay IP và CIDR bằng mạng dev cô lập thực tế. Kiểm tra hai giá trị này trước khi mở cổng. Lệnh sau tạo cấu hình, không khởi động dịch vụ.

```powershell
npm run https:prepare -- 172.16.6.76 172.16.6.0/24 --internal-ca
```

Lệnh chỉ tạo thư mục `.https-dev` chưa tồn tại. Nếu đã có, xem lại và dùng các tệp hiện tại. Không xóa thư mục để chạy lại vì có thể chứa secret và SQLite. Nếu đổi IP, làm theo mục Đổi IP máy dev bên dưới. Bỏ `--internal-ca` khi đã có cặp chứng chỉ cho từng tên và thay đường dẫn PEM trong Caddyfile. Nếu cần tên miền riêng khác, dùng cách thủ công bên dưới.

1. Dùng `dns.txt` làm mẫu bản ghi A cho `id-dev.ritavo.test` và `example-dev.ritavo.test` trên DNS nội bộ mà cả Windows và thiết bị sử dụng. Kiểm tra IP, quyền truy cập mạng và DNS riêng của điện thoại. Không mở các cổng backend 3004 và 4000 ra LAN. Chỉ cho phép máy và thiết bị thử nghiệm dùng cổng 443. Proxy của A chuyển tiếp toàn bộ API trừ Swagger.
2. Đối chiếu `backend.env.example` với A dev trên cùng máy. Chỉ dùng một tiến trình A, cổng 4000 và tin cậy proxy loopback 127.0.0.1/32. File mẫu chỉ chứa các trường liên quan. Giữ các cấu hình nghiệp vụ khác của A. Đảm bảo Portal dev cùng kết nối đến A.
3. Giới hạn quyền đọc thư mục cho tài khoản vận hành. Điền Client ID công khai và secret của confidential client liên kết với project vào `.https-dev/x.env`. Không dùng UUID bản ghi. Chỉ X được giữ secret. Đặt giá trị có dấu # trong dấu nháy để bảo toàn khi đọc. Giữ nguyên đường dẫn SQLite riêng. Dừng X HTTP trên cổng 3004 trước khi chạy X HTTPS.
4. Chạy trong thư mục X. Caddy có thể tạo CA khi nạp cấu hình. Tùy chọn `--internal-ca` dùng [CA nội bộ Caddy](https://caddyserver.com/docs/automatic-https) với [skip_install_trust](https://caddyserver.com/docs/caddyfile/options), lưu riêng dưới thư mục cá nhân, không tự cài CA vào hệ thống. Không dùng tài khoản khác để chạy Caddy.

```powershell
caddy validate --config .https-dev/Caddyfile --adapter caddyfile
npm run build
npm run https:start
```

5. Trong cửa sổ thứ hai tại X, chạy `caddy run --config .https-dev/Caddyfile --adapter caddyfile`. Khi dùng CA nội bộ, kiểm tra nguồn và đối chiếu dấu vân tay của root.crt với người quản lý proxy qua kênh tin cậy. Giữ khóa riêng ngoài workspace. Trong cửa sổ thứ ba tại X, dùng hai dòng đầu dưới đây chỉ khi chọn CA nội bộ, sau đó chạy kiểm tra.

```powershell
$root = Join-Path $HOME '.rita-webview-dev/caddy/pki/authorities/local/root.crt'
$env:NODE_EXTRA_CA_CERTS = $root
npm run https:verify -- 172.16.6.76
```

6. Lệnh kiểm tra dùng cùng cấu hình với `https:start`. Kết quả chỉ xác nhận DNS, TLS, JWKS và giao diện tĩnh từ máy dev. Với B, đối chiếu `mobile.env.example` sau khi đăng xuất trước khi chuyển môi trường. Nếu dùng CA nội bộ, Android debug cục bộ cần `RITA_ANDROID_DEV_CA_FILE` trỏ đến đường dẫn tuyệt đối của root.crt công khai khi tạo cấu hình native. Xem mục Development HTTPS for WebView SSO trong README của rita-id-app. Cần cài bản debug mới riêng khi thay CA. Nạp lại JavaScript không thay được CA. Các bản khác cần chứng chỉ đã được tin cậy.
7. Khi mọi kiểm tra đạt, thực hiện mục **3. Chuyển dự án và nghiệm thu**. Đăng ký `https://example-dev.ritavo.test/sso/mobile/callback` trước khi lưu `https://example-dev.ritavo.test/sso/mobile/start`. Kiểm tra tài khoản, email che một phần, mã nhân viên, phòng ban và công việc theo người dùng. Khi khôi phục, dừng X HTTPS và Caddy, dùng lại cấu hình cũ của B và Portal, chạy lại X HTTP như trước. Bỏ biến CA cục bộ và tạo lại bản debug riêng nếu đã nhúng CA. Giữ dữ liệu dev riêng.

### Đổi IP máy dev khi đã có cấu hình

Ví dụ máy dev đang dùng `172.16.6.76/24`. Xác nhận đúng card mạng và địa chỉ IPv4 trước khi chạy. Với cùng subnet, giữ CIDR `172.16.6.0/24`. Khi chuyển mạng, nhập địa chỉ mạng và độ dài prefix mới. Dùng thư mục gốc X.

```powershell
npm run https:update-ip -- 172.16.6.76 172.16.6.0/24 --dry-run
npm run https:update-ip -- 172.16.6.76 172.16.6.0/24
```

Lệnh đầu chỉ hiển thị thay đổi dự kiến. Lệnh sau cập nhật `bind`, giới hạn mạng `remote_ip` và hai dòng trong `.https-dev/dns.txt`. Nếu đã khớp thì không ghi file. Lệnh giữ nguyên x.env, chứng chỉ, SQLite và cấu hình HTTP. Không có thao tác với DNS hệ thống, firewall, dịch vụ hay Portal.

- Lệnh chỉ xử lý cấu hình do `https:prepare` tạo với hai hostname mặc định. Kiểm tra thủ công khi thiếu file, đường dẫn liên kết, khai báo trùng hoặc IP của hai tên không khớp bind.
- Mỗi lần thay đổi có thư mục `.https-dev/backup-ip-*` chứa bản gốc của Caddyfile và dns.txt. Khi có lỗi giữa hai lần thay file, công cụ cố gắng phục hồi các thay đổi đã ghi. Nếu báo cần phục hồi thủ công, kiểm tra thư mục được in ra. Nếu bị ngắt đột ngột, xác nhận lệnh đã dừng, so sánh và khôi phục cả hai file từ bản sao nếu cần, rồi mới gỡ thư mục khóa rỗng `.update-ip.lock`.
- Muốn quay lại sau khi cập nhật thành công, dùng lại lệnh với IP và CIDR trước đó hoặc khôi phục đúng cặp file đã sao lưu. Kiểm tra IP thực tế của máy trước khi sử dụng cấu hình cũ.
- Khi triển khai HTTPS, cập nhật riêng DNS nội bộ cho cả hai tên theo dns.txt. Kiểm tra Caddyfile, nạp lại proxy trong đợt vận hành được phép, sau đó chạy `npm run https:verify -- 172.16.6.76`. Hai URL HTTPS dùng hostname giữ nguyên khi chỉ đổi IP.

#### Checklist cho HTTP và project Example trên Portal dev

1. Kiểm tra API của B dùng `http://172.16.6.76:4000/` và APP_BASE_URL của X dùng `http://172.16.6.76:3004`. Kiểm tra các tiến trình đang dùng đúng cấu hình sau khi thay đổi môi trường.
2. Trong **Ứng dụng OAuth**, thêm `http://172.16.6.76:3004/sso/mobile/callback` cho đúng confidential client. Giữ callback cũ và các URI khác. Gỡ callback tương thích cuối cùng khi project vẫn dùng địa chỉ cũ có thể gây lỗi `WEBVIEW_CLIENT_IN_USE`.
3. Trong **Tổng quan → Đăng nhập WebView**, giữ nguyên client và lưu `http://172.16.6.76:3004/sso/mobile/start`. Nếu có xung đột khi lưu, tải lại cấu hình hiện tại trước khi thử lại.
4. Xác nhận A và X đặt NODE_ENV=development, B chọn EXPO_PUBLIC_RITA_BUILD_PROFILE=development và Portal dùng next dev. Chuẩn bị migration WebViewCode1797870000000 trên cơ sở dữ liệu dev của A. Tại X cấu hình client dev, secret và RITA_API_URL qua HTTPS hoặc HTTP loopback cùng máy. Kiểm tra bốn tab, hồ sơ từ A và công việc sau khi mở lại. Chỉ dùng tài khoản phi sản xuất và mạng cô lập.

### Cách thủ công với chứng chỉ có sẵn

Các bước 1 và 2 dưới đây dành cho cấu hình thủ công. Nếu đã dùng bộ cấu hình riêng và kiểm tra thành công, tiếp tục với bước 3.

### 1. Chuẩn bị trước khi đổi URL

- Thay `id-dev.ritavo.test`, `example-dev.ritavo.test`, `172.16.6.76` và `172.16.6.0/24` bằng tên, IP và dải mạng dev thực. Cả máy tính và điện thoại phải phân giải được hai tên. Sửa hosts trên Windows chỉ có tác dụng trên máy đó.
- Dùng chứng chỉ có SAN khớp từng tên và chuỗi tin cậy được B, WebView và Node chấp nhận. Tên .test chỉ minh họa DNS riêng. Ưu tiên tên miền thuộc quyền quản lý với chứng chỉ đã được thiết bị tin cậy. [Android có quy tắc riêng cho CA do người dùng cài](https://developer.android.com/privacy-and-security/security-config). Không bỏ kiểm tra TLS. Khi Node cần thêm CA nội bộ, đặt NODE_EXTRA_CA_CERTS tới tệp CA công khai được duyệt trước khi chạy công cụ.
- Chuẩn bị Caddy 2 trên PATH. Từ thư mục gốc X, sao chép [Caddyfile.example](../Caddyfile.example) thành Caddyfile.local nếu chưa có. Thay cả hai hostname và đường dẫn PEM. Thay `{{LAN_IP}}` bằng IP máy dev và `{{LAN_CIDR}}` bằng CIDR của mạng nội bộ trước khi kiểm tra Caddyfile. Đặt khóa riêng bên ngoài workspace và giới hạn quyền đọc. Mẫu không cấp chứng chỉ, không cài CA, không bật cổng 80, không lưu access log. [Caddy nhận kết nối trực tiếp và đặt lại forwarded headers](https://caddyserver.com/docs/caddyfile/directives/reverse_proxy).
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
npm run https:check -- https://id-dev.ritavo.test 172.16.6.76
```

Công cụ đọc cấu hình X, kiểm tra hai tên chỉ phân giải tới IPv4 dự kiến, xác minh TLS, JWKS công khai của A, HTML và tài nguyên JS/CSS của D. Công cụ không gửi secret, không tạo lượt đăng nhập và không theo redirect. Khi thành công, công cụ in callback và start. Kết quả chỉ xác nhận đường truyền từ máy chạy lệnh. Nếu kiểm tra thất bại, giữ nguyên cấu hình Portal và xử lý DNS, chứng chỉ, trạng thái tiến trình hoặc lỗi proxy trước.

### 3. Chuyển dự án và nghiệm thu

1. Tại Portal của A dev, giữ project ở trạng thái Vận hành. Chọn confidential client liên kết với project có authorization_code và đủ openid, profile, email. Đăng ký thêm callback HTTPS chính xác do lệnh kiểm tra in ra trước khi đổi URL khởi tạo. Giữ callback cũ để có thể khôi phục.
2. Trong Tổng quan, chọn đúng client, nhập start HTTPS, kiểm tra callback tương ứng và lưu thay đổi. Không đặt callback hoặc /app vào ô URL khởi tạo.
3. Đăng xuất B trước khi đổi môi trường. Đặt EXPO_PUBLIC_API_BASE_URL của B thành origin Rita HTTPS ở trên. Đăng nhập lại trên bản B hỗ trợ chuyển đến /sso/mobile/app. Tín hiệu hỗ trợ của bản vá Android chỉ bắt buộc khi mở X qua HTTP.
4. Kiểm tra danh sách cuối tài liệu. Consent tại A được dùng chung giữa HTTP và HTTPS của cùng client dev. A hỏi nếu thiếu quyền, sau đó ghi nhớ theo tài khoản, client và scope. Mở lại vẫn tạo phiên X mới. Giao diện D hiển thị họ tên, email che một phần và mã nhân viên từ UserInfo đã xác thực.
5. Nếu cần khôi phục, đăng xuất, phục hồi cấu hình X và B đã lưu, chuyển project về cặp start/client cũ có callback tương ứng và dừng proxy riêng. Không tự hạ cấp khi HTTPS lỗi.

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
| HTTP 426 | Cập nhật bản native của B và kiểm tra proxy chuyển tiếp X-Rita-WebView-Api tại start. Chỉ cập nhật JavaScript là chưa đủ. |
| Trang trắng | Kiểm tra tài nguyên JS/CSS, /sso/mobile/api/, cookie và bản native. Đối chiếu APP_LOADED tại B với nhật ký đã ẩn query ở C. |
| Consent hỏi lại | Kiểm tra tài khoản, client, scope và quyền hiện có tại A. Lựa chọn cục bộ của bản cũ không có hiệu lực. |
| Thiếu hồ sơ | Kiểm tra start và callback cùng origin, client được chọn, RITA_API_URL cùng môi trường với B và quyền ghi SQLite. |
| Callback 400 | Cookie cùng WebView, state, URL không thêm query, thời hạn, lượt đã dùng hoặc bị thay thế |
| Xác thực thất bại | Cấu hình secret, endpoint token, JWKS, UserInfo, đồng hồ hệ thống, account active. Mở lại từ B để nhận code mới |
| Chưa xác nhận thu hồi | Kiểm tra kết nối tới revoke. Không lưu token cho lần thử sau |
| Chưa đồng bộ hồ sơ | Quyền thư mục data, dung lượng và schema SQLite. Sao lưu trước khi xử lý |
| B chặn chuyển trang | Bản B hỗ trợ redirect, đúng HTTPS cùng origin và /sso/mobile/app không có query hoặc slash cuối |
| API trả 401 | Mở lại từ B, kiểm tra cookie Secure, launch ID, thời hạn và việc C có restart hay không |

## Nâng cấp dữ liệu Project X

Dừng tiến trình X, sao lưu tệp SQLite tại WEBVIEW_SNAPSHOT_DB_PATH và các tệp đi kèm nếu có trong thư mục riêng được bảo vệ. Bản sao chứa dữ liệu cá nhân. Không đặt bản sao trong thư mục public. Khi khởi động HTTPS, X tạo schema v2 cho tệp trống hoặc nâng cấp đúng schema v1 trong một giao dịch. Dữ liệu cũ được giữ nguyên, phòng ban sẽ cập nhật ở lần đăng nhập tiếp theo. Schema lạ khiến X dừng. Khi cần quay lại v1, dừng X, lưu riêng dữ liệu v2 rồi dùng bản sao v1 cùng phiên bản phần mềm tương ứng. Công việc mới không có trong bản sao v1.

## Checklist nghiệm thu trên thiết bị

- Kiểm tra bốn tab, nút quay lại nội bộ, bộ lọc và tiến độ. Thay đổi công việc trên từng giao thức, đóng rồi mở lại, kiểm tra hai tài khoản không thấy dữ liệu của nhau.

- Trên HTTP development, kiểm tra B cũ bị chặn trước consent. Với B mới, xác minh đăng nhập, đổi tài khoản và lưu dữ liệu như HTTPS.
- Kiểm tra màn hình D hiển thị đúng nhân viên, email đã che và trạng thái active. Xác nhận API riêng và thao tác làm mới hoạt động.
- Đăng xuất khỏi X, xác nhận hồ sơ biến mất và B vẫn đăng nhập.
- Đóng WebView bằng nút Quay lại, mở lại project, sau đó đổi tài khoản B trên cùng thiết bị. Xác nhận không hiện dữ liệu tài khoản trước.
- Khởi động lại C, xác nhận phiên cũ hết hiệu lực và đồng bộ lại cùng một snapshot khi mở lại bằng cùng UUID.
- Không thu thập dữ liệu cá nhân, cookie, code, state hay credential trong log kiểm thử.
