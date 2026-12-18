"""ARIA desktop app: a tray icon that keeps ARIA running in the background,
and a status island at the top of the screen; tap the Shift hotkey to talk.

Run:  .venv\\Scripts\\pythonw.exe -m aria.aria_desktop
(the tray menu can also make it start with Windows).

Privacy by design:
- ARIA has no always-on wake word: the microphone is only transcribed after you tap
  the hotkey, and for a few seconds of follow-up after she answers.
- Speech-to-text (faster-whisper) runs locally. Only the sentence you say is sent,
  as text, to ARIA's server on 127.0.0.1.
- "Private voice" in the tray speaks with the offline Windows voice, so reply
  text isn't sent to Microsoft's online neural voice either.
- "Listening" in the tray turns follow-up listening off completely.
"""

from __future__ import annotations

import collections
import ctypes
import json
import logging
import os
import queue
import re
import socket
import subprocess
import sys
import threading
import time
import webbrowser
from pathlib import Path
from urllib.parse import urlparse

import httpx
import numpy as np

from aria import voice_id
from aria.core.paths import get_config_dir

ROOT = Path(__file__).resolve().parents[2]
HOME_DIR = get_config_dir()
KEYS = HOME_DIR / "cloud-keys.env"
SETTINGS = HOME_DIR / "desktop.json"
API = "http://127.0.0.1:8000"
HUD_PORT = 5173  # ensure_services moves API/HUD to free ports if other apps hold these
HUD = "http://localhost:5173/aria"  # vite binds IPv6 localhost; 127.0.0.1 gives a network error
SR = 16000
CHUNK = 1280  # 80 ms, openWakeWord's frame size
NOWIN = getattr(subprocess, "CREATE_NO_WINDOW", 0)
RUN_KEY = r"Software\Microsoft\Windows\CurrentVersion\Run"

log = logging.getLogger("aria.desktop")

_DEFAULTS = {
    "listening": True,
    "private_voice": False,
    "mic": "",
    "voice": "",  # "" = ARIA's default English voice (Hebrew text always gets Hila)
    "speed": 1.0,  # ARIA's speaking speed
    "language": "auto",  # what you speak to ARIA in: auto | he | en
    "hotkey": True,  # tap Right Shift to talk to ARIA
    "wake_threshold": 0.5,
    "follow_up_s": 8,
    "pause_s": 1.1,
}
# Speech-to-text model. "small" is multilingual (Hebrew + English); "base.en" is faster, English only.
_STT_MODEL = os.environ.get("ARIA_DESKTOP_STT", "small")
_HALLUCINATION = re.compile(
    r"^\W*(thank you|thanks for watching|you|bye|\.+|okay)\W*$", re.I
)
_STOP = re.compile(
    r"^\W*(stop|wait|enough|quiet|shut up|cancel|ruko|bas|chup)\b\W*$", re.I
)
_STT_HINTS = "ARIA, Gmail, reminder, task, email, YouTube, Chrome."
_VIRTUAL = re.compile(
    r"virtual|oculus|vad|stereo mix|sound mapper|hands-free|cable|voicemeeter", re.I
)


# -- settings / environment --------------------------------------------------------


def load_settings() -> dict:
    try:
        s = {**_DEFAULTS, **json.loads(SETTINGS.read_text(encoding="utf-8"))}
        if s["voice"] == "en-GB-RyanNeural":  # the old Aria voice -> Aria's
            s["voice"] = ""
        return s
    except (OSError, ValueError):
        return dict(_DEFAULTS)


def save_settings(s: dict) -> None:
    SETTINGS.write_text(json.dumps(s, indent=1), encoding="utf-8")


def load_env() -> None:
    """Same environment as 'Start Aria.cmd' (keys stay in memory, never logged)."""
    for k, v in {
        "OMNIROUTE_SERVER_HOST": "127.0.0.1",
        "ARIA_NUM_CTX": "8192",
        "ARIA_NUM_GPU": "999",
        "UV_NO_SYNC": "1",
    }.items():
        os.environ.setdefault(k, v)
    os.environ["PATH"] += os.pathsep + r"C:\Program Files\eSpeak NG"
    try:
        for line in KEYS.read_text(encoding="utf-8-sig").splitlines():
            line = line.strip()
            if line and not line.startswith("#") and "=" in line:
                k, v = line.split("=", 1)
                k = k.strip()
                k = "ARIA_" + k[7:] if k.startswith("ULTRON_") else k  # older key files
                if v.strip():
                    os.environ[k] = v.strip()
    except OSError:
        log.warning("No key file at %s", KEYS)


def _port_open(port: int) -> bool:
    # "localhost" resolves to both ::1 and 127.0.0.1, so this sees a server
    # bound to either family. Vite (the HUD) binds IPv6 localhost only, so a
    # 127.0.0.1-only check would wrongly report it down and open a dead URL.
    try:
        socket.create_connection(("localhost", port), 0.5).close()
        return True
    except OSError:
        return False


_CHILDREN: list[subprocess.Popen] = []


def _is_aria(port: int) -> bool:
    try:
        return (
            "available"
            in httpx.get(f"http://127.0.0.1:{port}/v1/speech/health", timeout=2).json()
        )
    except (httpx.HTTPError, ValueError, TypeError):
        return False


def _is_hud(port: int) -> bool:
    try:
        page = httpx.get(f"http://localhost:{port}/", timeout=2).text
        return "<title>ARIA</title>" in page or "<title>Aria</title>" in page
    except httpx.HTTPError:
        return False


def _pick_port(first: int, ours, env: str) -> int:
    """`first`, unless another app already holds it: then the next free port. `env` pins it."""
    if os.environ.get(env, "").isdigit():
        return int(os.environ[env])
    for port in range(first, first + 10):
        if not _port_open(port) or ours(port):
            return port
    return first


def _api_port() -> int:
    return _pick_port(8000, _is_aria, "ARIA_API_PORT")


