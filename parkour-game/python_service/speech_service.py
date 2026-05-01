import json
import websocket
import threading
import time
import sys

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

SERVER_URL = "ws://localhost:8081"
PYTHON_PORT = 8081

COMMAND_KEYWORDS = {
    'jump': ['jump', 'up', 'skip', '跳', '跳跃', '跳过'],
    'slide': ['slide', 'down', 'crouch', '滑', '滑铲', '下滑', '躲避'],
    'run': ['run', 'go', 'start', 'resume', '跑', '继续', '前进']
}

class SpeechService:
    def __init__(self):
        self.ws = None
        self.running = False
        self.recognizer = None
        self.vosk_model = None
        self.vosk_rec = None

    def normalize_command(self, text):
        text = text.lower().strip()
        for action, keywords in COMMAND_KEYWORDS.items():
            for keyword in keywords:
                if keyword in text:
                    return action
        return None

    def init_speech_recognition(self):
        if not SPEECH_REC_AVAILABLE:
            return False
        self.recognizer = sr.Recognizer()
        self.recognizer.dynamic_energy_threshold = True
        self.recognizer.energy_threshold = 300
        return True

    def init_vosk(self, model_path="vosk-model-small-cn-0.3"):
        if not VOSK_AVAILABLE:
            return False
        try:
            self.vosk_model = Model(model_path)
            self.vosk_rec = KaldiRecognizer(self.vosk_model, 16000)
            return True
        except Exception as e:
            print(f"Failed to load Vosk model: {e}")
            print("Download model from: https://alphacephei.com/vosk/models")
            return False

    def listen_speech_recognition(self, mic_index=None):
        if not self.recognizer:
            return

        with sr.Microphone(device_index=mic_index) as source:
            print("Listening (speech_recognition)...")
            try:
                audio = self.recognizer.listen(source, timeout=5, phrase_time_limit=3)
                text = self.recognizer.recognize_google(audio, language='zh-CN')
                command = self.normalize_command(text)
                if command:
                    self.send_command(command, text)
            except sr.WaitTimeoutError:
                pass
            except sr.UnknownValueError:
                pass
            except Exception as e:
                print(f"Speech recognition error: {e}")

    def listen_vosk(self):
        if not VOSK_AVAILABLE:
            return

        p = pyaudio.PyAudio()
        stream = p.open(format=pyaudio.paInt16, channels=1, rate=16000, input=True, frames_per_buffer=4096)

        print("Listening (Vosk)...")

        try:
            while self.running:
                data = stream.read(4096, exception_on_overflow=False)
                if self.vosk_rec.AcceptWaveform(data):
                    result = json.loads(self.vosk_rec.Result())
                    text = result.get('text', '').strip()
                    if text:
                        command = self.normalize_command(text)
                        if command:
                            self.send_command(command, text)
                        elif text:
                            print(f"Recognized: {text}, no matching command")
        except Exception as e:
            print(f"Vosk error: {e}")
        finally:
            stream.stop_stream()
            stream.close()
            p.terminate()

    def send_command(self, command, original_text=""):
        message = {
            'type': 'command',
            'action': command,
            'text': original_text,
            'timestamp': int(time.time() * 1000)
        }
        if self.ws and self.ws.connected:
            try:
                self.ws.send(json.dumps(message))
                print(f"Command sent: {command} (from: {original_text})")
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
                print(f"Connection failed: {e}, retrying in 3s...")
                time.sleep(3)

    def on_open(self, ws):
        print("Connected to Node.js server")

    def on_message(self, ws, message):
        try:
            data = json.loads(message)
            if data.get('type') == 'status':
                print(f"Server status: {data}")
        except:
            pass

    def on_error(self, ws, error):
        print(f"WebSocket error: {error}")

    def on_close(self, ws, close_status_code, close_msg):
        print("Disconnected from server, reconnecting...")
        if self.running:
            time.sleep(3)
            self.connect()

    def start_listening(self, mode='auto'):
        self.running = True

        if mode == 'vosk' and VOSK_AVAILABLE:
            self.init_vosk()
            threading.Thread(target=self.listen_vosk, daemon=True).start()
        elif mode == 'speech_rec' and SPEECH_REC_AVAILABLE:
            self.init_speech_recognition()
            threading.Thread(target=self._continuous_listen_sr, daemon=True).start()
        else:
            if SPEECH_REC_AVAILABLE:
                self.init_speech_recognition()
                threading.Thread(target=self._continuous_listen_sr, daemon=True).start()
            elif VOSK_AVAILABLE:
                self.init_vosk()
                threading.Thread(target=self.listen_vosk, daemon=True).start()
            else:
                print("No speech recognition available!")
                return

        print(f"Speech service started in {mode} mode")

    def _continuous_listen_sr(self):
        while self.running and SPEECH_REC_AVAILABLE:
            try:
                self.listen_speech_recognition()
            except Exception as e:
                print(f"Continuous listen error: {e}")
            time.sleep(0.1)

    def stop(self):
        self.running = False
        if self.ws:
            self.ws.close()

def main():
    mode = 'auto'
    if len(sys.argv) > 1:
        mode = sys.argv[1]

    service = SpeechService()
    service.connect()
    service.start_listening(mode)

    try:
        while service.running:
            time.sleep(1)
    except KeyboardInterrupt:
        print("\nStopping...")
        service.stop()

if __name__ == "__main__":
    main()
