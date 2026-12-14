# Socket events

Client → server:

- `room:create`, `room:join`, `room:leave`
- `room:ready`, `room:start`, `room:addBot`, `room:removeBot`
- `player:fold`, `player:check`, `player:call`, `player:raise`, `player:allIn`, `player:reconnect`
- `chat:send`

Server → client:

- `room:updated`, `room:error`
- `game:started`, `game:state`
- `player:turn`, `player:action`
- `player:disconnected`, `player:reconnected`, `chat:message`
