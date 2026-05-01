"""Bridge to call ClaudeClaw Node.js agents from Python War Room."""
import asyncio
import json
import subprocess
import sys
from pathlib import Path
from loguru import logger

ROOT = Path(__file__).parent.parent
BRIDGE_SCRIPT = ROOT / 'dist' / 'agent-voice-bridge.js'

async def call_agent(agent_id: str, message: str, quick: bool = True) -> str:
    """Call a Node.js agent and return its text response."""
    if not BRIDGE_SCRIPT.exists():
        logger.warning(f"Bridge script not found: {BRIDGE_SCRIPT}")
        return f"[Agent bridge unavailable — run npm run build first]"

    cmd = [
        'node', str(BRIDGE_SCRIPT),
        '--agent', agent_id,
        '--message', message,
    ]
    if quick:
        cmd.append('--quick')

    try:
        proc = await asyncio.create_subprocess_exec(
            *cmd,
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.PIPE,
            cwd=str(ROOT),
        )
        stdout, stderr = await asyncio.wait_for(proc.communicate(), timeout=30.0)
        result = json.loads(stdout.decode('utf-8', errors='replace'))
        if 'error' in result:
            logger.warning(f"Agent bridge error: {result['error']}")
            return f"[Agent error: {result['error'][:100]}]"
        return result.get('text', '[No response]')
    except asyncio.TimeoutError:
        return '[Agent timed out]'
    except Exception as e:
        logger.error(f"Bridge exception: {e}")
        return f"[Bridge exception: {str(e)[:100]}]"
