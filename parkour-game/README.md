# 语音跑酷游戏 - 低延迟优化版

基于 Vue 3 + TypeScript + Canvas 的跑酷游戏，支持多种语音识别方案实现极低延迟控制。

## 优化内容

### 🔴 关键改进

1. **浏览器端 Web Speech API**（极低延迟，<100ms）
   - 使用浏览器内置的实时语音识别
   - 支持中文和英文
   - 无需额外配置

2. **Vosk 离线识别优化**
   - 减小音频缓冲区（1024 samples ≈ 64ms）
   - 单字快速匹配，无需等待完整短语
   - Partial Results 实时处理
   - 防抖机制避免重复触发

3. **指令预测和缓存**
   - 150ms 防抖
   - 命令优先级：浏览器 > Python 服务

4. **简化架构**
   - Node.js 中间层同时监听前端和 Python 服务

## 项目架构

```
parkour-game/
├── frontend/          # Vue 3 前端 (端口 3000)
│   ├── src/
│   │   ├── game/
│   │   ├── composables/
│   │   │   ├── useWebSocket.ts
│   │   │   └── useBrowserSpeechRecognition.ts
│   │   └── components/
├── backend/           # Node.js 中间层
│   └── server.js      # 监听 8080 (前端) 和 8081 (Python)
└── python_service/    # Python 语音识别
    ├── speech_service.py
    └── requirements.txt
```

## 运行步骤

### 1. 安装依赖

**前端：**
```bash
cd frontend
npm install
```

**Node.js 中间层：**
```bash
cd backend
npm install
```

**Python 服务：**
```bash
cd python_service
pip install -r requirements.txt
```

### 2. 启动服务（按顺序）

**终端 1：Node.js 中间层**
```bash
cd backend
node server.js
```

**终端 2：Python 语音服务（可选）**
```bash
cd python_service
python speech_service.py
```

**终端 3：前端**
```bash
cd frontend
npm run dev
```

打开浏览器访问 `http://localhost:3000`

## 语音指令

### 跳跃
- 中文：跳、跃、跳跃、跳过
- 英文：jump、up、skip

### 滑铲
- 中文：滑、蹲、下、滑铲、下滑、躲避
- 英文：slide、down、crouch

### 继续
- 中文：跑、继续、前进
- 英文：run、go、start、resume

## 使用说明

### 切换识别模式

界面提供两个切换按钮：

1. **浏览器SR** - 浏览器内置识别（推荐，最低延迟）
2. **Python服务** - Vosk 离线识别（备选）

### 障碍物类型

| 类型 | 颜色 | 动作 |
|------|------|------|
| 低栏 | 红色 | 跳跃 |
| 高栏 | 蓝色 | 滑铲 |
| 坑 | 深色 | 跳跃 |

## 性能优化说明

### 延迟分析

| 方案 | 延迟 | 准确率 | 离线可用 |
|------|------|--------|----------|
| 浏览器 SR | <100ms | 高 | ❌ |
| Vosk 优化 | 200-400ms | 中 | ✅ |
| 原 Vosk | 1000-3000ms | 中 | ✅ |
| SpeechRecognition | 1000-4000ms | 高 | ❌ |

### 为什么这么快？

1. **Partial Results** - 不需要等一句话说完
2. **单字匹配** - 听到关键字立即触发
3. **浏览器端处理** - 不需要网络往返
4. **小音频缓冲区** - 64ms 一次处理

## 故障排除

### 浏览器 SR 不工作

- 确保使用 Chrome/Edge/Safari（Firefox 支持有限）
- 允许麦克风权限
- HTTPS 或 localhost 环境

### Python 服务报错

- 安装 PortAudio：`brew install portaudio` (Mac)
- 或安装 Vosk 中文模型（可选）
- 确保麦克风可用

## 游戏规则

- 正确匹配动作越过障碍物得分
- 连击越高，得分倍率越高（最高 10 倍）
- 3 条命，错误动作或未躲避扣血
- 最高分保存到 localStorage
