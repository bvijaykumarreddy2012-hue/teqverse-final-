import React, { useRef } from 'react';
import { Mic, MicOff } from 'lucide-react';

interface FloatingVoiceControlWidgetProps {
  isListening: boolean;
  onOpenVoiceModal: () => void;
  // Additional props passed from App.tsx but maybe unused in widget
  transcript?: string;
  interimTranscript?: string;
  lastIntent?: any;
  voiceFeedbackEnabled?: boolean;
  onToggleListening?: () => void;
  onToggleVoiceFeedback?: (val: boolean) => void;
  onExecuteSimulatedCommand?: (cmd: any) => void;
}

export const FloatingVoiceControlWidget: React.FC<FloatingVoiceControlWidgetProps> = ({
  isListening,
  onOpenVoiceModal,
  ...rest
}) => {
  const widgetRef = useRef<HTMLDivElement>(null);
  const pos = useRef({ x: 24, y: 24 });

  const onDrag = (e: React.PointerEvent) => {
    if (!widgetRef.current) return;
    
    const newX = pos.current.x - e.movementX;
    const newY = pos.current.y - e.movementY;
    
    pos.current = { x: newX, y: newY };
    widgetRef.current.style.right = `${newX}px`;
    widgetRef.current.style.bottom = `${newY}px`;
  };

  return (
    <div
      ref={widgetRef}
      className="fixed z-50 cursor-grab active:cursor-grabbing"
      style={{ right: '24px', bottom: '24px' }}
      onPointerMove={(e) => {
        if (e.buttons === 1) onDrag(e);
      }}
    >
      <button
        type="button"
        onClick={onOpenVoiceModal}
        className={`p-3 rounded-full shadow-lg flex items-center justify-center text-white transition-all ${
          isListening ? 'bg-rose-600 animate-pulse' : 'bg-gradient-to-r from-sky-600 to-indigo-600'
        }`}
        title="TEQVERSE Voice Control"
      >
        {isListening ? <Mic className="w-5 h-5" /> : <MicOff className="w-5 h-5" />}
      </button>
    </div>
  );
};
