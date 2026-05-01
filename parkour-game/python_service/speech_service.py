import json
import websocket
import threading
import time
import sys
import queue
from collections import deque

try:
    import speech_recognition as sr
    SPEECH_REC_AVAILABLE = True
except ImportError:
    SPEECH_REC_AVAILABLE = False
    print("speech_recognition not available, install with: pip install SpeechRecognition")

try:
    from vosk import Model, KaldiRecognizer
    import pyaudio
    VOSK_AVAILABLE = True
except ImportError:
    VOSK_AVAILABLE = False
    print("Vosk not available, install with: pip install vosk pyaudio")

# Python 服务连接到 Node.js 中间层的 8081 端口
SERVER_URL = "ws://localhost:8081"

# 完整关键词映射（严格匹配）
COMMAND_KEYWORDS = {
    'jump': ['jump', 'jumped', 'jumping', 'up', 'skip', 'skipped', 'skipping',
             '跳', '跳跃', '跳过', '跳起', '跳跃', '跳过去', '跳一下', '跳个'],
    'slide': ['slide', 'slid', 'sliding', 'down', 'crouch', 'crouched', 'crouching',
              'duck', 'ducked', 'ducking',
              '滑', '滑铲', '下滑', '躲避', '蹲下', '蹲', '躲', '往下', '蹲下去', '蹲一下'],
    'run': ['run', 'ran', 'running', 'go', 'goes', 'going', 'start', 'started', 'starting',
            'resume', 'resumed', 'resuming', 'continue', 'continued', 'continuing',
            '跑', '继续', '前进', '开始', '继续跑', '往前走', '继续前进']
}

# 单字快速匹配（高优先级）
SINGLE_WORD_COMMANDS = {
    '跳': 'jump',
    '跃': 'jump',
    '弹': 'jump',
    '起': 'jump',
    '滑': 'slide',
    '蹲': 'slide',
    '下': 'slide',
    '躲': 'slide',
    '跑': 'run',
    'go': 'run',
    'go!': 'run',
}

# 混淆矩阵：常见误识别修正
CONFUSION_MATRIX = {
    'jump': {
        '倒': '跳',
        '到': '跳',
        '道': '跳',
        '刀': '跳',
        '导': '跳',
        '岛': '跳',
        'dow': 'jump',
        'down': None,  # 'down' 实际是 slide 命令
        'to': 'jump',
        'do': 'jump',
    },
    'slide': {
        '花': '滑',
        '化': '滑',
        '华': '滑',
        '画': '滑',
        '话': '滑',
        '夸': '蹲',
        'hua': 'slide',
        'sly': 'slide',
        'sighed': 'slide',
    },
    'run': {
        '然': '跑',
        '染': '跑',
        '冉': '跑',
        'ran': 'run',
        'one': 'run',
        'won': 'run',
    }
}

# 反向混淆修正：识别词 → 真实命令
REVERSE_CONFUSION = {}
for action, confusions in CONFUSION_MATRIX.items():
    for wrong, correct in confusions.items():
        if correct:
            REVERSE_CONFUSION[wrong] = (action, correct)

