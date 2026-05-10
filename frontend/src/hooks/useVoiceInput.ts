import { useCallback, useEffect, useRef, useState } from "react";

type RecognitionCtor = new () => {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onstart?: (() => void) | null;
  onresult?: ((event: SpeechResultEvent) => void) | null;
  onerror?: ((event: SpeechRecognitionErrorEvent) => void) | null;
  onend?: (() => void) | null;
};

type SpeechResultEvent = {
  results: ArrayLike<{ 0?: { transcript: string } | undefined }>;
};

type SpeechRecognitionErrorEvent = {
  error?: string;
  message?: string;
};

function getRecognitionCtor(): RecognitionCtor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as {
    SpeechRecognition?: RecognitionCtor;
    webkitSpeechRecognition?: RecognitionCtor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

type VoiceInputStatus = "idle" | "listening" | "unsupported" | "error";

export type VoiceInputState = {
  status: VoiceInputStatus;
  transcript: string;
  error: string | null;
};

function recognitionErrorMessage(event: SpeechRecognitionErrorEvent): string {
  switch (event.error) {
    case "not-allowed":
    case "service-not-allowed":
      return "Microphone permission is blocked for this site.";
    case "no-speech":
      return "No speech was detected. Try again closer to the microphone.";
    case "audio-capture":
      return "No microphone was found.";
    case "network":
      return "Speech recognition needs a working network connection in this browser.";
    case "aborted":
      return "Voice input was stopped.";
    default:
      return event.message || "Speech recognition failed. Try again.";
  }
}

export function useVoiceInput(language = "en-US") {
  const [state, setState] = useState<VoiceInputState>({
    status: getRecognitionCtor() ? "idle" : "unsupported",
    transcript: "",
    error: null,
  });
  const recRef = useRef<InstanceType<RecognitionCtor> | null>(null);

  useEffect(() => {
    const Ctor = getRecognitionCtor();
    if (!Ctor) {
      setState({
        status: "unsupported",
        transcript: "",
        error: "Voice input is not supported in this browser.",
      });
      return;
    }
    const r = new Ctor();
    r.lang = language;
    r.continuous = false;
    r.interimResults = false;
    r.onstart = () =>
      setState({ status: "listening", transcript: "", error: null });
    r.onresult = (event: SpeechResultEvent) => {
      const text = event.results[0]?.[0]?.transcript ?? "";
      setState({ status: "idle", transcript: text.trim(), error: null });
    };
    r.onerror = (event: SpeechRecognitionErrorEvent) =>
      setState({
        status: "error",
        transcript: "",
        error: recognitionErrorMessage(event),
      });
    r.onend = () =>
      setState((s) =>
        s.status === "listening" ? { ...s, status: "idle" } : s
      );
    recRef.current = r;
    return () => {
      r.abort();
      if (recRef.current === r) recRef.current = null;
    };
  }, [language]);

  const startListening = useCallback(() => {
    const r = recRef.current;
    if (!r) {
      setState({
        status: "unsupported",
        transcript: "",
        error: "Voice input is not supported in this browser.",
      });
      return;
    }
    try {
      r.start();
      setState({ status: "listening", transcript: "", error: null });
    } catch {
      try {
        r.abort();
        r.start();
        setState({ status: "listening", transcript: "", error: null });
      } catch {
        setState({
          status: "error",
          transcript: "",
          error: "Voice input could not be started. Try again.",
        });
      }
    }
  }, []);

  const stopListening = useCallback(() => {
    recRef.current?.stop();
    setState((s) =>
      s.status === "listening" ? { ...s, status: "idle" } : s
    );
  }, []);

  return { ...state, startListening, stopListening };
}
