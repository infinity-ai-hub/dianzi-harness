---
description: "点子开工的侧栏、账户菜单和新会话首页。"
kind: "package-reference"
---

# @deepseek-ai/dsh-client-ui-brand-official

[English](README.md) | 中文

## 概述

点子开工的侧栏、账户菜单和新会话首页。

## 目录

- [使用本包](#use-this-package)
- [理解实现](#understand-the-implementation)
- [进一步探索](#further-exploration)
- [模型体验](#model-experience)
- [已知限制与延期工作](#known-limitations-and-deferred-work)
- [开发备注](#dev-note)

-----

<a id="use-this-package"></a>
## 使用本包

Web 和 Desktop 默认加载本包。悬停或点击侧栏算力余额可登录、注册、充值和查看最近十条消费记录。桌面端在独立的点子网关窗口完成登录、注册和人机验证。

选择充值档位或输入自定义整数，获取美元报价并确认下单。点击「前往支付」后在支付服务商页面完成付款。订单状态未知时，先核对钱包记录。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现细节——点击展开</summary>

[浏览器插件](src/client/index.ts)注册侧栏和首页插槽。[账户请求](src/client/platform.ts)使用 New API 的用户、日志和 Airwallex 接口。桌面端在隔离分区中保存网关会话，主进程只向工作台提供账户及交易数据。

</details>

-----

<a id="further-exploration"></a>
## 进一步探索

当品牌面不够用时阅读以下页面。它们从本包占据的 slot 进入渲染这些 slot 的外壳。

- [ui-sidebar](../ui-sidebar/README.zh.md)——声明 `sidebar.brand.mark` 与 `sidebar.brand.name` 并渲染其回退。
- [ui-conversation](../ui-conversation/README.zh.md)——在首屏声明 `conversation.hero.brand.mark`，以及本包占用的 `conversation.hero.frame` 层。
- [Web 客户端架构](../../../docs/subsystems/web-client.zh.md)——浏览器插件行如何加载并注册 slot。

-----

<a id="model-experience"></a>
## 模型体验

无，因为本包只贡献浏览器呈现；这里没有任何内容进入模型请求。

#### KV Cache 影响

无；本包既不组装也不发送提供方请求。

## 已知限制与延期工作

<a id="known-limitations-and-deferred-work"></a>

- 本地 Web 预览通过浏览器打开网关，无法同步跨站余额。点子网关账户和 Harness 模型凭据相互独立。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者的工作上下文——点击展开</summary>

无。

</details>
