# 蜡笔小新桌宠

## 桌宠介绍

<p align="center"><img src="src/renderer/public/character/default/blink.webp" alt="小新眨眼动画" width="220"></p>

蜡笔小新桌宠是一款 Windows 桌面宠物。小新会在桌面上眨眼、陪你聊天，也能帮你记录便签、保存知识和解答截图里的问题。

## 功能说明

| 功能 | 说明 |
| --- | --- |
| 桌宠互动 | 自然眨眼，支持拖动、双击害羞、调整大小、鼠标穿透和托盘显示或隐藏。 |
| 红点与功能浮条 | 鼠标靠近小新时显示红点，悬浮在红点上展开聊天、便利贴、知识仓库、截图问答和菜单。 |
| AI 聊天 | 支持 DeepSeek、Qwen、Kimi、智谱、豆包和自定义兼容接口，聊天时小新会切换思考姿态。 |
| 便利贴 | 可创建多张便签，自动保存，支持颜色、固定、调整大小、重新打开和删除。 |
| 知识仓库 | 可新建、编辑、固定、恢复和删除知识页，支持粘贴表格与图片。 |
| 截图问答 | 在屏幕上框选并预览区域，确认后发送给配置的图片模型。 |
| 窗口陪伴 | 根据 Windows 前台窗口切换小新的陪伴姿态，可在控制台关闭。 |
| 重复文件夹窗口整理 | 默认关闭。开启后，同一路径的资源管理器窗口超过两个时会关闭多余窗口，不删除磁盘文件。 |
| 护眼走动提醒 | 默认每 60 分钟提醒，可设置间隔。小新沿屏幕边缘走动，双击可结束本次提醒。 |
| 桌面控制 | 右键打开春日部控制台，或通过系统托盘调整设置、显示和退出桌宠。 |

## 使用方法

### Windows 下载与安装

支持 Windows 10 和 Windows 11 的 64 位系统。下载后双击安装程序即可使用，无需安装 Node.js。

- [下载 Windows 安装版 1.0.9](https://github.com/alhcrways/lbxn/releases/download/v1.0.9/Shinchan-Pet-1.0.9-Setup.exe)
- [下载 Windows 便携版 1.0.9](https://github.com/alhcrways/lbxn/releases/download/v1.0.9/Shinchan-Pet-1.0.9-Portable.exe)
- [查看历史版本](https://github.com/alhcrways/lbxn/releases)

安装前请先从系统托盘退出旧版桌宠。

### 日常操作

1. 按住小新拖动可调整位置，双击可触发害羞动作。
2. 将鼠标移到小新附近，悬浮在红点上展开功能浮条。
3. 右键小新打开春日部控制台。窗口陪伴、重复文件夹窗口整理和护眼提醒可在这里设置。
4. 使用便利贴或知识仓库记录内容。截图问答会先显示选区预览，确认后才发送。

### 配置 AI 聊天和截图问答

在春日部控制台打开“聊天设置”，选择厂商并填写模型名称和自己的 API Key。使用自定义接口时还需填写接口地址。截图问答需要支持图片输入的模型。

聊天内容和确认发送的截图会传给所选模型服务商。配置和桌宠数据保存在本机。

### 从源码运行

需要 Node.js 18 或更高版本。在终端执行以下命令。

```bash
git clone https://github.com/alhcrways/lbxn.git
cd lbxn
npm install
npm run dev
```

Windows 用户安装依赖后，也可以双击 `开发模式启动.bat`。开发模式保留好友消息入口，安装版和便携版会关闭该功能。

常用命令如下。

```bash
npm run typecheck       # TypeScript 类型检查
npm start               # 构建并启动桌宠
npm run dist:installer  # 生成 Windows 安装版
npm run dist:portable   # 生成 Windows 便携版
npm run dist            # 同时生成安装版和便携版
```

打包文件保存在 `release/`。维护者可通过推送 `v1.0.0` 这类版本标签触发仓库的 GitHub Actions 发布流程。

### 本地数据与素材许可

本地数据默认保存在 `%APPDATA%/shinchan-pet/shinchan-pet-data/`。请勿分享其中的配置文件或 API Key。

项目代码使用 [MIT License](LICENSE)。“蜡笔小新”等角色名称和形象的相关权利归原权利方所有。角色素材不包含在 MIT 代码许可范围内，公开分发或商业使用前请自行确认授权。
