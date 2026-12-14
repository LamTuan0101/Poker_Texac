# Royal Felt Poker

Royal Felt là ứng dụng Texas Hold'em đa người chơi theo thời gian thực, chạy bằng HTML/CSS/JavaScript thuần và Node.js/Socket.IO.

## Tính năng

- Lobby, chọn tên/avatar, tạo và tham gia phòng bằng mã 6 ký tự.
- Mật khẩu phòng, 2–6 ghế, chip ban đầu, blind và thời gian lượt.
- Multiplayer Socket.IO server-authoritative với reconnect token 60 giây.
- Deck 52 lá, hand evaluator, betting, pot và bot.
- Giao diện casino responsive, SVG bài/chip, GSAP, âm thanh và chat.

## Cài đặt

Yêu cầu Node.js LTS 20 trở lên.

```powershell
cd D:\New_folder\Poker_Texac
npm ci
npm run generate:cards
npm start
```

Mở `http://localhost:3000`.

## Multiplayer trên mạng Wi-Fi

1. Chạy `npm start`.
2. Xem địa chỉ IPv4 bằng `ipconfig`.
3. Người chơi khác mở `http://<địa-chỉ-ip>:3000`.
4. Chủ phòng tạo phòng và gửi mã hoặc link `?room=MÃ`.

## Kiểm thử

```powershell
npm test
```

Test kiểm tra deck 52 lá, hạng bài, sảnh A2345, turn và kết nối hai socket client.

## GitHub và Render

```powershell
git add .
git commit -m "Hoàn thiện Royal Felt Poker"
git push origin main
```

Trên Render dùng build `npm ci`, start `npm start`, health `/health`, runtime Node.js 20+.

## Hạn chế

- Phiên bản đầu lưu phòng trong bộ nhớ; restart server làm mất trạng thái.
- Chế độ nhiều server instance cần Redis adapter và state store.
- Mật khẩu phòng lưu trong bộ nhớ để bảo vệ cơ bản, không phải tài khoản.

Tài liệu chi tiết nằm trong `docs/`.