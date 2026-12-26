import io
import sys
from pathlib import Path

import av
import numpy as np
from faster_whisper import WhisperModel
from faster_whisper.utils import download_model


def decode(data, container):
    with av.open(io.BytesIO(data), format=container, options={"protocol_whitelist": "pipe"}) as audio:
        stream = audio.streams.audio[0]
        if stream.duration and stream.duration * stream.time_base > 1801:
            sys.exit(3)
        mono = av.AudioResampler(format="s16", layout="mono", rate=16000)
        samples = bytearray()
        for frame in audio.decode(stream):
            for chunk in mono.resample(frame):
                samples.extend(chunk.to_ndarray().tobytes())
            if len(samples) > 1800 * 32000:
                sys.exit(3)
        for chunk in mono.resample(None):
            samples.extend(chunk.to_ndarray().tobytes())
        if not samples:
            sys.exit(2)
        if len(samples) > 1800 * 32000:
            sys.exit(3)
        return np.frombuffer(samples, dtype=np.int16).astype(np.float32) / 32768


model_name, container, language = sys.argv[1:]
try:
    waveform = decode(sys.stdin.buffer.read(), container)
except (ValueError, OSError, IndexError, av.FFmpegError):
    sys.exit(2)

folder = Path(model_name)
if not folder.is_dir():
    folder = Path(download_model(model_name, local_files_only=True))
if not (folder / "tokenizer.json").is_file():
    sys.exit(4)
model = WhisperModel(str(folder), device="cpu", compute_type="int8", cpu_threads=4, local_files_only=True)
segments, _ = model.transcribe(
    waveform,
    language=None if language == "auto" else language,
    beam_size=3,
    vad_filter=True,
    condition_on_previous_text=False,
    initial_prompt="以下是简体中文的口述记录。" if language == "zh" else None,
)
print("\n".join(s.text.strip() for s in segments if s.text.strip()))
