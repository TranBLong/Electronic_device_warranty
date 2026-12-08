# E-Warranty – Bản nâng cấp chức năng và kiểm thử

## 1. Các thay đổi

- Giải quyết 3 cụm xung đột Git trong UsersController, giữ các kiểm tra không tự đổi vai trò, không vô hiệu hóa admin cuối cùng và không vô hiệu hóa/chuyển cơ sở kỹ thuật viên còn nhiệm vụ mở.
- Dashboard hiển thị nhiệm vụ đang chờ hoặc đang sửa theo phạm vi dữ liệu mà từng vai trò được đọc. Kỹ thuật viên chỉ thấy phiếu được gán, khách chỉ thấy phiếu của mình. Phần phân công, trạng thái, linh kiện và hóa đơn được tổ chức theo luồng nghiệp vụ.
- Customer → Phiếu bảo hành → Gửi yêu cầu sửa chữa: 3 cách nhập thiết bị: chọn phiếu bảo hành hợp lệ, chọn sản phẩm mẫu, hoặc tự nhập tên thiết bị. Bắt buộc mô tả sự cố và chọn cơ sở nếu hệ thống có cơ sở hoạt động. Có phiếu đang bảo hành thì dùng phiếu thật; hai cách sau mặc định ngoài bảo hành, không tạo quyền bảo hành cho khách. Nội bộ hệ thống lưu sản phẩm riêng đánh dấu IsRepairOnly và một phiếu Voided (không xuất hiện trong danh mục/phiếu bảo hành thông thường) để duy trì khóa ngoại và lịch sử của thiết kế hiện tại.
- Admin quản lý hồ sơ, vai trò và cơ sở; nhân viên (Manager, Receptionist, Technician) chọn cơ sở hoạt động. Admin có thể làm việc toàn hệ thống. Khách hàng không bị gán vào một cơ sở cố định mà chọn cơ sở theo từng yêu cầu. Phân quyền đọc dữ liệu của Manager/Receptionist vẫn theo mô hình toàn hệ thống hiện tại; đây không phải cô lập dữ liệu chi nhánh theo kiểu multi-tenant.
- Phân công: lọc KTV đang hoạt động đúng cơ sở tiếp nhận; phiếu cũ chưa có cơ sở nhận cơ sở của KTV khi phân công. Không gán khác cơ sở. Đề xuất có điểm ưu tiên, trung bình sao, số đánh giá, số phiếu đang mở và số hoàn thành. Khách đánh giá 1–5 sao một lần trên phiếu của mình đã Completed/Returned; KTV xem phản hồi trên các phiếu được giao.
- Công thức xếp hạng: điểm = max(0, 20 × (trung bình sao × số đánh giá + 3 × 3,5)/(số đánh giá + 3) − 7 × số phiếu mở). Làm tròn 2 số; nếu bằng điểm, ưu tiên ít phiếu mở hơn, nhiều phiếu hoàn thành hơn, rồi ID. Đây là heuristic minh bạch dựa trên dữ liệu lịch sử, không dự đoán chính xác tuyệt đối hoặc tự động thay người phân công.
- Avatar: mọi vai trò có thể tải ảnh của mình trong Hồ sơ, thay/xóa ảnh; ảnh mặc định khi chưa có ảnh hoặc ảnh hỏng. Danh sách user và sidebar hiển thị ảnh. Không sử dụng ảnh thật giả lập của nhân viên.
- Linh kiện: thêm 30 mã linh kiện mẫu từ điện thoại, laptop/PC, máy in, màn hình, tablet, router, đồng hồ, âm thanh, máy ảnh và phụ kiện. Giá và tồn kho là dữ liệu demo, không phải giá thị trường. Seed bổ sung một phiếu bảo hành 24 tháng còn hiệu lực cho Customer demo khi chưa có mã DEMO-ACTIVE-001. Seed demo không cấp lại phiếu đã dùng hoặc hết hạn. Phân bổ 75 nhân viên demo chưa có cơ sở cho các cơ sở hoạt động; không ghi đè cơ sở đã được gán.
- Lập hóa đơn bằng cách chọn phiếu Completed/Returned chưa có hóa đơn, không phải tự nhập ID; chi phí công lấy từ phiếu sửa chữa → Chi phí. Khoản phải thu do API tính từ linh kiện và tiền công. Bảo hành miễn phí mặc định, có thể chỉnh theo nghiệp vụ trước khi lập hóa đơn. Sau khi có hóa đơn không cho đổi chi phí. Khách xem hóa đơn của mình.
- Migration `20261206180000_AddRepairOnlyProducts` bổ sung cột IsRepairOnly và điều chỉnh ràng buộc số tháng bảo hành. Sao lưu dữ liệu trước khi nâng cấp.

