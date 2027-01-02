# 蜡笔小新桌宠

## 桌宠介绍

<p align="center"><img src="src/renderer/public/character/default/blink.webp" width="150" alt="小新眨眼动画"></p>

小新陪伴你工作和学习，提供桌面交互、便利贴和知识管理。

## 功能说明

| 功能 | 说明 |
| --- | --- |
| 好友通信 | 好友申请、文字消息、未读提醒和离线同步 |
| 桌宠交互 | 拖动、点击、悬浮功能浮条和春日部控制台 |
| 聊天 | 配置模型后与小新对话，支持聊天历史 |
| 便利贴 | 新建、编辑、固定和管理便签 |
| 知识仓库 | 保存、编辑和管理知识页 |
| 截图问答 | 选择屏幕区域后确认分析 |
| 窗口陪伴 | 随前台窗口切换姿态 |
| 文件夹整理 | 自动处理重复资源管理器窗口，默认关闭 |
| 提醒与计时 | 护眼走动、定时提醒、计时器和口语练习 |
| 选文工具 | 选文问答、翻译和保存阅读记录 |
| 活动记录 | 查看本机活动统计 |
| 天气 | 查询天气并设置天气提醒 |
| 手机连接 | 在局域网访问桌宠聊天 |

## 使用方法

从 [Windows 安装版](https://github.com/alhcrways/lbxn/releases/latest/download/Shinchan-Pet-1.0.13-Setup.exe) 或 [便携版](https://github.com/alhcrways/lbxn/releases/latest/download/Shinchan-Pet-1.0.13-Portable.exe) 下载。历史版本见 [Releases](https://github.com/alhcrways/lbxn/releases)。

右键桌宠打开控制台，悬浮红点显示功能浮条。聊天和截图问答需要先在聊天设置中配置模型。

从源码运行需要 Node.js 20 或更新版本。在项目目录执行

    npm ci
    npm start

Windows 打包使用 npm run dist。个人数据保存在系统用户数据目录。


好友通信需要双方连接同一个服务。运行 npm run social:server 可启动本机服务，详细说明见 [好友通信](docs/SOCIAL.md)。
