// The call tool on the page, in a frame closed off from the app: it shares no cookies, storage or session with it and
// may not reach the network (public/_headers). It is written into public/call-tool-frame.html through a message.

import { useEffect, useRef } from 'react';
import { readMessage, type FrameMessage } from '../bridge.ts';

type ToolMessage = Extract<FrameMessage, { type: 'state' | 'summary' }>;

interface CallToolFrameProps {
  title: string;
  html: string;
  /** What the tool is told when it opens, also when the frame loads again. */
  opening: () => unknown;
  /** Told to the tool after it opened, and again whenever it changes. */
  update?: unknown;
  /** Answers "saved" or "failed" to a summary; the tool tells the person. */
  onMessage: (message: ToolMessage) => Promise<'saved' | 'failed' | null>;
}

/** A closed frame has no origin to name, so "*"; only the frame itself is written to. */
function tell(frame: HTMLIFrameElement | null, message: unknown) {
  frame?.contentWindow?.postMessage(message, '*');
}

export function CallToolFrame({ title, html, opening, update, onMessage }: CallToolFrameProps) {
  const frame = useRef<HTMLIFrameElement>(null);
  const latest = useRef({ html, opening, update, onMessage });
  const toolOpen = useRef(false);
  useEffect(() => { latest.current = { html, opening, update, onMessage }; });

  useEffect(() => {
    const send = (message: unknown) => tell(frame.current, message);
    function onWindowMessage(event: MessageEvent) {
      if (event.source === null || event.source !== frame.current?.contentWindow) return;
      const message = readMessage(event.data);
      if (message === null) return;
      if (message.type === 'frameReady') send({ ymt: 'crm', type: 'page', html: latest.current.html });
      else if (message.type === 'toolReady') {
        send(latest.current.opening());
        if (latest.current.update !== undefined) send(latest.current.update);
        toolOpen.current = true;
      } else void latest.current.onMessage(message).then((answer) => { if (answer) send({ ymt: 'crm', type: answer }); });
    }
    window.addEventListener('message', onWindowMessage);
    return () => window.removeEventListener('message', onWindowMessage);
  }, []);

  useEffect(() => { if (toolOpen.current && update !== undefined) tell(frame.current, update); }, [update]);

  return (
    <iframe ref={frame} title={title} src="/call-tool-frame.html" sandbox="allow-scripts allow-popups" allow="fullscreen; clipboard-write"
      // On a phone the frame fills what is left between the top bar (52px) and the tab bar (58px), so only the tool scrolls.
      className="block h-[calc(100dvh-7rem-env(safe-area-inset-bottom))] w-full border-0 md:h-full" />
  );
}
