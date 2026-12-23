# M1 平台管理台实现说明

> 日期：2026-12-19  
> 上游：[产品开发指导](../../../xiaoan/docs/PRODUCT_DEVELOPMENT_GUIDE.md)、[管理员与家庭接入手册](../../../xiaoan/docs/operations/admin-and-family-onboarding.md)  
> 入口：`/admin`

## 1. 交付内容

`/admin` 提供平台管理员的最小运营工作区：

- 家庭接入：列表、详情、配额、停用/恢复、孩子与家长账号概况、设备吊销；
- 邀请码：创建、一次显示明文、复制、吊销和列表；
- 公共题库：创建草稿、版本/发布、下架和筛选；
- 功能开关：`companion` 与 `legacy_eink_compat`；
- 平台审计：查询平台操作记录。

页面明确不展示聊天、作答正文或设备令牌，也不提供关闭核心学习、认证和未成年人安全策略的入口。

## 2. 会话隔离

- 平台管理员令牌独立保存在 `sessionStorage` 的 `xiaoan.platform-session.v1`；
- 管理台只使用 `X-Platform-Session`，不会发送家庭 `X-Family-Session`；
- `/admin` 不进入家庭鉴权布局，也不显示家庭导航；
- 遇到 401 立即清理平台会话并返回管理员登录区。

## 3. 实现文件

| 文件 | 职责 |
|---|---|
| `src/lib/admin-session.ts` | 平台管理员的独立会话存储 |
| `src/lib/admin-api.ts` | 管理员 API 客户端与类型 |
| `src/routes/admin/+page.svelte` | 管理台页面与操作流 |
| `src/routes/+layout.svelte` | 在 `/admin` 绕过家庭鉴权与家庭壳层 |
| `test/admin-console.test.ts` | 会话隔离、API 请求头和入口边界测试 |

## 4. 验证

```text
pnpm check
pnpm test
pnpm build
```

结果要求：类型检查 0 errors；仓库已有 7 条可访问性/兼容性 warning 不属于本轮；41 项测试通过；静态构建成功。

## 5. 回滚

回滚 Web 部署即可撤销管理台入口，后端管理员 API 与数据保留，不影响家庭端和学习链路。平台管理员令牌只在会话存储中，关闭页面后不长期保留。