## 2. Upload / Download thuộc chức năng nào?

| Chức năng | Đường dẫn giao diện | Quyền |
|---|---|---|
| Ảnh hồ sơ | Hồ sơ → ảnh đại diện | Cả 5 vai trò thay/xóa ảnh của chính mình |
| Tệp minh chứng sửa chữa | Yêu cầu sửa chữa → Tệp đính kèm (sau khi tạo phiếu có thể đính kèm ngay) | Admin, Manager, Receptionist; Customer sở hữu phiếu; Technician được gán |
| Tải tệp | Trong danh sách tệp đính kèm → tải xuống | Cùng phạm vi quyền đọc phiếu; API kiểm tra quyền với từng tệp |
| Xóa tệp | Trong danh sách tệp đính kèm → xóa | Nhân viên quản lý/tiếp nhận hoặc người đã tải lên nếu còn quyền xem phiếu |

Ảnh hồ sơ: JPG/JPEG, PNG, GIF, WEBP. Tệp sửa chữa: ảnh các định dạng trên hoặc PDF. Giới hạn mặc định 10 MB/tệp, tối đa 10 tệp/lần cho phiếu. Kiểm tra phần mở rộng, MIME, chữ ký tệp, kích thước và nội dung trùng lặp trong cùng phiếu. Kiểm tra chữ ký không tương đương quét malware; hệ thống chưa tích hợp trình quét mã độc. Tệp sửa chữa được bảo vệ qua API, không public thư mục tải lên. Avatar được phục vụ như ảnh công khai để hiển thị trong ứng dụng; không dùng ảnh chứa dữ liệu nhạy cảm. Dữ liệu cũ có bản ghi tệp nhưng thiếu tệp vật lý sẽ báo không khả dụng, cần tải lại tệp thực. Không xóa các bản ghi cũ chỉ vì thiếu tệp.

## 3. Chạy dự án

Cần .NET 10 SDK, SQL Server/SQL Express, Node.js và npm (xem thêm `HUONG_DAN_CHAY.md`). Dùng Development và cơ sở dữ liệu riêng cho test, **không chạy smoke test trên database thật**. Ví dụ PowerShell tại thư mục gốc:

```powershell
cd backend
$env:ASPNETCORE_ENVIRONMENT = 'Development'
$env:ConnectionStrings__DefaultConnection = 'Server=localhost\SQLEXPRESS;Database=Warranty_Test;Trusted_Connection=True;TrustServerCertificate=True;MultipleActiveResultSets=true;'
dotnet user-secrets set 'Jwt:SigningKey' 'local-dev-only-replace-with-long-random-secret-2026'
dotnet restore
dotnet run --urls http://localhost:5000
```

Backend migrate và seed theo cấu hình sẵn có. Thay server/chuỗi kết nối nếu SQL Server của bạn khác. Lệnh trên chỉ dùng mẫu JWT cho phát triển cục bộ, không dùng production. Terminal khác:

```powershell
cd frontend
npm ci
npm run dev
```

Frontend: http://localhost:5173. Swagger: http://localhost:5000/swagger. Nếu cổng khác, cấu hình lại VITE_API_URL theo `frontend/src/api/client.ts`.

### Tài khoản demo

| Vai trò | Email | Mật khẩu |
|---|---|---|
| Admin | admin@warranty.local | Admin@123 |
| Manager | manager@warranty.local | Manager@123 |
| Receptionist | reception@warranty.local | Receptionist@123 |
| Technician | tech01@warranty.local | Technician@123 |
| Customer | customer01@warranty.local | Customer@123 |