def _uses_local_omniroute() -> bool:
    """False when OMNIROUTE_URL points elsewhere or ARIA_PROVIDER skips OmniRoute."""
    if os.environ.get("ARIA_PROVIDER"):
        return False
    url = urlparse(os.environ.get("OMNIROUTE_URL", "http://127.0.0.1:20128"))
    return url.hostname in ("127.0.0.1", "localhost", "::1") and url.port == 20128


def ensure_services() -> None:
    """Start OmniRoute and the Aria server (hidden) unless already running."""
    global API, HUD, HUD_PORT
    out = open(HOME_DIR / "desktop-services.log", "ab")  # noqa: SIM115 -- lives as long as the children
    omni = Path(os.environ.get("APPDATA", "")) / "npm" / "omniroute.cmd"
    use_omni = _uses_local_omniroute() and omni.is_file()
    if _uses_local_omniroute() and not omni.is_file():
        log.warning(
            "OmniRoute is not installed and ARIA_PROVIDER is not set in %s; "
            "set ARIA_PROVIDER=nvidia (with NVIDIA_API_KEY) to talk to NVIDIA directly",
            KEYS,
        )
    if use_omni and not _port_open(20128):
        log.info("Starting OmniRoute")
        _CHILDREN.append(
            subprocess.Popen(
                [str(omni), "--no-open"],  # nosemgrep
                cwd=Path.home(),
                stdout=out,
                stderr=out,
                creationflags=NOWIN,
            )
        )
    port = _api_port()
    API = f"http://127.0.0.1:{port}"
    # The dashboard is the built page the server itself serves: no separate web server
    # (the old Vite one used a few hundred MB of RAM the whole time).
    HUD_PORT = port
    HUD = API
    if port != 8000:
        log.info("Port 8000 is used by another app; ARIA uses %d", port)
    # The server runs straight from ARIA's own Python (no `uv` needed).
    if not _port_open(port):
        log.info("Starting Aria server")
        _CHILDREN.append(
            subprocess.Popen(
                [str(ROOT / ".venv" / "Scripts" / "python.exe"), "-m", "aria.cli"]
                + ["serve", "--port", str(port)],
                cwd=ROOT,
                stdout=out,
                stderr=out,
                creationflags=NOWIN,
            )
        )
    for _ in range(180):
        if (_port_open(20128) or not use_omni) and _port_open(port):
            return
        time.sleep(1)
    log.warning("Services did not come up in time")


def stop_server() -> None:
    """Stop Aria's own server on its port (to load new code), whoever started it."""
    import psutil

    port = int(API.rsplit(":", 1)[1])
    for c in psutil.net_connections("tcp"):
        if c.laddr and c.laddr.port == port and c.status == "LISTEN" and c.pid:
            try:
                proc = psutil.Process(c.pid)
                if "aria.cli" in " ".join(proc.cmdline()):  # never another app's
                    for parent in proc.parents():  # the venv launcher above it
                        if "aria.cli" in " ".join(parent.cmdline()):
                            parent.terminate()
                    for child in proc.children(recursive=True):  # e.g. a self-dev agent
                        child.terminate()
                    proc.terminate()
            except psutil.Error:
                pass


def stop_services() -> None:
    import psutil

    for p in _CHILDREN:
        try:
            for c in psutil.Process(p.pid).children(recursive=True):
                c.terminate()
            p.terminate()
        except psutil.Error:
            pass


def set_autostart(on: bool) -> None:
    import winreg

    with winreg.CreateKey(winreg.HKEY_CURRENT_USER, RUN_KEY) as k:
        if on:
            exe = ROOT / ".venv" / "Scripts" / "pythonw.exe"
            winreg.SetValueEx(
                k, "Aria", 0, winreg.REG_SZ, f'"{exe}" -m aria.aria_desktop'
            )
        else:
            try:
                winreg.DeleteValue(k, "Aria")
            except FileNotFoundError:
                pass


def autostart_on() -> bool:
    import winreg

    try:
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, RUN_KEY) as k:
            winreg.QueryValueEx(k, "Aria")
            return True
    except OSError:
        return False


# -- presence ------------------------------------------------------------------------------


def report_state(state: str) -> None:
    """Tell the API our voice state, so the humanoid look in the Aria window follows it."""

    def post():
        try:
            httpx.post(f"{API}/v1/aria/presence", json={"state": state}, timeout=2)
        except Exception:
            pass

    threading.Thread(target=post, daemon=True).start()


# -- voice out ------------------------------------------------------------------------

# PortAudio is reset after a mic error; playback must not run while that happens.
AUDIO_LOCK = threading.Lock()


def _words(text: str) -> list[str]:
    return [w for w in re.findall(r"[a-z0-9']+", text.lower()) if len(w) > 2]


def is_echo(heard: str, said: list[str]) -> bool:
    """Most of what was heard is words Aria just spoke."""
    words, spoken = _words(heard), set(_words(" ".join(said)))
    return len(words) >= 2 and sum(w in spoken for w in words) >= 0.7 * len(words)


def is_barge_in(heard: str, said: list[str]) -> bool:
    """The user talking over Aria: 3+ real words, under 30% of them its own. Whisper
    invents words from short noise ("I'm sorry, I'm sorry"), so two isn't enough."""
    words, spoken = _words(heard), set(_words(" ".join(said)))
    return len(words) >= 3 and sum(w in spoken for w in words) < 0.3 * len(words)


