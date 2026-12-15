# Royal Felt Poker

Royal Felt là ứng dụng Texas Hold'em đa người chơi theo thời gian thực, chạy bằng HTML/CSS/JavaScript thuần và Node.js/Socket.IO.

## Tính năng

- Lobby, chọn tên/avatar, tạo và tham gia phòng bằng mã 6 ký tự.
- Mật khẩu phòng, 2–6 ghế, chip ban đầu, blind và thời gian lượt.
- Multiplayer Socket.IO server-authoritative với reconnect token 60 giây.
- Dealer/SB/BB rotation, check/call/raise/all-in, short all-in, side pot, split pot và hoàn cược dư.
- Deck xáo bằng bộ sinh số ngẫu nhiên crypto; bài đối thủ không lộ trước showdown.
- Reconnect trong 60 giây, timeout server, tự bắt đầu hand kế tiếp sau 5 giây và replay sau Game Over.
- 52 lá SVG phục vụ nội bộ, GSAP được phục vụ từ dependency local.
- Giao diện responsive, chat, âm thanh và Bot.

## Cài đặt

Yêu cầu Node.js LTS 20 trở lên.

```powershell
cd D:\New_folder\Poker_Texac
npm ci
npm run generate:cards
npx playwright install chromium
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

`npm test` chạy Node.js unit/integration tests và Playwright với hai browser context. Lần đầu cần cài browser bằng `npx playwright install chromium`.
Các kiểm tra bao gồm hand evaluator, side pot, short all-in, reconnect, timeout, room isolation, một hand qua Socket.IO, tự chuyển hand sau 5 giây và 1.000 ván mô phỏng bảo toàn chip.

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
- Chưa xác minh mọi animation, chiến lược Bot và các tình huống cạnh tranh bằng tải nhiều người.
- Chưa thực hiện deploy thật lên Render.

Tài liệu chi tiết nằm trong `docs/`.