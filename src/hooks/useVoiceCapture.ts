import { useCallback, useEffect, useRef, useState } from 'react';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: SpeechRecognitionResultLike;
  };
}

interface SpeechRecognitionErrorEventLike {
  error: string;
}

interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onstart: (() => void) | null;
  onresult: ((e: SpeechRecognitionEventLike) => void) | null;
  onerror: ((e: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

function formatVoiceTranscript(raw: string): string {
  const cleaned = raw
    .trim()
    .replace(
      /\s*(?:nova linha|próxima linha|proxima linha|próximo item|proximo item|pular linha)\s*/gi,
      '\n'
    )
    .replace(/\n{2,}/g, '\n')
    .trim();

  if (!cleaned) return '';
  return cleaned
    .split('\n')
    .map((line) => {
      const t = line.trim();
      if (!t) return '';
      return t.charAt(0).toUpperCase() + t.slice(1);
    })
    .filter(Boolean)
    .join('\n');
}

export interface VoiceCaptureController {
  supported: boolean;
  listening: boolean;
  interimText: string;
  toggle: () => void;
  stop: () => void;
}

export function useVoiceCapture(
  onFinalText: (text: string) => void,
  onError?: (message: string) => void
): VoiceCaptureController {
  const supported = getSpeechRecognitionCtor() !== null;
  const [listening, setListening] = useState(false);
  const [interimText, setInterimText] = useState('');

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const onFinalRef = useRef(onFinalText);
  onFinalRef.current = onFinalText;
  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;

  const stop = useCallback(() => {
    try {
      recognitionRef.current?.stop();
    } catch {
      // ignora se já parado
    }
    setListening(false);
    setInterimText('');
  }, []);

  const start = useCallback(() => {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      onErrorRef.current?.(
        'Captura por voz não está disponível neste navegador (use Chrome no celular ou PC).'
      );
      return;
    }

    try {
      recognitionRef.current?.abort();
    } catch {
      // ignora
    }

    const recognition = new Ctor();
    recognition.lang = 'pt-BR';
    recognition.continuous = false;
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;

    recognition.onstart = () => {
      setListening(true);
      setInterimText('');
    };

    recognition.onresult = (event) => {
      let interim = '';
      let finalChunk = '';

      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const result = event.results[i];
        const transcript = result[0]?.transcript ?? '';
        if (result.isFinal) {
          finalChunk += `${transcript} `;
        } else {
          interim += transcript;
        }
      }

      setInterimText(interim.trim());

      const formatted = formatVoiceTranscript(finalChunk);
      if (formatted) {
        onFinalRef.current(formatted);
        setInterimText('');
      }
    };

    recognition.onerror = (event) => {
      setListening(false);
      setInterimText('');
      if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
        onErrorRef.current?.('Permissão de microfone negada no navegador.');
      } else if (event.error === 'no-speech') {
        onErrorRef.current?.('Nenhuma fala detectada. Tente novamente.');
      } else if (event.error !== 'aborted') {
        onErrorRef.current?.('Não foi possível capturar o áudio agora.');
      }
    };

    recognition.onend = () => {
      setListening(false);
      setInterimText('');
    };

    recognitionRef.current = recognition;
    try {
      recognition.start();
    } catch {
      setListening(false);
      onErrorRef.current?.('Não foi possível iniciar o microfone.');
    }
  }, []);

  const toggle = useCallback(() => {
    if (listening) stop();
    else start();
  }, [listening, start, stop]);

  useEffect(() => {
    return () => {
      try {
        recognitionRef.current?.abort();
      } catch {
        // ignora
      }
    };
  }, []);

  return {
    supported,
    listening,
    interimText,
    toggle,
    stop,
  };
}
