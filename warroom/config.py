import os
import json
from pathlib import Path
from dotenv import load_dotenv

ROOT = Path(__file__).parent.parent
load_dotenv(ROOT / '.env')

GOOGLE_API_KEY = os.getenv('GOOGLE_API_KEY', '')
ELEVENLABS_API_KEY = os.getenv('ELEVENLABS_API_KEY', '')
DEEPGRAM_API_KEY = os.getenv('DEEPGRAM_API_KEY', '')
CARTESIA_API_KEY = os.getenv('CARTESIA_API_KEY', '')
GROQ_API_KEY = os.getenv('GROQ_API_KEY', '')
WARROOM_PORT = int(os.getenv('WARROOM_PORT', '7860'))
WARROOM_MODE = os.getenv('WARROOM_MODE', 'live')  # 'live' or 'legacy'

VOICES_FILE = Path(__file__).parent / 'voices.json'
with open(VOICES_FILE) as f:
    VOICES = json.load(f)

DEFAULT_PERSONA = 'tyrion'
MAX_CONTEXT_TURNS = 10
MAX_RESPONSE_TOKENS = 300
