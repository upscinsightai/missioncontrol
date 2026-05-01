"""Message routing for War Room: broadcast, prefix-based, and pinned persona."""
from typing import Optional

# Active pinned persona (all messages go to this persona)
_pinned_persona: Optional[str] = None

def pin_persona(persona_id: str) -> None:
    global _pinned_persona
    _pinned_persona = persona_id

def unpin_persona() -> None:
    global _pinned_persona
    _pinned_persona = None

def get_pinned() -> Optional[str]:
    return _pinned_persona

def route_message(text: str, default_persona: str = 'tyrion') -> dict:
    """
    Returns routing decision:
    - { 'mode': 'pinned', 'persona': id } — pinned persona handles
    - { 'mode': 'prefix', 'persona': id, 'text': cleaned } — @persona: prefix
    - { 'mode': 'broadcast', 'personas': [ids] } — all personas respond
    - { 'mode': 'single', 'persona': id } — default single persona
    """
    if _pinned_persona:
        return {'mode': 'pinned', 'persona': _pinned_persona}

    # Prefix routing: @tyrion: what do you think?
    if text.startswith('@'):
        parts = text[1:].split(':', 1)
        if len(parts) == 2:
            persona_id = parts[0].strip().lower()
            cleaned = parts[1].strip()
            return {'mode': 'prefix', 'persona': persona_id, 'text': cleaned}

    # Broadcast: starts with "council:" or "all:"
    if text.lower().startswith(('council:', 'all:', 'broadcast:')):
        from config import VOICES
        msg = text.split(':', 1)[1].strip() if ':' in text else text
        return {'mode': 'broadcast', 'personas': list(VOICES.keys()), 'text': msg}

    return {'mode': 'single', 'persona': default_persona}
