# Contributing

## Set up

Follow [Getting started](README.md#getting-started). Node.js 24 is required.

## Before you open a pull request

```powershell
npm test
npm run typecheck
npm run build
```

CI runs the same three commands.

## Rules

- Keep one instance in mind. Room state, the simulator and the throttles live in memory.
- Schema changes go in a new numbered file in `worker/migrations`. Never edit one that has been applied.
- Anything shown to fans as fact must come from recorded balls. AI output must pass the checks in `worker/src/ai.ts`.
- If you change an endpoint, a table or a WebSocket message, update `README.md` and `ARCHITECTURE.md` in the same pull request.
- Never commit `.env` or real keys. Add new variables to `worker/.env.example` and the README configuration table.