class Mouth:
    """Speaks sentences in order on its own thread; stop() cuts it off at once."""

    def __init__(self, settings: dict):
        self.s = settings
        self.q: queue.Queue[tuple[int, str]] = queue.Queue()
        # Sentences are synthesized one ahead of playback, so there's no gap between them.
        self.ready: queue.Queue[tuple[int, str, object]] = queue.Queue()
        self.gen = 0
        self.busy = False
        self.last_spoke = 0.0
        self.said: collections.deque = collections.deque(maxlen=8)  # (time, sentence)
        self._sapi = None
        from aria import aria_voice

        aria_voice.warm()  # so the first reply isn't held up by scipy's import
        threading.Thread(target=self._synth, daemon=True, name="aria-voice").start()
        threading.Thread(target=self._loop, daemon=True, name="aria-mouth").start()

    def say(self, text: str) -> None:
        if re.search(r"\w", text):  # any letters, Hebrew included
            self.q.put((self.gen, text))

    def stop(self) -> None:
        import sounddevice as sd

        self.gen += 1
        sd.stop()
        if self._sapi is not None:
            try:
                self._sapi.Speak("", 3)  # SVSFlagsAsync | SVSFPurgeBeforeSpeak
            except Exception:
                pass

    def echo(self, heard: str) -> bool:
        """True when the mic only caught Aria's own recent words (the desktop mic has no echo cancelling)."""
        return is_echo(heard, [t for at, t in self.said if time.time() - at < 20])

    @property
    def speaking(self) -> bool:
        return self.busy or not self.q.empty() or not self.ready.empty()

    def _edge(self, text: str) -> np.ndarray | None:
        from aria import aria_voice
        from aria.server.aria_routes import pick_voice

        voice = pick_voice(text, self.s.get("language", "auto"), self.s.get("voice") or None)
        return aria_voice.synth_clean(text, voice, self.s.get("speed", 1.0))

    def _local(self, text: str, gen: int) -> None:
        import comtypes.client

        if self._sapi is None:
            self._sapi = comtypes.client.CreateObject("SAPI.SpVoice")
        self._sapi.Speak(text, 1)  # async
        while gen == self.gen and not self._sapi.WaitUntilDone(100):
            pass

    def _synth(self) -> None:
        while True:
            gen, text = self.q.get()
            if gen != self.gen:
                continue
            audio = None
            if not self.s["private_voice"]:
                try:
                    t0 = time.time()
                    audio = self._edge(text)
                    log.info("Timing: voice ready in %.1fs", time.time() - t0)
                except Exception as exc:
                    log.warning(
                        "Online voice failed (%s: %s); using the offline voice",
                        type(exc).__name__,
                        str(exc)[:200],
                    )
            self.ready.put((gen, text, audio))

    def _loop(self) -> None:
        import comtypes
        import sounddevice as sd

        comtypes.CoInitialize()
        while True:
            gen, text, audio = self.ready.get()
            if gen != self.gen:
                continue
            self.busy = True
            self.said.append((time.time(), text))
            try:
                if gen == self.gen:
                    if audio is not None:
                        with AUDIO_LOCK:
                            sd.play(*audio)
                            sd.wait()
                    else:
                        self._local(text, gen)
            except Exception:
                log.warning("Speaking failed", exc_info=True)
            finally:
                self.busy = False
                self.last_spoke = time.time()


# -- brain --------------------------------------------------------------------------------


def _persona(text: str) -> str:
    from aria.engine.openai_compat_engines import OmniRouteEngine

    text = OmniRouteEngine._persona(text)
    creator = os.environ.get("ARIA_CREATOR", "").strip()
    if creator:  # swapped in on this PC only, right before speaking
        text = re.sub(
            r"\bcreated by (my|your) creator\b",
            f"created by {creator}",
            text,
            flags=re.I,
        )
    return text


class Brain:
    SYSTEM = (
        "You are ARIA, the user's personal AI secretary: warm, calm, precise and professional, with a gentle "
        "feminine voice. Be proactive and kind. Always answer in the language the user spoke (Hebrew or English). "
        "You are speaking out loud: answer in one to three short sentences, no lists or markdown."
    )

    def __init__(self, mouth: Mouth):
        self.mouth = mouth
        self.history: list[dict] = []

    def ask(self, text: str, on_text=None) -> str:
        self.history.append({"role": "user", "content": text})
        messages = [
            {"role": "system", "content": self.SYSTEM},
            {"role": "user", "content": "Who are you, and are you made by NVIDIA?"},
            {
                "role": "assistant",
                "content": "I am Aria, sir, an Artificial Intelligence created by your creator.",
            },
            *self.history[-12:],
        ]
        gen = self.mouth.gen
        full = pending = ""
        t0, first = time.time(), True
        try:
            with httpx.stream(
                "POST",
                f"{API}/v1/aria/reply/stream",
                timeout=180,
                json={"conversation_id": "desktop", "messages": messages},
            ) as r:
                r.raise_for_status()
                for delta in r.iter_text():
                    if gen != self.mouth.gen:  # interrupted
                        break
                    if first and delta.strip():
                        log.info("Timing: brain first words after %.1fs", time.time() - t0)
                        first = False
                    full += delta
                    pending += delta
                    while m := re.match(r"^([\s\S]*?[.!?…।])(\s+)", pending):
                        self.mouth.say(_persona(m.group(1)))
                        pending = pending[m.end() :]
        except Exception as exc:
            log.warning("Brain request failed: %s", exc)
            full = full or "Sorry sir, I can't reach my brain right now."
            pending = pending or full
        if gen == self.mouth.gen:
            self.mouth.say(_persona(pending))
        # History goes back to the cloud, so it keeps "my creator" (no name).
        self.history.append({"role": "assistant", "content": full.strip()})
        return full


# -- ears ------------------------------------------------------------------------------------


def pick_mic(wanted: str) -> int | None:
    import sounddevice as sd

    mme = next(i for i, h in enumerate(sd.query_hostapis()) if h["name"] == "MME")
    mics = [
        (i, d["name"])
        for i, d in enumerate(sd.query_devices())
        if d["max_input_channels"] > 0 and d["hostapi"] == mme
    ]
    if wanted:
        hit = next((i for i, n in mics if wanted.lower() in n.lower()), None)
        if hit is not None:
            return hit
    default = sd.default.device[0]
    if (
        default is not None
        and default >= 0
        and not _VIRTUAL.search(sd.query_devices(default)["name"])
    ):
        return default
    return next((i for i, n in mics if not _VIRTUAL.search(n)), None)


def list_mics() -> list[str]:
    import sounddevice as sd

    mme = next(i for i, h in enumerate(sd.query_hostapis()) if h["name"] == "MME")
    return [
        d["name"]
        for d in sd.query_devices()
        if d["max_input_channels"] > 0
        and d["hostapi"] == mme
        and not _VIRTUAL.search(d["name"])
    ]


