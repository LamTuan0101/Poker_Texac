# Deploy Render

`render.yaml` cấu hình Web Service:

- build: `npm ci`
- start: `npm start`
- health: `/health`
- runtime: Node.js

Frontend và backend dùng cùng origin nên không hardcode localhost trong production.

GSAP được phục vụ từ package dependency qua `/vendor/gsap/gsap.min.js`; bài SVG nằm dưới `/assets/cards/`. `/health` trả trạng thái JSON. Kiểm tra local bằng `npm ci`, `npm start` và `Invoke-WebRequest http://localhost:3000/health`. Chưa triển khai lên Render trong task này.
