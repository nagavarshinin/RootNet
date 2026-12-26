import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Mic, MicOff, Send, Volume2, VolumeX } from 'lucide-react';
import type { Vehicle } from '../types/domain';

export type OwnerAssistantAction =
  | 'open-booking'
  | 'run-diagnostics'
  | 'tab-home'
  | 'tab-vehicle'
  | 'tab-service'
  | 'tab-profile';

interface VoiceAssistantProps {
  vehicle: Vehicle;
  voiceEnabled?: boolean;
  onToggleVoice?: () => void;
  onAction: (action: OwnerAssistantAction) => Promise<string | void> | string | void;
}

interface SpeechRecognitionResultEventLike {
  results: {
    [index: number]: {
      [index: number]: { transcript: string };
      isFinal: boolean;
    };
    length: number;
  };
}

interface SpeechRecognitionErrorEventLike {
  error: string;
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  continuous: boolean;
  onresult: ((event: SpeechRecognitionResultEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionConstructor = new () => SpeechRecognitionLike;

function getSpeechRecognition(): SpeechRecognitionConstructor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionConstructor;
    webkitSpeechRecognition?: SpeechRecognitionConstructor;
  };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

function getHealthSummary(vehicle: Vehicle): string {
  if (vehicle.healthScore >= 80) {
    return `Your ${vehicle.name} is in great shape with a health score of ${vehicle.healthScore}%.`;
  }
  if (vehicle.healthScore >= 45) {
    return `Your ${vehicle.name} is at ${vehicle.healthScore}%. It needs a checkup soon.`;
  }
  return `Your ${vehicle.name} health score is ${vehicle.healthScore}%. It needs urgent attention.`;
}

export const VoiceAssistant: React.FC<VoiceAssistantProps> = ({
  vehicle,
  voiceEnabled = true,
  onToggleVoice,
  onAction,
}) => {
  const [isListening, setIsListening] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [textInput, setTextInput] = useState('');
  const [reply, setReply] = useState('Tap the mic or ask about your car below.');
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const speechSupported = Boolean(getSpeechRecognition());

  const speak = useCallback(
    (text: string) => {
      if (!voiceEnabled || typeof window === 'undefined' || !('speechSynthesis' in window)) {
        return;
      }
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.rate = 1;
      utterance.pitch = 1;
      window.speechSynthesis.speak(utterance);
    },
    [voiceEnabled]
  );

  const respond = useCallback(
    async (rawText: string) => {
      const cleaned = rawText.trim();
      if (!cleaned) return;

      setTranscript(cleaned);
      setIsProcessing(true);
      setStatusMessage(null);

      const q = cleaned.toLowerCase();
      let responseText = '';

      try {
        if (q.includes('book') || q.includes('appointment') || q.includes('schedule')) {
          responseText = `Sure, opening service booking for your ${vehicle.name}.`;
          await onAction('open-booking');
        } else if (q.includes('check') || q.includes('scan') || q.includes('diagnostic')) {
          const updated = await onAction('run-diagnostics');
          responseText =
            typeof updated === 'string' && updated
              ? updated
              : `Health check complete for ${vehicle.name}.`;
        } else if (q.includes('fault') || q.includes('problem') || q.includes('issue') || q.includes('wrong') || q.includes('battery') || q.includes('alert')) {
          if (vehicle.faults.length === 0) {
            responseText = `Good news — no active problems found on your ${vehicle.name}.`;
          } else {
            const first = vehicle.faults[0];
            responseText = `${vehicle.name} has ${vehicle.faults.length} active issue${vehicle.faults.length > 1 ? 's' : ''}: ${first.title}. ${first.description}`;
          }
        } else if (q.includes('health') || q.includes('score') || q.includes('status') || q.includes('how')) {
          responseText = getHealthSummary(vehicle);
        } else if (q.includes('vehicle tab') || q.includes('open vehicle') || q.includes('my car')) {
          responseText = 'Opening your Vehicle details.';
          await onAction('tab-vehicle');
        } else if (q.includes('service tab') || q.includes('my service') || q.includes('upcoming')) {
          responseText = 'Opening your Service schedule.';
          await onAction('tab-service');
        } else if (q.includes('profile') || q.includes('settings') || q.includes('account')) {
          responseText = 'Opening your Profile settings.';
          await onAction('tab-profile');
        } else if (q.includes('home')) {
          responseText = 'Taking you back to Home.';
          await onAction('tab-home');
        } else if (q.includes('help') || q.includes('what can you do')) {
          responseText = 'You can ask: "How is my car?", "Any problems?", "Run a health check", or "Book service".';
        } else {
          responseText = `${getHealthSummary(vehicle)} Try asking "Any problems?", "Run a check", or "Book service".`;
        }
      } catch (err) {
        responseText = err instanceof Error ? err.message : 'Something went wrong running that request.';
      } finally {
        setReply(responseText);
        setIsProcessing(false);
        speak(responseText);
      }
    },
    [vehicle, onAction, speak]
  );

  useEffect(() => {
    return () => {
      if (recognitionRef.current) {
        recognitionRef.current.stop();
        recognitionRef.current = null;
      }
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  const toggleListening = () => {
    if (isListening) {
      recognitionRef.current?.stop();
      setIsListening(false);
      return;
    }

    const RecognitionCtor = getSpeechRecognition();
    if (!RecognitionCtor) {
      setStatusMessage('Voice mic is not supported in this browser. Type your question below.');
      return;
    }

    try {
      const recognition = new RecognitionCtor();
      recognition.lang = 'en-US';
      recognition.interimResults = true;
      recognition.maxAlternatives = 1;
      recognition.continuous = false;

      let finalTranscript = '';

      recognition.onresult = (event) => {
        let interim = '';
        for (let i = 0; i < event.results.length; i += 1) {
          const result = event.results[i];
          const text = result[0]?.transcript || '';
          if (result.isFinal) {
            finalTranscript += text;
          } else {
            interim += text;
          }
        }
        setTranscript((finalTranscript || interim).trim());
      };

      recognition.onerror = (event) => {
        setIsListening(false);
        if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
          setStatusMessage('Microphone permission denied. Allow mic access or type below.');
        } else if (event.error !== 'aborted') {
          setStatusMessage('Could not hear you clearly. Try again or type below.');
        }
      };

      recognition.onend = () => {
        setIsListening(false);
        recognitionRef.current = null;
        if (finalTranscript.trim()) {
          void respond(finalTranscript);
        }
      };

      recognitionRef.current = recognition;
      setStatusMessage(null);
      setTranscript('');
      setIsListening(true);
      recognition.start();
    } catch {
      setIsListening(false);
      setStatusMessage('Unable to start microphone. Type your question below.');
    }
  };

  const handleSubmitText = (e: React.FormEvent) => {
    e.preventDefault();
    if (!textInput.trim()) return;
    const prompt = textInput;
    setTextInput('');
    void respond(prompt);
  };

  const quickPrompts = [
    "How's my car?",
    'Any problems?',
    'Run a check',
    'Book service',
  ];

  return (
    <div className="bg-gradient-to-r from-accent-primary/20 to-accent-primary/5 p-[1px] rounded-card overflow-hidden">
      <div className="bg-bg-surface p-5 rounded-card flex flex-col gap-3.5">
        <div className="flex justify-between items-center">
          <div className="flex items-center gap-2">
            <div className={`w-2 h-2 rounded-full ${isListening ? 'bg-status-critical animate-ping' : 'bg-accent-primary animate-pulse'}`} />
            <span className="text-text-primary text-xs font-bold uppercase tracking-wider">RootNet Voice</span>
          </div>
          {onToggleVoice && (
            <button
              type="button"
              onClick={onToggleVoice}
              title={voiceEnabled ? 'Mute voice replies' : 'Unmute voice replies'}
              aria-label={voiceEnabled ? 'Mute voice replies' : 'Unmute voice replies'}
              className="p-1.5 rounded-full text-text-secondary hover:text-text-primary hover:bg-bg-primary transition-colors"
            >
              {voiceEnabled ? <Volume2 className="w-4 h-4 text-accent-primary" /> : <VolumeX className="w-4 h-4" />}
            </button>
          )}
        </div>

        <div className="flex items-center justify-between gap-4">
          <div className="flex-1 min-h-[44px] flex flex-col justify-center">
            <p className={`text-sm font-semibold leading-snug transition-colors ${isListening ? 'text-accent-primary' : 'text-text-primary'}`}>
              {isListening ? 'Listening... speak now' : isProcessing ? 'Checking your car...' : reply}
            </p>
            {transcript && (
              <p className="text-xs text-text-secondary mt-1">
                You: &ldquo;{transcript}&rdquo;
              </p>
            )}
            {isListening && (
              <div className="flex gap-1 mt-2 h-3 items-end">
                <div className="w-1 bg-accent-primary rounded-full h-full animate-bounce" style={{ animationDelay: '0ms' }} />
                <div className="w-1 bg-accent-primary rounded-full h-1/2 animate-bounce" style={{ animationDelay: '100ms' }} />
                <div className="w-1 bg-accent-primary rounded-full h-3/4 animate-bounce" style={{ animationDelay: '200ms' }} />
                <div className="w-1 bg-accent-primary rounded-full h-1/4 animate-bounce" style={{ animationDelay: '300ms' }} />
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={toggleListening}
            disabled={isProcessing}
            aria-label={isListening ? 'Stop listening' : 'Start voice assistant'}
            title={speechSupported ? (isListening ? 'Stop listening' : 'Speak to RootNet') : 'Mic unavailable — type below'}
            className={`w-14 h-14 rounded-full flex items-center justify-center transition-all flex-shrink-0 relative focus:outline-none ${
              isListening
                ? 'bg-accent-primary text-bg-primary scale-105'
                : 'bg-bg-primary text-accent-primary border border-accent-primary/30 hover:bg-accent-primary/10'
            }`}
          >
            {isListening && <div className="absolute inset-0 rounded-full border-2 border-accent-primary animate-ping opacity-75" />}
            {isListening ? <MicOff className="w-6 h-6" /> : <Mic className="w-6 h-6" />}
          </button>
        </div>

        {statusMessage && (
          <p className="text-[11px] text-status-warning font-medium">{statusMessage}</p>
        )}

        {/* Quick prompts */}
        <div className="flex flex-wrap gap-1.5">
          {quickPrompts.map((prompt) => (
            <button
              key={prompt}
              type="button"
              onClick={() => void respond(prompt)}
              disabled={isProcessing}
              className="px-2.5 py-1 rounded-pill text-[11px] font-semibold bg-bg-primary text-text-secondary border border-border-subtle hover:border-accent-primary hover:text-text-primary transition-colors"
            >
              {prompt}
            </button>
          ))}
        </div>

        {/* Typed fallback */}
        <form onSubmit={handleSubmitText} className="flex items-center gap-2 pt-1">
          <input
            type="text"
            value={textInput}
            onChange={(e) => setTextInput(e.target.value)}
            placeholder="Or type a question..."
            className="flex-1 bg-bg-primary border border-border-subtle rounded-pill px-3.5 py-2 text-xs text-text-primary placeholder:text-text-secondary focus:outline-none focus:border-accent-primary transition-colors"
          />
          <button
            type="submit"
            disabled={!textInput.trim() || isProcessing}
            aria-label="Send question"
            className="w-8 h-8 rounded-full bg-accent-primary text-bg-primary flex items-center justify-center disabled:opacity-40 hover:bg-opacity-90 transition-opacity flex-shrink-0"
          >
            <Send className="w-3.5 h-3.5" />
          </button>
        </form>
      </div>
    </div>
  );
};
