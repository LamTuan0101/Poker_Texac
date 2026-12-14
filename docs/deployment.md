# Deploy Render

`render.yaml` cấu hình Web Service:

- build: `npm ci`
- start: `npm start`
- health: `/health`
- runtime: Node.js

Frontend và backend dùng cùng origin nên không hardcode localhost trong production.
