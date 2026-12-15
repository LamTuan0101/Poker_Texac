# Luật chơi

Server xào bài bằng crypto RNG và chia pre-flop, flop, turn và river. Người chơi có thể fold, check, call, raise hoặc all-in. Bài riêng chỉ gửi cho chủ bài đến showdown. `HandEvaluator` chọn tổ hợp 5 lá mạnh nhất từ tối đa 7 lá, hỗ trợ kicker và sảnh A2345.

Đóng góp được cộng dồn để tạo main/side pot; cược dư không được đối ứng được hoàn lại. Mỗi pot được trao riêng cho người chơi đủ điều kiện. Chip lẻ chia theo thứ tự ghế bắt đầu bên trái Dealer. Khi chỉ còn một người chơi chưa fold, pot được quyết toán mà không mở board.