# "Learn my voice" opens the voice setup in the window (recording there, never by ear:
# by ear it learned Aria's own prompts). The server answers it and "forget my voice".
_LEARN = re.compile(r"\b(learn|train on|record|set up|remember) my voice\b", re.I)


class Ears:
    def __init__(self, app: AriaApp):
        self.app = app
        self.restart = threading.Event()
        self.talk = threading.Event()  # Right Shift: listen now
        self.ready = False  # the speech model is loaded
        self.holding = False  # the hotkey is held: listen until it is released
        self.release = threading.Event()  # the held hotkey came up
        self.dropped = False  # ...because it became a shortcut (typing): ignore what was heard

    def _models(self):
        from faster_whisper import WhisperModel

        # Speech-to-text only: ARIA has no always-on wake word, so nothing the room says is
        # transcribed. She listens when you tap the Shift hotkey, and for a few seconds of
        # follow-up after she answers.
        return WhisperModel(
            _STT_MODEL, device="cpu", compute_type="int8", cpu_threads=max(4, (os.cpu_count() or 4) - 2)
        )

    def run(self) -> None:
        import sounddevice as sd

        stt = self._models()
        log.info("Ears ready")
        self.ready = True
        self.talk.clear()  # presses from before she could hear don't count
        self.release.clear()
        voice_id.ensure_model()  # first start: fetch it now, for the voice setup
        while True:
            self.restart.clear()
            dev = pick_mic(self.app.s["mic"])
            try:
                with sd.InputStream(
                    samplerate=SR,
                    channels=1,
                    dtype="int16",
                    blocksize=CHUNK,
                    device=dev,
                ) as stream:
                    log.info(
                        "Listening on %s",
                        sd.query_devices(dev)["name"]
                        if dev is not None
                        else "default mic",
                    )
                    self._loop(stream, stt)
            except Exception:
                log.warning("Microphone error; retrying in 5 s", exc_info=True)
                self.app.set_state("error")
                time.sleep(5)
                # A dead stream (device reset, sleep, a mic unplugged) leaves PortAudio in a bad
                # state; reopening on top of it can corrupt memory and kill the app. Start it fresh.
                try:
                    with AUDIO_LOCK:
                        sd._terminate()
                        sd._initialize()
                except Exception:
                    log.warning("Audio reset failed", exc_info=True)

    def _loop(self, stream, stt) -> None:
        s = self.app.s
        mouth = self.app.mouth
        noise = 300.0
        # The moment before speech crosses the loudness bar, so a soft first word isn't cut.
        pre: collections.deque = collections.deque(maxlen=5)
        while not self.restart.is_set():
            chunk = stream.read(CHUNK)[0][:, 0]
            if self.talk.is_set():  # the Shift hotkey: listen now
                self.talk.clear()
                if not self.holding:  # a tap: an old release must not end it at once
                    self.release.clear()
                mouth.stop()
                pre.clear()
                self.app.set_state("hearing")
                self._hear(stream, stt, [], noise, pushed=True)
                continue
            if not s["listening"] or self.app.hud_listening:
                self.app.set_state("paused")
                continue
            level = float(np.sqrt(np.mean(chunk.astype(np.float32) ** 2)))
            # After ARIA answers she listens a few seconds for a follow-up, no key needed.
            follow = (
                not mouth.speaking
                and time.time() - mouth.last_spoke < s["follow_up_s"]
                and self.app.conversing
            )
            loud = level > max(noise * 3, 500)
            if follow and loud:
                self.app.set_state("hearing")
                self._hear(stream, stt, [*pre, chunk], noise)
                pre.clear()
            else:
                pre.append(chunk)
                if not mouth.speaking:
                    noise = noise * 0.98 + level * 0.02
                self.app.set_state(
                    "speaking" if mouth.speaking else "follow" if follow else "idle"
                )

    def _hear(self, stream, stt, frames, noise, pushed: bool = False) -> None:
        s = self.app.s
        start = last_voice = time.time()
        voiced = bool(frames)
        peak = 0.0
        while time.time() - start < (60 if pushed else 20):
            chunk = stream.read(CHUNK)[0][:, 0]
            frames.append(chunk)
            rms = float(np.sqrt(np.mean(chunk.astype(np.float32) ** 2)))
            peak = max(peak, rms)
            self.app.level = min(1.0, rms / 4000)
            if rms > max(noise * 2.5, 400):
                last_voice, voiced = time.time(), True
            if pushed and self.talk.is_set():  # a second tap: done talking, answer now
                self.talk.clear()
                if not voiced:
                    log.info("Second tap before any speech: stopped listening")
                    self.app.set_state("idle")
                    return
                break
            if pushed and self.release.is_set():  # the held key came up
                self.release.clear()
                if self.dropped or not voiced:
                    log.info("Hotkey released: %s", "typing, ignored" if self.dropped else "no speech heard")
                    self.app.set_state("idle")
                    return
                break
            if self.holding:  # held: no end on a pause, only on release
                continue
            # After a key press, give the user a moment to start: a key click or a breath
            # right at the start must not end the recording before they speak.
            if (
                voiced
                and time.time() - last_voice > (min(s["pause_s"], 0.8) if pushed else s["pause_s"])
                and (not pushed or time.time() - start > 2.5)
            ):
                break
            if not voiced and time.time() - start > (8 if pushed else 5):
                if pushed:
                    log.info(
                        "Heard nothing in 8 s (loudest %.0f, speech starts at %.0f): is the mic muted or too quiet?",
                        peak,
                        max(noise * 2.5, 400),
                    )
                self.app.set_state("idle")
                return
        audio = np.concatenate(frames).astype(np.float32) / 32768.0
        self.app.set_state("thinking")
        # beam 5 + the words Aria hears most: as fast as greedy here, fewer mishearings
        # ("bug boundary"). For more accuracy set ARIA_DESKTOP_STT=small (about 4x slower on CPU).
        lang = s.get("language", "auto")
        english_only = _STT_MODEL.endswith(".en")
        t0 = time.time()
        text = transcribe(
            stt,
            audio,
            "en" if english_only or lang == "en" else (None if lang == "auto" else lang),
        )
        log.info("Heard: %s (speech to text %.1fs)", text[:200], time.time() - t0)
        self.app.heard = text
        if not text or _HALLUCINATION.match(text):
            return
        if not pushed and not voice_id.is_owner(audio):
            log.info("Ignored: not the owner's voice")
            return
        if _LEARN.search(text):
            open_hud()
        if self.app.mouth.echo(text):
            log.info("Ignored: Aria's own voice")
            return
        if _STOP.match(text):
            self.app.mouth.stop()
            self.app.conversing = False
            return
        self.app.conversing = True
        threading.Thread(target=self.app.brain.ask, args=(text,), daemon=True).start()


