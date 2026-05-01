# 语音跑酷游戏

基于 Vue 3 + TypeScript + Canvas 的跑酷游戏，支持语音指令控制。

## 项目结构

```
parkour-game/
├── frontend/          # Vue 3 前端
├── backend/           # Node.js WebSocket 中间层
└── python_service/     # Python 语音识别服务
```

## 运行步骤

### 1. 启动 Python 语音服务

```bash
cd python_service
pip install -r requirements.txt
# 下载 Vosk 中文模型 (可选)
# wget https://alphacephei.com/vosk/models/vosk-model-small-cn-0.3.zip
# unzip vosk-model-small-cn-0.3.zip
python speech_service.py
```

### 2. 启动 Node.js 中间层

```bash
cd backend
npm install
node server.js
```

### 3. 启动前端

```bash
cd frontend
npm install
npm run dev
```

## 语音指令

| 动作 | 中文指令 | 英文指令 |
|------|---------|---------|
| 跳跃 | 跳、跳跃、跳过 | jump、up、skip |
| 滑铲 | 滑、滑铲、下滑、躲避 | slide、down、crouch |
| 继续 | 跑、继续、前进 | run、go、start |

## 障碍物说明

- **低栏（红色）**：需要跳跃
- **高栏（蓝色）**：需要滑铲
- **坑（深色）**：需要跳跃

## 游戏规则

- 正确匹配动作越过障碍物得分
- 连击越高，得分倍率越高（最高10倍）
- 3条命，错误动作或未躲避扣血
- 最高分本地保存
