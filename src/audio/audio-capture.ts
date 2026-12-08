export interface AudioInputInfo {
  id: string;
  name: string;
}

export interface CapturedAudio {
  blob: Blob;
  mimeType: string;
}

const preferredMimeTypes = [
  'audio/webm;codecs=opus',
  'audio/webm',
] as const;

function recordingMimeType(): string | undefined {
  return preferredMimeTypes.find((type) => MediaRecorder.isTypeSupported(type));
}

export class AudioCapture {
  private stream: MediaStream | null = null;
  private recorder: MediaRecorder | null = null;
  private chunks: Blob[] = [];
  private stopPromise: Promise<CapturedAudio> | null = null;
  private resolveStop: ((audio: CapturedAudio) => void) | null = null;
  private rejectStop: ((error: Error) => void) | null = null;

  async connect(deviceId?: string): Promise<AudioInputInfo[]> {
    this.closeStream();
    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        ...(deviceId ? { deviceId: { exact: deviceId } } : {}),
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
      },
      video: false,
    });
    return this.inputs();
  }

  async inputs(): Promise<AudioInputInfo[]> {
    const devices = await navigator.mediaDevices.enumerateDevices();
    return devices
      .filter((device) => device.kind === 'audioinput')
      .map((device) => ({
        id: device.deviceId,
        name: device.label || 'Audio input',
      }));
  }

  start(): void {
    if (!this.stream) throw new Error('Connect an audio input first.');
    if (this.recorder?.state === 'recording') throw new Error('Audio is already recording.');

    this.chunks = [];
    const mimeType = recordingMimeType();
    const recorder = new MediaRecorder(
      this.stream,
      mimeType ? { mimeType, audioBitsPerSecond: 160_000 } : undefined,
    );
    this.recorder = recorder;
    this.stopPromise = new Promise((resolve, reject) => {
      this.resolveStop = resolve;
      this.rejectStop = reject;
    });
    recorder.ondataavailable = (event) => {
      if (event.data.size > 0) this.chunks.push(event.data);
    };
    recorder.onerror = () => {
      this.rejectStop?.(new Error('The browser could not record the audio input.'));
      this.resetRecording();
    };
    recorder.onstop = () => {
      const finalType = recorder.mimeType || mimeType || 'audio/webm';
      this.resolveStop?.({
        blob: new Blob(this.chunks, { type: finalType }),
        mimeType: finalType,
      });
      this.resetRecording();
    };
    recorder.start();
  }

  async stop(): Promise<CapturedAudio> {
    if (!this.recorder || this.recorder.state !== 'recording' || !this.stopPromise) {
      throw new Error('Audio is not recording.');
    }
    const result = this.stopPromise;
    this.recorder.stop();
    return result;
  }

  disconnect(): void {
    if (this.recorder?.state === 'recording') this.recorder.stop();
    this.closeStream();
  }

  private closeStream(): void {
    for (const track of this.stream?.getTracks() ?? []) track.stop();
    this.stream = null;
  }

  private resetRecording(): void {
    this.recorder = null;
    this.chunks = [];
    this.stopPromise = null;
    this.resolveStop = null;
    this.rejectStop = null;
  }
}