def transcribe(stt, audio, language: str | None) -> str:
    """Speech to text. With no language set, ARIA only hears Hebrew or English: Whisper
    otherwise guesses odd languages for short or quiet clips (Nynorsk, Welsh) and returns noise."""

    def run(lang):
        segs, info = stt.transcribe(
            audio,
            language=lang,
            beam_size=2,  # 5 was about twice as slow on a laptop CPU for the same words
            without_timestamps=True,
            vad_filter=True,
            initial_prompt=_STT_HINTS,
            hotwords=os.environ.get("ARIA_STT_HOTWORDS", "").strip() or None,
        )
        return " ".join(seg.text for seg in segs).strip(), info

    text, info = run(language)
    if language is None and getattr(info, "language", "en") not in ("he", "en"):
        probs = dict(getattr(info, "all_language_probs", None) or [])
        pick = "he" if probs.get("he", 0) > probs.get("en", 0) else "en"
        log.info("Heard language %r; reading it as %s", info.language, pick)
        text, _ = run(pick)
    return text


# -- HUD window + floating widget ------------------------------------------------------------------

EDGE = next(
    (
        p
        for p in (
            Path(os.environ.get("ProgramFiles(x86)", ""))
            / "Microsoft/Edge/Application/msedge.exe",
            Path(os.environ.get("ProgramFiles", ""))
            / "Microsoft/Edge/Application/msedge.exe",
        )
        if p.is_file()
    ),
    None,
)


def _hud_window() -> int:
    """The open HUD app window (Edge, titled just "Aria"), or 0."""
    from ctypes import wintypes

    user32, found = ctypes.windll.user32, []

    def check(hwnd, _):
        title, cls = ctypes.create_unicode_buffer(64), ctypes.create_unicode_buffer(64)
        user32.GetWindowTextW(hwnd, title, 64)
        user32.GetClassNameW(hwnd, cls, 64)
        if title.value in ("ARIA", "Aria") and cls.value == "Chrome_WidgetWin_1":
            found.append(hwnd)
        return True

    proc = ctypes.WINFUNCTYPE(ctypes.c_bool, wintypes.HWND, wintypes.LPARAM)(check)
    user32.EnumWindows(proc, 0)
    return found[0] if found else 0


def open_hud() -> None:
    """Open the HUD in its own app window (no tabs, no address bar) once the web server
    is up, or bring the one already open to the front."""
    if hwnd := _hud_window():
        user32 = ctypes.windll.user32
        user32.ShowWindow(hwnd, 9)  # SW_RESTORE
        # Windows only lets a background app raise a window right after a key press.
        user32.keybd_event(0x12, 0, 0, 0)  # Alt down
        user32.keybd_event(0x12, 0, 2, 0)  # Alt up
        user32.SetForegroundWindow(hwnd)
        return

    def go():
        # Wait for Aria's own HUD. Another app (e.g. a different vite site) may hold
        # the default port, so check the page itself, not just that the port is open.
        url = HUD
        for _ in range(120):
            ports = [HUD_PORT, *range(8000, 8010)]
            port = next((p for p in ports if _is_hud(p)), None)
            if port:
                url = (
                    f"http://localhost:{port}/?app=1"  # ARIA's home; app=1: the page can float
                )
                break
            time.sleep(1)
        if EDGE:  # fixed exe paths, arg lists, no shell (semgrep false positive)
            subprocess.Popen(
                [str(EDGE), f"--app={url}", "--window-size=1280,820"],  # nosemgrep
                creationflags=NOWIN,
            )
        else:
            webbrowser.open(url)

    threading.Thread(target=go, daemon=True, name="aria-open-hud").start()


_HUD_RECT: list[int] = []  # where the HUD window was before it floated


def float_hud(on: bool) -> None:
    """Vision mode while Aria works on the PC: shrink the HUD window to a small camera
    that stays on top of every app (drag it by its title bar), then put it back."""
    from ctypes import wintypes

    user32, hwnd = ctypes.windll.user32, _hud_window()
    if not hwnd or on == bool(_HUD_RECT):
        return
    flags = 0x0010 | 0x0040  # SWP_NOACTIVATE | SWP_SHOWWINDOW: never steal focus
    pos = (
        ctypes.WINFUNCTYPE(  # typed, so HWND_TOPMOST (-1) reaches Windows as a pointer
            wintypes.BOOL,
            wintypes.HWND,
            wintypes.HWND,
            *[ctypes.c_int] * 4,
            wintypes.UINT,
        )(("SetWindowPos", user32))
    )
    if on:
        r = wintypes.RECT()
        user32.GetWindowRect(hwnd, ctypes.byref(r))
        _HUD_RECT[:] = [r.left, r.top, r.right - r.left, r.bottom - r.top]
        user32.ShowWindow(hwnd, 4)  # SW_SHOWNOACTIVATE: un-maximize first
        work = wintypes.RECT()
        user32.SystemParametersInfoW(0x30, 0, ctypes.byref(work), 0)  # SPI_GETWORKAREA
        k = user32.GetDpiForSystem() / 96
        w, h = round(400 * k), round(290 * k)
        x, y = work.right - w - round(16 * k), work.bottom - h - round(16 * k)
        pos(hwnd, -1, x, y, w, h, flags)  # HWND_TOPMOST
    else:
        pos(hwnd, -2, *_HUD_RECT, flags)  # HWND_NOTOPMOST
        _HUD_RECT.clear()


