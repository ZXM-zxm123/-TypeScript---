# -TypeScript---
前端使用 Vue 3 + TypeScript + Canvas 实现跑酷核心：无尽跑动，随机生成障碍物（低栏、高栏、坑）。角色自动向右移动，玩家发出语音指令（通过麦克风），Python 语音识别服务将识别结果通过 WebSocket 发给 Node.js，Node.js 再转发给前端。前端根据指令执行跳跃、滑铲等动作。若动作匹配障碍物类型则成功越过加分，否则扣血或结束。连击系统：连续成功过障碍得分倍率提升。包含计分、最高分本地保存。Python 使用 speech_recognition 或 Vosk 离线识别，支持中英文指令。输出前端、Node.js 中间层、Python 语音服务的完整代码。
