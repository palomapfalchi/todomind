import {
  useMemo,
  useState,
  type FormEvent,
  type KeyboardEvent,
  type RefObject,
} from 'react';
import { CornerDownLeft, Mic, MicOff } from 'lucide-react';
import { getBoxIcon } from '../constants/boxes';
import { parseBatchLines } from '../db/repositories';
import type { TaskList } from '../db/types';
import { useVoiceCapture } from '../hooks/useVoiceCapture';

interface QuickDumpBarProps {
  lists: TaskList[];
  inboxId: number | null;
  inputRef: RefObject<HTMLTextAreaElement | null>;
  onDump: (listId: number, rawText: string) => Promise<number>;
  onVoiceMessage?: (message: string) => void;
}

export function QuickDumpBar({
  lists,
  inboxId,
  inputRef,
  onDump,
  onVoiceMessage,
}: QuickDumpBarProps) {
  const [text, setText] = useState('');
  const [selectedListId, setSelectedListId] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);

  const voice = useVoiceCapture(
    (spoken) => {
      setText((prev) => (prev.trim() ? `${prev.trimEnd()}\n${spoken}` : spoken));
    },
    (errMsg) => onVoiceMessage?.(errMsg)
  );

  const effectiveListId = useMemo(() => {
    if (selectedListId != null && lists.some((l) => l.id === selectedListId)) {
      return selectedListId;
    }
    return inboxId ?? lists[0]?.id ?? null;
  }, [selectedListId, lists, inboxId]);

  const parsedLines = useMemo(() => parseBatchLines(text), [text]);
  const rawLineCount = useMemo(
    () => (text.length === 0 ? 1 : text.split(/\r?\n/).length),
    [text]
  );
  const textareaRows = Math.min(Math.max(rawLineCount, 2), 6);

  const triggerDump = async () => {
    if (effectiveListId == null || parsedLines.length === 0 || saving) return;
    voice.stop();
    setSaving(true);
    try {
      await onDump(effectiveListId, text);
      setText('');
    } finally {
      setSaving(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    await triggerDump();
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      void triggerDump();
    }
  };

  return (
    <section className="quick-dump-panel" aria-label="Despejo rápido">
      <form className="quick-dump-form" onSubmit={handleSubmit}>
        <div className="quick-dump-input-row">
          <textarea
            ref={inputRef}
            className="quick-dump-textarea"
            rows={textareaRows}
            placeholder={
              voice.listening
                ? 'Ouvindo... fale sua ideia (diga "nova linha" para separar itens)'
                : 'Tirar da cabeça...\nPule linha (Enter) para criar várias ações de uma vez'
            }
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={handleKeyDown}
          />

          <div className="quick-dump-btn-col">
            <button
              type="submit"
              className="btn-dump-submit"
              disabled={
                parsedLines.length === 0 || effectiveListId == null || saving
              }
            >
              <CornerDownLeft size={15} />
              <span>
                {parsedLines.length > 1
                  ? `Salvar (${parsedLines.length})`
                  : 'Salvar'}
              </span>
            </button>

            {voice.supported && (
              <button
                type="button"
                className={`btn-voice-capture ${voice.listening ? 'is-listening' : ''}`}
                aria-label={
                  voice.listening ? 'Parar ditado por voz' : 'Ditar por voz'
                }
                title={
                  voice.listening
                    ? 'Parar captura por voz'
                    : 'Ditar ideias por voz (pt-BR)'
                }
                onClick={voice.toggle}
              >
                {voice.listening ? <MicOff size={15} /> : <Mic size={15} />}
                <span>{voice.listening ? 'Ouvindo' : 'Voz'}</span>
              </button>
            )}
          </div>
        </div>

        {voice.interimText && (
          <p className="voice-interim-preview">🎙️ {voice.interimText}...</p>
        )}

        <div className="quick-dump-footer">
          <div
            className="quick-dump-targets"
            role="group"
            aria-label="Caixa de destino"
          >
            {lists.map((list) => {
              if (list.id == null) return null;
              const Icon = getBoxIcon(list.icon);
              const isSelected = list.id === effectiveListId;
              return (
                <button
                  key={list.id}
                  type="button"
                  className={`target-chip ${isSelected ? 'is-selected' : ''}`}
                  data-color={list.color || 'blue'}
                  onClick={() => setSelectedListId(list.id!)}
                >
                  <Icon size={12} />
                  <span>{list.name}</span>
                </button>
              );
            })}
          </div>

          {parsedLines.length > 1 && (
            <span className="quick-dump-hint">
              {parsedLines.length} ações serão criadas
            </span>
          )}
        </div>
      </form>
    </section>
  );
}
