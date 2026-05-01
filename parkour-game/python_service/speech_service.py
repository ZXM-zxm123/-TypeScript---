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

COMMAND_KEYWORDS = {
    'jump': ['jump', 'up', 'skip', '跳', '跳跃', '跳过'],
    'slide': ['slide', 'down', 'crouch', '滑', '滑铲', '下滑', '躲避', '蹲'],
    'run': ['run', 'go', 'start', 'resume', '跑', '继续', '前进']
}

# 单字快速匹配
SINGLE_WORD_COMMANDS = {
    '跳': 'jump',
    '跃': 'jump',
    '滑': 'slide',
    '蹲': 'slide',
    '下': 'slide',
    '跑': 'run',
    'go': 'run',
}

class LowLatencySpeechService:
    def __init__(self):
        self.ws = None
        self.running = False
        self.recognizer = None
        self.vosk_model = None
        self.vosk_rec = None
        self.command_queue = queue.Queue()
        self.last_command_time = 0
        self.command_debounce = 300  # 防抖时间（毫秒）
        self.partial_buffer = deque(maxlen=10)  # 缓存部分结果
        self.lock = threading.Lock()

    def check_single_word_command(self, text):
        """快速单字匹配，极低延迟"""
        text = text.lower().strip()
        for word, action in SINGLE_WORD_COMMANDS.items():
            if word in text:
                return action
        return None

    def normalize_command(self, text):
        """完整关键词匹配"""
        text = text.lower().strip()
        for action, keywords in COMMAND_KEYWORDS.items():
            for keyword in keywords:
                if keyword in text:
                    return action
        return None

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

    def listen_vosk_low_latency(self):
        if not VOSK_AVAILABLE:
            return

        p = pyaudio.PyAudio()
        # 使用更小的缓冲区，2048 = 128ms 延迟（16kHz）
        stream = p.open(format=pyaudio.paInt16, channels=1, rate=16000, 
                       input=True, frames_per_buffer=2048)

        print("Listening (Vosk Low Latency)...")
        print("Supported single-words: " + ', '.join(SINGLE_WORD_COMMANDS.keys()))

        try:
            while self.running:
                # 更小的读取块，更快响应
                data = stream.read(1024, exception_on_overflow=False)
                
                if self.vosk_rec.AcceptWaveform(data):
                    result = json.loads(self.vosk_rec.Result())
                    text = result.get('text', '').strip()
                    
                    if text:
                        self._process_and_send(text, is_final=True)
                else:
                    # 处理部分结果，实现快速响应
                    partial = json.loads(self.vosk_rec.PartialResult())
                    partial_text = partial.get('partial', '').strip()
                    
                    if partial_text:
                        # 缓存部分结果
                        with self.lock:
                            self.partial_buffer.append(partial_text)
                        
                        # 单字快速匹配
                        single_cmd = self.check_single_word_command(partial_text)
                        if single_cmd:
                            self._process_and_send(partial_text, is_final=False, 
                                                 quick_command=single_cmd)
                            
        except Exception as e:
            print(f"Vosk error: {e}")
        finally:
            stream.stop_stream()
            stream.close()
            p.terminate()

    def _process_and_send(self, text, is_final=False, quick_command=None):
        """处理并发送命令，包含防抖机制"""
        current_time = int(time.time() * 1000)
        
        with self.lock:
            if current_time - self.last_command_time < self.command_debounce:
                return
                
            # 优先使用快速匹配的单字指令
            command = quick_command or self.normalize_command(text)
            
            if command:
                self.last_command_time = current_time
                self.send_command(command, text, is_final=is_final)
                return True
                
        return False

    def send_command(self, command, original_text="", is_final=True):
        message = {
            'type': 'command',
            'action': command,
            'text': original_text,
            'timestamp': int(time.time() * 1000),
            'is_final': is_final,
            'is_quick': not is_final
        }
        if self.ws and self.ws.connected:
            try:
                self.ws.send(json.dumps(message))
                if is_final:
                    print(f"Command sent: {command} (from: {original_text})")
                else:
                    print(f"Quick command: {command} (partial: {original_text})")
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
            elif data.get('type') == 'debouce_adjust':
                self.command_debounce = data.get('time', 300)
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
            threading.Thread(target=self.listen_vosk_low_latency, daemon=True).start()
        else:
            if VOSK_AVAILABLE:
                self.init_vosk()
                threading.Thread(target=self.listen_vosk_low_latency, daemon=True).start()
            else:
                print("No low-latency speech recognition available! Please install Vosk.")
                return

        print(f"Speech service started in low-latency mode")

    def stop(self):
        self.running = False
        if self.ws:
            self.ws.close()

def main():
    mode = 'vosk'
    if len(sys.argv) > 1:
        mode = sys.argv[1]

    service = LowLatencySpeechService()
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