Các tài khoản demo chỉ có khi seed Development chạy trên dữ liệu thích hợp. Không dùng thông tin demo trong production.

## 4. Kiểm thử hồi quy

Terminal tại thư mục gốc:

```powershell
dotnet test backend/Warranty.Tests/Warranty.Tests.csproj
python tests/role_smoke.py --base-url http://localhost:5000 --confirm-test-database
cd frontend
npm run build
```

`role_smoke.py` dùng thư viện chuẩn Python 3, đăng nhập cả 5 vai trò qua HTTP thật, kiểm tra vai trò trả về, ma trận quyền truy cập, ảnh hồ sơ thật/giả định dạng, quyền sở hữu, chọn phiếu bảo hành/chọn sản phẩm/tự nhập, tệp minh chứng (nội dung tải về, quyền, trùng tệp), ứng viên đúng cơ sở và từ chối phân công sai cơ sở, trạng thái, trừ/hoàn tồn kho, chi phí/hóa đơn/thanh toán, đánh giá và các quyền bị cấm. Script dừng ngay khi có lỗi, in số phép kiểm tra đã vượt qua, không in token. Script tạo và thay đổi dữ liệu demo, gồm cả avatar các tài khoản demo, nên chỉ chạy trên database test có thể bỏ đi. Nếu chạy lại, các mã sản phẩm/linh kiện/tài khoản thử nghiệm sinh ngẫu nhiên để tránh trùng. Hai bài xUnit mới kiểm tra luồng ngoài bảo hành + cùng cơ sở và công thức xếp hạng; bộ xUnit ban đầu vẫn được giữ.

### Checklist kiểm thử giao diện (sau khi API và frontend chạy)

| Vai trò | Thao tác cần xác nhận |
|---|---|
| Admin | Quản lý user; ảnh, lọc cơ sở, thêm/sửa nhân viên; thêm linh kiện; không tự đổi role hoặc vô hiệu admin cuối cùng; kiểm tra log |
| Manager | Dashboard, cơ sở, danh sách KTV và điểm ưu tiên; phân công đúng cơ sở; chỉnh chi phí, quản lý tồn kho, mở lại phiếu hợp lệ |
| Receptionist | Tạo bảo hành cho khách; nhận sửa ngoài bảo hành; gán KTV; đính kèm/tải tệp, lập hóa đơn, ghi nhận thanh toán, trả máy |
| Technician | Dashboard nhiệm vụ riêng; bắt đầu/hoàn thành; thêm/xóa linh kiện và kiểm tra tồn kho; xem minh chứng và đánh giá; không được truy cập phiếu chưa gán |
| Customer | Phiếu bảo hành → gửi yêu cầu cả 3 cách; nhập mô tả, chọn cơ sở; tải/tải xuống ảnh/PDF; xem lịch sử, linh kiện theo phiếu, hóa đơn của mình; đánh giá phiếu đã hoàn tất |

### Kết quả tại môi trường chỉnh sửa

- PASS: kiểm tra cú pháp transpile 30 file TypeScript/TSX (không phải full typecheck/build).
- PASS: rà soát dấu ngoặc/xung đột Git 88 file C# (kiểm tra tĩnh cơ bản, không phải biên dịch).
- PASS: Python compile cho script kiểm thử.
- BLOCKED: .NET build/test không có lệnh `dotnet`.
- BLOCKED: `npm ci --offline` thiếu gói cache (`zustand`), không truy cập registry npm; `npm run build` lỗi do không có dependencies, chưa xác nhận full typecheck.
- BLOCKED: đã gọi script smoke test nhưng localhost:5000 từ chối kết nối; 0 phép HTTP chạy thành công. Chưa xác nhận đăng nhập hoặc hành vi runtime ở bất kỳ vai trò nào, chưa chạy UI end-to-end. Không coi các checklist là kết quả PASS.

Nhật ký lệnh: `KIEM_THU_THUC_TE.log`. Bản nâng cấp là mã nguồn đã chỉnh, chưa phải bản phát hành đã kiểm chứng đầy đủ trên SQL Server/.NET và trình duyệt thực tế.
