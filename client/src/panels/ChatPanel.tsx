import { PaperPlaneRight } from '@phosphor-icons/react';
import { type FormEvent, useEffect, useRef, useState } from 'react';
import { MAX_CHAT } from '../call/messages';
import type { Chat, ChatLine } from '../call/useChat';
import type { MeetingInfo } from '../call/useMeetingInfo';
import { cx } from '../ui/cx';
import { Panel } from './Panel';

const time = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });
const SAME_GROUP = 2 * 60 * 1000;

export function ChatPanel({ chat, info, onClose }: { chat: Chat; info: MeetingInfo; onClose: () => void }) {
  const list = useRef<HTMLDivElement>(null);
  // scrollTo returns a promise in new browsers, so the effect must not return it.
  useEffect(() => void list.current?.scrollTo({ top: list.current.scrollHeight }), [chat.lines.length]);

  return (
    <Panel title="Chat" onClose={onClose}>
      <div ref={list} role="log" aria-label="Messages" tabIndex={0} className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-3 -outline-offset-2">
        {chat.lines.length === 0 && (
          <p className="text-sm text-muted">Everyone in the call can read messages. They disappear when the call ends.</p>
        )}
        <ol>
          {chat.lines.map((line, index) => (
            <ChatMessage key={line.id} line={line} before={chat.lines[index - 1]} />
          ))}
        </ol>
      </div>
      {info.can.chat ? <Composer onSend={chat.send} /> : <p className="p-5 text-sm text-muted">The host has turned off chat.</p>}
    </Panel>
  );
}

function ChatMessage({ line, before }: { line: ChatLine; before?: ChatLine }) {
  const grouped = before?.from === line.from && line.at - before.at < SAME_GROUP;
  return (
    <li className={grouped ? 'mt-1' : 'mt-4 first:mt-0'}>
      {!grouped && (
        <p className="text-sm">
          <span className="font-semibold">{line.name}</span> <span className="ml-1 text-muted">{time.format(line.at)}</span>
        </p>
      )}
      <p className="whitespace-pre-wrap wrap-anywhere">
        <WithLinks text={line.text} />
      </p>
    </li>
  );
}

/** Makes web addresses clickable. React escapes everything else. */
function WithLinks({ text }: { text: string }) {
  return text.split(/(https?:\/\/[^\s<>"]+[^\s<>".,!?)])/).map((part, index) =>
    index % 2 === 1 ? (
      <a key={index} href={part} target="_blank" rel="noopener noreferrer" className="text-accent underline underline-offset-2">
        {part}
      </a>
    ) : (
      part
    ),
  );
}

function Composer({ onSend }: { onSend: Chat['send'] }) {
  const [text, setText] = useState('');
  const form = useRef<HTMLFormElement>(null);
  const empty = !text.trim();

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!empty && (await onSend(text.trim()))) setText('');
  }

  return (
    <form ref={form} onSubmit={submit} className="p-3">
      <div className="flex items-end rounded-[24px] bg-control has-[textarea:focus-visible]:outline-2 has-[textarea:focus-visible]:outline-accent">
        <textarea
          aria-label="Message everyone"
          placeholder="Message everyone"
          name="message"
          rows={1}
          maxLength={MAX_CHAT}
          value={text}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return;
            event.preventDefault();
            form.current?.requestSubmit();
          }}
          className="field-sizing-content max-h-36 min-h-12 min-w-0 flex-1 resize-none bg-transparent py-3 pl-5 outline-none placeholder:text-muted"
        />
        <button type="submit" aria-label="Send message" disabled={empty} className={cx('flex size-12 shrink-0 items-center justify-center rounded-full', empty ? 'text-muted' : 'text-accent')}>
          <PaperPlaneRight size={22} weight="fill" />
        </button>
      </div>
    </form>
  );
}