class Widget:
    """ARIA's island: a black pill at the top centre of the screen, always there. It widens
    while she listens, thinks or speaks (aria_island draws it). Click = talk, right-click = menu."""

    KEY = "#010203"  # this colour is see-through on Windows

    def __init__(self, app: AriaApp):
        import tkinter as tk

        from aria import aria_island

        self.app = app
        self.k = ctypes.windll.user32.GetDpiForSystem() / 96  # same look at any display scale
        self.W, self.H = round(aria_island.W_MAX * self.k), round(aria_island.H * self.k)
        self.root = tk.Tk()
        self.root.withdraw()
        self.win = tk.Toplevel(self.root)
        self.win.overrideredirect(True)
        self.win.attributes("-topmost", True, "-transparentcolor", self.KEY)
        self.win.configure(bg=self.KEY)
        self.label = tk.Label(self.win, bg=self.KEY, bd=0, highlightthickness=0)
        self.label.pack()
        sw = self.root.winfo_screenwidth()
        self.win.geometry(f"{self.W}x{self.H}+{(sw - self.W) // 2}+{round(8 * self.k)}")
        self.tick, self.width, self.last, self.moving = 0, 0.0, None, True
        self.shown: bool | None = None  # logged on the first frame
        self._pill_init(tk, sw)
        self.menu = tk.Menu(self.win, tearoff=0)
        self.menu.add_command(label="Open ARIA", command=open_hud)
        self.menu.add_command(label="Talk to ARIA", command=app.talk_now)
        self.menu.add_command(label="Hide the island", command=app.toggle_widget)
        self.label.bind("<Button-1>", self._click)
        self.label.bind("<Button-3>", lambda e: self.menu.tk_popup(e.x_root, e.y_root))
        self.root.report_callback_exception = lambda *exc: log.error("Island error", exc_info=exc)
        log.info("Island ready (%dx%d at the top centre)", self.W, self.H)
        self._frame()

    def _click(self, e) -> None:  # noqa: ANN001
        # only the pill itself; the see-through sides do nothing
        if abs(e.x - self.W / 2) <= self.width / 2:
            if self.app.state in ("speaking", "thinking"):
                self.app.mouth.stop()
            else:
                self.app.talk_now()

    def _pill_init(self, tk, sw: int) -> None:  # noqa: ANN001
        """Pilot mode's pill (drawn by pilot_pill): top centre, see-through to clicks."""
        from aria import pilot_pill

        self.pill_k = self.k
        w, h = round(pilot_pill.W * self.pill_k), round(pilot_pill.H * self.pill_k)
        self.pill = tk.Toplevel(self.root)
        self.pill.overrideredirect(True)
        self.pill.attributes("-topmost", True, "-transparentcolor", self.KEY)
        self.pill.configure(bg=self.KEY)
        self.pill_label = tk.Label(self.pill, bg=self.KEY, bd=0, highlightthickness=0)
        self.pill_label.pack()
        self.pill.geometry(f"{w}x{h}+{(sw - w) // 2}+{round(10 * self.pill_k)}")
        self.pill.withdraw()
        self.pill_shown = False
        self.pill_last: tuple = ()
        self.pill.update_idletasks()
        user32 = ctypes.windll.user32
        hwnd = user32.GetParent(self.pill.winfo_id())
        ex = user32.GetWindowLongW(hwnd, -20)  # GWL_EXSTYLE: layered, click-through
        user32.SetWindowLongW(hwnd, -20, ex | 0x80000 | 0x20)

    def _pill_frame(self) -> None:
        from PIL import ImageTk

        from aria import pilot_pill

        status, info = self.app.pilot, self.app.pilot_info
        if bool(status) != self.pill_shown:
            (self.pill.deiconify if status else self.pill.withdraw)()
            self.pill_shown = bool(status)
        if not status:
            return
        working = pilot_pill.mood(status) == "busy" and status != "ready"
        secs = (
            time.time() - info["since"] if working and info["since"] else info["took"]
        )
        frame = (status, info["step"], round(secs, 1), self.tick if working else 0)
        if frame == self.pill_last:  # idle: nothing moves, nothing to draw
            return
        self.pill_last = frame
        self.pill.attributes("-topmost", True)
        img = pilot_pill.render(status, info["step"], secs, self.tick, self.pill_k)
        self.pill_img = ImageTk.PhotoImage(img)  # kept: Tk drops unreferenced images
        self.pill_label.configure(image=self.pill_img)

    def _frame(self):
        try:
            self._draw()
        except Exception:  # Tk would swallow it and the island would freeze silently
            log.exception("Island frame failed")
            self.root.after(1000, self._frame)

    def _draw(self):
        from PIL import ImageTk

        from aria import aria_island

        if self.app.done:
            self.root.destroy()
            return
        self._pill_frame()
        # Pilot mode's own pill takes the same spot while it runs.
        visible = (
            not self.pill_shown
            and self.app.s.get("island_on", True)
            and self.app.desktop_pref("island") is not False
        )
        if visible != self.shown:
            (self.win.deiconify if visible else self.win.withdraw)()
            self.shown = visible
            log.info(
                "Island %s (tray: %s, settings: %s, pilot: %s)",
                "shown" if visible else "hidden",
                self.app.s.get("island_on", True),
                self.app.desktop_pref("island"),
                self.pill_shown,
            )
        self.moving = False
        if visible:
            state = self.app.state or "starting"
            heard = self.app.heard if state in aria_island.WORDS else ""
            goal = aria_island.target_width(state, heard, self.k)
            self.width += (goal - self.width) * 0.28  # eases toward its size, like a spring
            if abs(goal - self.width) < 0.5:
                self.width = goal
            moving = state in ("thinking", "hearing", "follow", "speaking") or self.width != goal
            self.moving = moving
            self.tick += 1
            level = self.app.level if state in ("hearing", "follow") else 0.5
            key = (state, round(self.width), heard, self.tick if moving else 0)
            if self.tick % 10 == 0:  # stay above other always-on-top windows (taskbar, players)
                self.win.attributes("-topmost", True)
            if key != self.last:  # at rest nothing changes, nothing is drawn
                self.last = key
                img = aria_island.render(state, round(self.width), heard, level, self.tick, self.k)
                self.img = ImageTk.PhotoImage(img)  # kept: Tk drops unreferenced images
                self.label.configure(image=self.img)
                self.win.attributes("-topmost", True)
        # ~30 fps while it moves; at rest a few checks a second are enough (less CPU).
        self.root.after(33 if self.moving else 200, self._frame)

    def run(self):
        self.root.mainloop()


