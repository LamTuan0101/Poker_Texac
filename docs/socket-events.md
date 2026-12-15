# Socket events

Client → server:

- `room:create`, `room:join`, `room:leave`
- `room:ready`, `room:start`, `room:addBot`, `room:removeBot`
- `player:fold`, `player:check`, `player:call`, `player:raise`, `player:allIn`, `player:reconnect`
- `chat:send`

Hành động cược có thể kèm `actionId`, `gameId`, `handId` và `stateVersion`; server từ chối phiên bản cũ và loại bỏ action ID đã xử lý.

Server → client:

- `room:updated`, `room:error`
- `game:started`, `game:state`
- `player:turn`, `player:action`
- `player:disconnected`, `player:reconnected`, `chat:message`

`game:state` được phát riêng cho từng socket; không phát broadcast công khai sau khi gắn private cards.
