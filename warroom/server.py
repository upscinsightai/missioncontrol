"""
ClaudeClaw War Room — WebSocket server for multi-persona voice council.
Supports Gemini Live (primary) and text-based fallback.
"""
import asyncio
import json
import base64
from pathlib import Path
from loguru import logger

try:
    import websockets
    from websockets.server import WebSocketServerProtocol
except ImportError:
    logger.error("websockets not installed. Run: pip install -r warroom/requirements.txt")
    raise

from config import GOOGLE_API_KEY, WARROOM_PORT, VOICES
from personas import get_persona_prompt, get_persona_name, all_personas
from router import route_message
from agent_bridge import call_agent

# Connected clients
clients: set = set()
conversation_history: list = []

async def generate_response(persona_id: str, user_text: str) -> str:
    """Generate a response from a persona using available LLM."""
    # Try Gemini first
    if GOOGLE_API_KEY:
        try:
            import google.generativeai as genai
            genai.configure(api_key=GOOGLE_API_KEY)
            model = genai.GenerativeModel(
                'gemini-1.5-flash',
                system_instruction=get_persona_prompt(persona_id),
            )
            response = model.generate_content(user_text)
            return response.text or '[No response]'
        except Exception as e:
            logger.warning(f"Gemini response failed: {e}")

    # Fallback: call the Node.js agent bridge
    return await call_agent('main', f"[As {get_persona_name(persona_id)}]: {user_text}", quick=True)

async def broadcast(message: dict) -> None:
    if not clients:
        return
    data = json.dumps(message)
    await asyncio.gather(*[c.send(data) for c in clients], return_exceptions=True)

async def handle_client(websocket: 'WebSocketServerProtocol') -> None:
    clients.add(websocket)
    remote = websocket.remote_address
    logger.info(f"War Room client connected: {remote}")

    try:
        await websocket.send(json.dumps({
            'type': 'welcome',
            'personas': all_personas(),
            'message': 'Welcome to the War Room. The council awaits your questions.',
        }))

        async for raw_msg in websocket:
            try:
                msg = json.loads(raw_msg)
            except json.JSONDecodeError:
                continue

            msg_type = msg.get('type', '')

            if msg_type == 'text':
                user_text = msg.get('text', '').strip()
                persona_id = msg.get('persona', 'tyrion')
                if not user_text:
                    continue

                route = route_message(user_text, persona_id)

                if route['mode'] in ('single', 'pinned', 'prefix'):
                    active_persona = route.get('persona', persona_id)
                    text_to_process = route.get('text', user_text)
                    response = await generate_response(active_persona, text_to_process)
                    await broadcast({
                        'type': 'transcript',
                        'speaker': get_persona_name(active_persona),
                        'persona': active_persona,
                        'text': response,
                    })

                elif route['mode'] == 'broadcast':
                    text_to_process = route.get('text', user_text)
                    for p in route.get('personas', []):
                        response = await generate_response(p, text_to_process)
                        await broadcast({
                            'type': 'transcript',
                            'speaker': get_persona_name(p),
                            'persona': p,
                            'text': response,
                        })

            elif msg_type == 'audio':
                # Audio transcription via Groq would go here
                # For now, echo back that audio was received
                await websocket.send(json.dumps({
                    'type': 'status',
                    'message': 'Audio received (transcription requires GROQ_API_KEY)',
                }))

            elif msg_type == 'pin':
                from router import pin_persona
                pin_persona(msg.get('persona', 'tyrion'))

            elif msg_type == 'unpin':
                from router import unpin_persona
                unpin_persona()

    except websockets.exceptions.ConnectionClosed:
        pass
    except Exception as e:
        logger.error(f"Client handler error: {e}")
    finally:
        clients.discard(websocket)
        logger.info(f"War Room client disconnected: {remote}")

async def main() -> None:
    logger.info(f"Starting War Room on port {WARROOM_PORT}")
    async with websockets.serve(handle_client, '0.0.0.0', WARROOM_PORT):
        logger.info(f"War Room WebSocket server ready at ws://localhost:{WARROOM_PORT}")
        await asyncio.Future()  # run forever

if __name__ == '__main__':
    asyncio.run(main())