class EnhancedSpeechService:
    def __init__(self):
        self.ws = None
        self.running = False
        self.recognizer = None
        self.vosk_model = None
        self.vosk_rec = None
        self.command_queue = queue.Queue()
        self.last_command_time = 0
        self.command_debounce = 300
        self.partial_buffer = deque(maxlen=15)
        self.lock = threading.Lock()
        self.last_partial_text = ""
        self.consecutive_partials = 0
        self.MIN_PARTIAL_CONFIRMATIONS = 2  # 连续多次识别才触发

    def apply_confusion_correction(self, text):
        """应用混淆矩阵修正"""
        words = text.lower().strip().split()
        corrected = []
        
        for word in words:
            # 检查是否是混淆词
            if word in REVERSE_CONFUSION:
                action, correct_word = REVERSE_CONFUSION[word]
                corrected.append(correct_word)
            else:
                # 检查单字
                single_char = word[0] if word else ''
                if single_char in REVERSE_CONFUSION:
                    action, correct_word = REVERSE_CONFUSION[single_char]
                    corrected.append(correct_word)
                else:
                    corrected.append(word)
        
        return ' '.join(corrected)

    def strict_keyword_match(self, text):
        """严格关键词匹配（优先）"""
        text = text.lower().strip()
        
        # 1. 首先尝试单字精确匹配
        for word, action in SINGLE_WORD_COMMANDS.items():
            if word in text:
                # 确认周围没有干扰词
                return {'action': action, 'confidence': 0.95, 'source': 'single_word'}
        
        # 2. 完整关键词匹配
        for action, keywords in COMMAND_KEYWORDS.items():
            for keyword in keywords:
                if keyword in text:
                    return {'action': action, 'confidence': 0.85, 'source': 'keyword'}
        
        # 3. 模糊匹配（降低阈值）
        words = set(text.split())
        for action, keywords in COMMAND_KEYWORDS.items():
            for keyword in keywords:
                keyword_parts = set(keyword)
                # 计算交集大小
                intersection = keyword_parts & words
                if len(intersection) / len(keyword_parts) >= 0.6:
                    return {'action': action, 'confidence': 0.7, 'source': 'fuzzy'}
        
        return None

    def process_with_correction(self, text, is_partial):
        """完整处理流程：修正 → 匹配 → 过滤"""
        # 1. 应用混淆修正
        corrected_text = self.apply_confusion_correction(text)
        
        # 2. 严格匹配
        match = self.strict_keyword_match(corrected_text)
        
        # 3. 如果无匹配，尝试修正前的原始文本
        if not match:
            match = self.strict_keyword_match(text)
        
        if match:
            return {
                'found': True,
                'action': match['action'],
                'original_text': text,
                'corrected_text': corrected_text,
                'confidence': match['confidence'],
                'source': match['source']
            }
        
        return {'found': False}

    def init_vosk(self, model_path="vosk-model-small-cn-0.3"):
        if not VOSK_AVAILABLE:
            return False
        try:
            self.vosk_model = Model(model_path)
            self.vosk_rec = KaldiRecognizer(self.vosk_model, 16000)
            self.vosk_rec.SetWords(True)
            return True
        except Exception as e:
            print(f"Failed to load Vosk model: {e}")
            print("Download model from: https://alphacephei.com/vosk/models")
            return False

    def listen_vosk_enhanced(self):
        if not VOSK_AVAILABLE:
            return

        p = pyaudio.PyAudio()
        stream = p.open(format=pyaudio.paInt16, channels=1, rate=16000, 
                       input=True, frames_per_buffer=1024)

        print("Listening (Enhanced Vosk)...")
        print("Supported commands (single words): " + ', '.join(SINGLE_WORD_COMMANDS.keys()))

        try:
            while self.running:
                data = stream.read(512, exception_on_overflow=False)
                
                if self.vosk_rec.AcceptWaveform(data):
                    result = json.loads(self.vosk_rec.Result())
                    text = result.get('text', '').strip()
                    
                    if text:
                        self._process_and_send_enhanced(text, is_final=True)
                else:
                    partial = json.loads(self.vosk_rec.PartialResult())
                    partial_text = partial.get('partial', '').strip()
                    
                    if partial_text:
                        with self.lock:
                            self.partial_buffer.append(partial_text)
                        
                        # 连续多次识别到相同或相似内容才触发
                        if self.last_partial_text and partial_text:
                            # 检查文本相似度
                            similarity = self._text_overlap(self.last_partial_text, partial_text)
                            if similarity > 0.6:
                                self.consecutive_partials += 1
                            else:
                                self.consecutive_partials = 0
                        self.last_partial_text = partial_text
                        
                        if self.consecutive_partials >= self.MIN_PARTIAL_CONFIRMATIONS:
                            self._process_and_send_enhanced(partial_text, is_final=False)
                            self.consecutive_partials = 0
                            
        except Exception as e:
            print(f"Vosk error: {e}")
        finally:
            stream.stop_stream()
            stream.close()
            p.terminate()

    def _text_overlap(self, text1, text2):
        """简单文本重叠度计算"""
        set1 = set(text1)
        set2 = set(text2)
        if not set1 or not set2:
            return 0
        return len(set1 & set2) / min(len(set1), len(set2))

    def _process_and_send_enhanced(self, text, is_final=False):
        """增强处理流程"""
        current_time = int(time.time() * 1000)
        
        with self.lock:
            if current_time - self.last_command_time < self.command_debounce:
                return
                
            result = self.process_with_correction(text, is_partial=not is_final)
            
            if result['found']:
                # 高置信度直接触发
                if result['confidence'] >= 0.7:
                    self.last_command_time = current_time
                    self.send_command(
                        result['action'], 
                        result['original_text'], 
                        result['corrected_text'],
                        confidence=result['confidence'],
                        source=result['source'],
                        is_final=is_final
                    )
                    return True
                
        return False

    def send_command(self, action, original_text, corrected_text="", 
                     confidence=1.0, source="unknown", is_final=True):
        message = {
            'type': 'command',
            'action': action,
            'text': original_text,
            'corrected_text': corrected_text if corrected_text != original_text else "",
            'confidence': confidence,
            'source': source,
            'timestamp': int(time.time() * 1000),
            'is_final': is_final,
            'requires_confirmation': confidence < 0.85  # 低置信度需要确认
        }
        if self.ws and self.ws.connected:
            try:
                self.ws.send(json.dumps(message))
                if is_final:
                    print(f"[{source}, {confidence:.0%}] Command: {action} (orig: {original_text}, corrected: {corrected_text})")
                else:
                    print(f"[QUICK, {source}] Command: {action} (from: {original_text})")
            except Exception as e:
                print(f"Failed to send command: {e}")

    def connect(self):
        while self.running:
            try:
                self.ws = websocket.WebSocketApp(
                    SERVER_URL,
                    on_open=self.on_open,
                    on_message=self.on_message,
                    on_error=self.on_error,
                    on_close=self.on_close
                )
                threading.Thread(target=self.ws.run_forever, daemon=True).start()
                break
            except Exception as e:
                print(f"Connection failed: {e}, retrying in 2s...")
                time.sleep(2)

    def on_open(self, ws):
        print("Connected to Node.js server")

    def on_message(self, ws, message):
        try:
            data = json.loads(message)
            if data.get('type') == 'status':
                print(f"Server status: {data}")
            elif data.get('type') == 'confirm_override':
                # 前端手动确认的命令
                self.send_command(
                    data.get('action'),
                    data.get('text', ''),
                    'user_confirmed',
                    confidence=1.0,
                    source='user_override'
                )
        except:
            pass

    def on_error(self, ws, error):
        print(f"WebSocket error: {error}")

    def on_close(self, ws, close_status_code, close_msg):
        print("Disconnected from server, reconnecting...")
        if self.running:
            time.sleep(2)
            self.connect()

    def start_listening(self, mode='vosk'):
        self.running = True

        if mode == 'vosk' and VOSK_AVAILABLE:
            self.init_vosk()
            threading.Thread(target=self.listen_vosk_enhanced, daemon=True).start()
        else:
            if VOSK_AVAILABLE:
                self.init_vosk()
                threading.Thread(target=self.listen_vosk_enhanced, daemon=True).start()
            else:
                print("No enhanced speech recognition available! Please install Vosk.")
                return

        print(f"Enhanced speech service started")

    def stop(self):
        self.running = False
        if self.ws:
            self.ws.close()

def main():
    mode = 'vosk'
    if len(sys.argv) > 1:
        mode = sys.argv[1]

    service = EnhancedSpeechService()
    service.connect()
    service.start_listening(mode)

    try:
        while service.running:
            time.sleep(0.1)
    except KeyboardInterrupt:
        print("\nStopping...")
        service.stop()

if __name__ == "__main__":
    main()
