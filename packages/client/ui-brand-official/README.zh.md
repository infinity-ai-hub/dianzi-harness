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

Web 和 Desktop 默认加载本包。桌面端打开设置时默认显示「账号与余额」。可通过系统浏览器登录或注册，查看邮箱与账号余额、刷新余额、充值额度，或重试模型同步。模型列表保存成功后，「模型接入」会显示已同步的模型数量。Web 保留侧栏余额菜单。

选择充值档位或输入自定义整数后自动获取美元待支付金额。网关返回的每个可用支付方式都会显示为独立按钮「支付方式 + 立即支付」，点击后直接创建订单并在浏览器中打开支付页面。订单状态未知时，先核对钱包记录。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现细节——点击展开</summary>

[浏览器插件](src/client/index.ts)注册侧栏和首页插槽。[账户请求](src/client/platform.ts)使用 New API 的用户、日志、充值配置以及 Airwallex 或 Waffo Pancake 支付接口，并按账号缓存已加载的充值选项。桌面端主进程管理网关令牌，将模型密钥直接写入本地 Host 凭据库。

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

- 本地 Web 预览通过浏览器打开网关，无法同步跨站余额。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者的工作上下文——点击展开</summary>

无。

</details>
