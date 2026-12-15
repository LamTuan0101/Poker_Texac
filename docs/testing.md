# Kiểm thử

Thiết lập một lần:

```powershell
npm ci
npx playwright install chromium
```

Chạy toàn bộ suite bằng `npm test`. Node.js Test Runner thực thi các bài unit, tích hợp Socket.IO và Playwright. Browser test khởi chạy ứng dụng và dùng hai browser context độc lập.

Phạm vi kiểm thử có 1.000 ván mô phỏng, side pot/split pot, private cards, reconnect, timeout, auto-next-hand, asset paths và console error. Render thật và stress test nhiều phiên đồng thời chưa được chạy.
