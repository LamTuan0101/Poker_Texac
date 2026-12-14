# Kiến trúc

Frontend là các ES Module trong `public/`; Socket.IO client kết nối cùng origin. Express phục vụ static files và Socket.IO. `RoomManager` quản lý nhiều `Room`; `Room` lưu trạng thái server-authoritative. `HandEvaluator` xác định tay bài mạnh nhất.

Phiên bản đầu lưu trạng thái trong bộ nhớ. Redis có thể được thêm cho nhiều server instance sau này.
