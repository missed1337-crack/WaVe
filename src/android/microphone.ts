const LISTEN_MS = 12_000;

export class MicrophoneError extends Error {
  constructor(readonly code: "no_capture") {
    super(code);
  }
}

/** Twelve seconds of what the phone hears, unprocessed: the voice filters of a call would eat the music. */
export async function hearRoom(signal: AbortSignal): Promise<File> {
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
  } catch {
    throw new MicrophoneError("no_capture");
  }
  try {
    signal.throwIfAborted();
    const recorder = new MediaRecorder(stream, { audioBitsPerSecond: 128_000 });
    const pieces: Blob[] = [];
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => recorder.stop(), LISTEN_MS);
      const abort = () => {
        if (recorder.state !== "inactive") recorder.stop();
        reject(signal.reason);
      };
      signal.addEventListener("abort", abort, { once: true });
      const finish = () => {
        clearTimeout(timer);
        signal.removeEventListener("abort", abort);
      };
      recorder.addEventListener("dataavailable", (event) => pieces.push(event.data));
      recorder.addEventListener("stop", () => (finish(), resolve()));
      recorder.addEventListener("error", () => (finish(), reject(new MicrophoneError("no_capture"))));
      recorder.start();
    });
    signal.throwIfAborted();
    const type = recorder.mimeType || "audio/webm";
    return new File(pieces, type.includes("mp4") ? "microphone.m4a" : "microphone.webm", { type });
  } finally {
    for (const track of stream.getTracks()) track.stop();
  }
}
