# M1 新前端实施说明

> 日期：2026-12-25
>
> 上游：`xiaoan` 产品开发指导 v9.3、ADR-0002、ADR-0009、ADR-0010、ADR-0014、ADR-0015、M1 架构与语言听写设计

## 2026-12-25 英语自动听写等待时间

- 家长端 `/parent/english` 的现有“听写设置”页签新增局部“英语自动等待时间”设置区：数字输入、5/10/15 秒快捷值、当前保存值、校验、保存反馈，并明确“仅对当前孩子生效，不影响语文和其他孩子”。
- 默认 10 秒，只接受 3–60 的整数秒；通过 `GET/PUT /api/vocab/settings` 的 `englishAutoWaitSeconds` 读写，保存等待时间不会覆盖尚未保存的听写计划输入。
- `SubjectDictation` 在开始下一场英语听写时重新读取当前孩子设置；读取失败保留最近有效值并回退 10 秒，不阻断听写。一场听写开始后不中途变速；与已合入的暂停/恢复和核对后自动前进兼容，暂停时冻结剩余等待并从原位置继续。
- 英语自动播放使用当前孩子的固定等待；两遍朗读之间的 2 秒短间隔、手动播放和语文按词条长度计算的等待保持不变。
- 验证：`pnpm test` 59/59，新增等待解析/边界/语文不受影响和页面契约测试，并保留暂停/恢复及核对后自动前进回归；`pnpm check` 0 errors（7 个既有 warnings）；`pnpm build`、`pnpm check:pwa` 和 `git diff --check` 通过。

## 2026-12-18 基线交付

- 接入后端真实家庭认证：登录、邀请注册、家庭上下文和当前孩子切换；
- 统一英语单词听写与语文词语听写界面，原 `/chinese`、`/english` 路由保留并渲染同一组件；
- 新增 `/practice` 学习会话页，对接真实 `/api/learning/v2/sessions`、事件与不透明音频授权，支持数学、英语和语文入口；
- PWA 不拦截 `/api/` 和 `/vocab-audio/`，退出、401 和孩子切换时清理私有缓存及学习会话 ID；
- 增加家庭会话头、401 处理、学习会话恢复键和 Service Worker 边界测试。

## 复用与调整

- 保留：原有语文/英语听写播放、核对、提交和退出逻辑，家长词书/计划页面，题库和教材接口；
- 调整：把两份重复听写页面抽为 `SubjectDictation.svelte`，由学科配置驱动；
- 新接：`/api/auth/login`、`/api/auth/register`、`/api/auth/logout`、`/api/family`、`/api/family/current-student`；
- 新接学习会话：`/api/learning/v2/sessions`、`/sessions/{id}`、`/events`、`/audio/{audioId}`；
- 旧 `xiaoan-backend/public` 不参与新前端。

## 安全边界

- 家庭 token 存在当前页会话存储与内存中，不写入长期 localStorage；
- 所有业务 API 统一附加 `X-Family-Session`；匿名请求不带该头；
- 401 会触发会话失效处理；退出、切换孩子和会话失效清空学习会话 ID 与私有 PWA 缓存；
- 前端不计算掌握状态或独立完成，只提交原始动作并展示后端返回的 `allowedActions`、任务与反馈。

## 2026-12-18 基线验证

- `pnpm check`：0 errors，7 个既有可访问性/兼容性 warnings；
- `pnpm test`：34/34 通过；
- `pnpm build`：生产客户端与服务端静态构建成功；
- `pnpm check:pwa`：manifest、图标与 Service Worker 检查通过。

## 尚未完成

- 图片型数学题的浏览器展示仍依赖后续后端页面/媒体能力；当前不伪造成功页；
- 慢速音频未生成，前端只使用后端允许的 normal 音频；
- 邀请码创建、平台后台和完整家庭管理不在本轮；
- 尚未连接真实后端做浏览器端 E2E，真机/移动端安装与离线体验仍需后续验收；
- 既有 7 个 Svelte 警告属于旧组件/页面，未在本轮做无关的大范围格式化或组件重写。
