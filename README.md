# Kho vật tư CNTT dùng chung

Máy chủ Node.js 24 dùng SQLite tích hợp, không cần npm install. Mọi tài khoản truy cập cùng tên miền dùng chung kho. Khi cài lần đầu có 11 danh mục, 36 thuộc tính theo danh mục, 6 vị trí, một tài khoản admin và **0 thiết bị**. Không nạp dữ liệu trình duyệt. File Excel kèm theo chỉ dùng để thử trên kho riêng.

## Cách sử dụng

Admin vào Tài khoản để tạo tài khoản riêng cho từng thành viên. Người dùng tra cứu, nhập trực tiếp hoặc nhập Excel, xuất theo mã và xem lịch sử. Mã mới có dạng VT-001 và CPU-0001.

Màn hình tự kiểm tra cập nhật sau khoảng 3 giây khi đang mở, trừ khi đang thao tác trong hộp thoại. Nếu có thay đổi trong lúc nhập, hệ thống từ chối ghi bản cũ. Kiểm tra lại số liệu trước khi thao tác lại. Nếu mất kết nối khi xác nhận, tra lịch sử trước để tránh ghi hai lần.

Dữ liệu nằm trong /var/lib/khocntt/stock.db trên VPS. Dữ liệu nghiệp vụ được lưu trong một bản ghi JSON có số phiên bản, phù hợp cho kho nhỏ. Bảng users lưu tài khoản và mật khẩu đã băm. Máy chủ ghi thời gian, người thao tác và lịch sử, không cung cấp chức năng sửa hoặc xóa giao dịch. Quản trị viên hệ điều hành vẫn có quyền với tệp SQLite. Phiên đăng nhập hết hạn sau 8 giờ hoặc khi khởi động lại dịch vụ.

## Kiểm thử

Chạy `node tests/shared.mjs` từ thư mục gốc với Node.js 24.

## Chạy riêng trên laptop để thử

Dùng PowerShell với Node.js 24, tại thư mục dự án. Đặt mật khẩu riêng tối thiểu 12 ký tự ở lần đầu. Mở http://127.0.0.1:9368/ trên máy này. Kho thử nằm trong thư mục data, tách khỏi VPS.

~~~powershell
$env:ADMIN_PASSWORD = Read-Host 'Mật khẩu khởi tạo admin' -MaskInput
node server.mjs
~~~