# -- tray app -----------------------------------------------------------------------------------


class AriaApp:
    COLORS = {
        "idle": (143, 184, 255),
        "follow": (170, 205, 255),
        "hearing": (120, 200, 255),
        "thinking": (170, 150, 255),
        "speaking": (210, 225, 255),
        "paused": (110, 110, 110),
        "error": (180, 0, 200),
        "starting": (110, 110, 110),
    }
    TIPS = {
        "idle": 'ARIA: tap Right Shift, or say "Aria"',
        "follow": "ARIA: listening for your follow-up",
        "hearing": "ARIA: hearing you",
        "thinking": "ARIA: thinking",
        "speaking": "ARIA: speaking",
        "paused": "ARIA: microphone off",
        "error": "ARIA: microphone problem (see desktop.log)",
        "starting": "ARIA: starting up",
    }

    def __init__(self):
        self.started = time.time()
        self.s = load_settings()
        self.mouth = Mouth(self.s)
        self.brain = Brain(self.mouth)
        self.ears = Ears(self)
        self.hud_listening = False
        self.pilot = ""  # Pilot mode's status while it is on ("" = off)
        self.pilot_info = {"step": 0, "since": 0.0, "took": 0.0}
        self.conversing = False
        self.popped = 0.0  # when the Shift hotkey was last tapped
        self.heard = ""  # what ARIA last heard, shown in the island
        self.level = 0.0  # microphone level while she listens (0-1), for the island's meter
        self._prefs: dict = {}
        self._prefs_at = 0.0
        self.state = ""
        self.icon = None
        self.done = False

    def _image(self, rgb):
        from PIL import Image, ImageDraw

        img = Image.new("RGBA", (64, 64), (0, 0, 0, 0))
        d = ImageDraw.Draw(img)
        d.ellipse((4, 4, 60, 60), outline=rgb + (255,), width=6)
        d.ellipse((22, 22, 42, 42), fill=rgb + (255,))
        return img

    def set_state(self, state: str) -> None:
        if state == self.state or self.icon is None:
            return
        self.state = state
        report_state(state)
        self.icon.icon = self._image(self.COLORS[state])
        self.icon.title = self.TIPS[state]

    def _events(self) -> None:
        """Speak reminders / morning brief and pause while the HUD listens."""
        vision = False
        while True:
            try:
                d = httpx.get(
                    f"{API}/v1/aria/events", params={"client": "desktop"}, timeout=5
                ).json()
                self.hud_listening = bool(d.get("hud_listening"))
                vision = bool(d.get("vision_on"))
                float_hud(vision and bool(d.get("vision_mini")))
                self.pilot = (
                    (d.get("pilot_status") or "ready") if d.get("pilot_on") else ""
                )
                self.pilot_info = {
                    k: d.get(f"pilot_{k}") or 0 for k in ("step", "since", "took")
                }
                if d.get("restart_at", 0) > self.started:  # "Aria, restart yourself"
                    self._restart()
                for ev in d.get("events", []):
                    if (
                        time.time() - ev.get("ts", 0) < 600
                    ):  # don't read out stale reminders
                        self.mouth.say(_persona(ev["text"]))
                        if self.icon is not None:
                            self.icon.notify(ev["text"][:250], "Aria")
            except Exception:
                pass
            # the float and Pilot's pill follow quickly
            time.sleep(1 if vision or self.pilot else 2)

    def _restart(self) -> None:
        """Finish speaking, stop the services this app started, and exit: the watchdog
        starts a fresh copy, which starts the server again on the current code.
        ponytail: a server this app didn't start keeps running its old code."""
        end = time.time() + 15
        while self.mouth.speaking and time.time() < end:
            time.sleep(0.2)
        log.info("Restarting on request")
        stop_services()
        stop_server()
        os._exit(3)  # nonzero: the watchdog restarts us

    def _set_pilot(self, on: bool) -> None:
        try:
            r = httpx.post(f"{API}/v1/aria/pilot", params={"on": on}, timeout=5)
            self.pilot = ("ready" if r.json().get("on") else "") if r.is_success else ""
            self.mouth.say(r.json().get("say", ""))
        except Exception:
            log.warning("Couldn't switch Pilot mode", exc_info=True)

    def _toggle(self, key: str):
        def fn(_icon, _item):
            self.s[key] = not self.s[key]
            save_settings(self.s)
            if key == "listening" and not self.s[key]:
                self.mouth.stop()

        return fn

    def _set_mic(self, name: str):
        def fn(_icon, _item):
            self.s["mic"] = name
            save_settings(self.s)
            self.ears.restart.set()

        return fn

    def menu(self):
        import pystray
        from pystray import MenuItem as Item

        mics = [
            Item(
                n,
                self._set_mic(n),
                checked=lambda _i, n=n: self.s["mic"] == n,
                radio=True,
            )
            for n in list_mics()
        ]
        return pystray.Menu(
            Item("Open ARIA", lambda *_: open_hud(), default=True),
            Item("Talk to ARIA (Right Shift)", lambda *_: self.talk_now()),
            Item(
                "Status island",
                lambda *_: self.toggle_widget(),
                checked=lambda _i: self.s.get("island_on", True),
            ),
            Item(
                "Listen for follow-ups",
                self._toggle("listening"),
                checked=lambda _i: self.s["listening"],
            ),
            Item(
                "Private voice (offline, robotic)",
                self._toggle("private_voice"),
                checked=lambda _i: self.s["private_voice"],
            ),
            Item("Microphone", pystray.Menu(*mics)),
            Item(
                "Start with Windows",
                lambda *_: set_autostart(not autostart_on()),
                checked=lambda _i: autostart_on(),
            ),
            Item(
                "Pilot mode (I drive the PC)",
                lambda *_: self._set_pilot(not self.pilot),
                checked=lambda _i: bool(self.pilot),
            ),
            pystray.Menu.SEPARATOR,
            Item("Quit Aria", self.quit),
        )

    def desktop_pref(self, name: str):
        """ARIA's desktop settings (the hotkey), set from the app's Settings.
        Re-read at most every 2 s, so changes apply without a restart."""
        from aria.server.aria_routes import read_desktop_prefs

        now = time.time()
        if now - self._prefs_at > 2:
            self._prefs, self._prefs_at = read_desktop_prefs(), now
        return self._prefs.get(name)

    def talk_now(self) -> None:
        """Shift tap: listen right away (no wake word)."""
        if not self.ears.ready:
            log.info("Hotkey pressed while ARIA is still starting; try again in a moment")
            return
        self.mouth.stop()
        self.popped = time.time()
        self.ears.talk.set()

    def hold(self, down: bool | None) -> None:
        """Hold-to-talk: listen while the hotkey is held; None = it turned into typing."""
        ears = self.ears
        if down and not ears.ready:
            log.info("Hotkey held while ARIA is still starting; try again in a moment")
            return
        if down:
            ears.dropped, ears.holding = False, True
            ears.release.clear()
            self.talk_now()
        else:
            ears.dropped, ears.holding = down is None, False
            ears.release.set()

    def toggle_widget(self) -> None:
        self.s["island_on"] = not self.s.get("island_on", True)
        save_settings(self.s)

    def quit(self, icon, _item) -> None:
        self.mouth.stop()
        stop_services()
        self.done = True
        icon.stop()

    def _boot(self) -> None:
        self.set_state("starting")
        # Start with Windows by default (once; the tray menu can turn it off).
        if not self.s.get("autostart_set"):
            try:
                set_autostart(True)
            except Exception:
                log.warning("Could not set ARIA to start with Windows", exc_info=True)
            self.s["autostart_set"] = True
            save_settings(self.s)
        # The ears (speech model) and the hotkey load while the server starts, not after it.
        threading.Thread(target=self.ears.run, daemon=True, name="aria-ears").start()
        if self.s.get("hotkey", True):
            from aria import aria_hotkey

            aria_hotkey.watch(
                self.talk_now, key=lambda: self.desktop_pref("hotkey"), on_hold=self.hold
            )
        try:
            ensure_services()
        except Exception:
            log.exception("Starting ARIA's services failed")
        self.set_state("idle")
        threading.Thread(target=self._events, daemon=True, name="aria-events").start()
        self.mouth.say("ARIA is ready.")

    def run(self) -> None:
        import pystray

        self.icon = pystray.Icon(
            "aria",
            self._image(self.COLORS["starting"]),
            "Aria: starting up",
            self.menu(),
        )
        threading.Thread(target=self._boot, daemon=True, name="aria-boot").start()
        self.icon.run_detached()  # tray runs in the background; the widget needs the main thread
        Widget(self).run()


