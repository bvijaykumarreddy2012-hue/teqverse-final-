import React from 'react';
import { Mic, MicOff } from 'lucide-react';

interface FloatingVoiceControlWidgetProps {
  isListening: boolean;
  transcript: string;
  interimTranscript: string;
  lastIntent: any;
  voiceFeedbackEnabled: boolean;
  onToggleListening: () => void;
  onToggleVoiceFeedback: (enabled: boolean) => void;
  onOpenVoiceModal: () => void;
  onExecuteSimulatedCommand: (cmd: string) => void;
}

export const FloatingVoiceControlWidget: React.FC<FloatingVoiceControlWidgetProps> = ({
  isListening,
  onOpenVoiceModal
}) => {
  return (
    <div className="fixed bottom-6 right-6 z-40 flex items-center gap-2">
      <button
        type="button"
        onClick={onOpenVoiceModal}
        className={`p-3 rounded-full shadow-lg flex items-center justify-center text-white cursor-pointer transition-all ${
          isListening ? 'bg-rose-600 animate-pulse' : 'bg-gradient-to-r from-sky-600 to-indigo-600 hover:from-sky-500 hover:to-indigo-500'
        }`}
        title="TEQVERSE Voice Control & Assistant"
      >
        {isListening ? <Mic className="w-5 h-5" /> : <MicOff className="w-5 h-5" />}
      </button>
    </div>
  );
};
