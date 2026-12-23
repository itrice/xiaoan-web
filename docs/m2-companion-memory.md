# M2 伙伴记忆管理页

- 新增 `/companion/memories`，并加入顶部与移动导航。
- 支持创建待确认记忆、按类别/状态查看、孩子或家长确认、修改、归档和永久删除。
- 修改已确认内容后提示重新确认；删除前要求二次确认。
- 页面沿用家庭会话 API 和当前孩子上下文，不绕过租户隔离。
- 验证：`pnpm test` 37/37、`pnpm check` 0 errors、`pnpm build`、`pnpm check:pwa` 通过。