def watchdog() -> None:
    """Run the app in a child process and start it again if it crashes.

    The audio and tray libraries are native code; a crash there (Windows heap corruption)
    can't be caught in Python. Quit from the tray exits with 0 and ends this too.
    """
    args = [a for a in sys.argv[1:] if a != "--child"]
    crashes: list[float] = []
    while True:
        rc = subprocess.call(
            [sys.executable, "-m", "aria.aria_desktop", "--child", *args]
        )
        if rc == 0:
            return
        now = time.time()
        crashes = [t for t in crashes if now - t < 300] + [now]
        log.error("Aria desktop exited with code %#x; restarting", rc & 0xFFFFFFFF)
        if len(crashes) > 5:  # crashing over and over: stop instead of looping forever
            log.error("Aria desktop keeps crashing; giving up")
            return
        time.sleep(3)


def main() -> None:
    HOME_DIR.mkdir(exist_ok=True)
    logging.basicConfig(
        filename=HOME_DIR / "desktop.log",
        level=logging.INFO,
        format="%(asctime)s %(levelname)s %(name)s: %(message)s",
    )
    logging.getLogger("httpx").setLevel(logging.WARNING)  # no line per 4-second poll
    if "--child" not in sys.argv:
        watchdog()
        return
    # One copy only (a second one would answer every question twice).
    ctypes.windll.kernel32.CreateMutexW(None, False, "Local\\AriaDesktop")
    if ctypes.windll.kernel32.GetLastError() == 183:  # ERROR_ALREADY_EXISTS
        if "--open" in sys.argv:  # already running: the shortcut just opens the window
            open_hud()
            time.sleep(3)
        return
    try:  # draw the island at real pixels (sharp) instead of letting Windows stretch it
        ctypes.windll.shcore.SetProcessDpiAwareness(2)
    except Exception:
        pass
    import faulthandler

    # Native crashes (audio, speech model) skip Python's error handling; this writes
    # where they happened, so a restart in the log can be traced.
    faulthandler.enable(open(HOME_DIR / "desktop-crash.log", "a"), all_threads=True)  # noqa: SIM115
    load_env()
    if "--open" in sys.argv:  # the shortcut opens the dashboard; starting with Windows does not
        open_hud()
    try:
        AriaApp().run()
    except Exception:
        log.exception("Aria desktop crashed")
        raise


if __name__ == "__main__":
    if "--check" in sys.argv:  # quick self-check, no mic or tray
        assert _HALLUCINATION.match("Thank you.") and not _HALLUCINATION.match(
            "thank you for the help"
        )
        assert _STOP.match("stop") and not _STOP.match("stop the music")
        print("mic:", pick_mic(""), list_mics())
        print("desktop checks ok")
    else:
        main()
