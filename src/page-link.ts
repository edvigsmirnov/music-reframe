import {
  type CallMessage,
  type CallName,
  type Calls,
  type FromPage,
  type PageEvent,
  PORT_MESSAGE,
} from "./shared/messages.ts";

const CALL_LIMIT_MS = 10_000;
const CONNECT_LIMIT_MS = 10_000;
const OFFER_AGAIN_MS = 100;

export type PageLink = {
  call<Name extends CallName>(name: Name, send: Calls[Name]["send"]): Promise<Calls[Name]["answer"]>;
  /** Hands over every event of the page, also those from before this call. */
  listen(listener: (event: PageEvent) => void): void;
};

/** Offers a port to the script in the page's world until it answers. Rejects when no answer comes in time. */
export function connectToPage(): Promise<PageLink> {
  return new Promise((resolve, reject) => {
    const offer = () => {
      const channel = new MessageChannel();
      channel.port1.onmessage = ({ data }: MessageEvent<FromPage>) => {
        if (!("event" in data) || data.event !== "connected") return;
        clearInterval(offers);
        clearTimeout(limit);
        resolve(openLink(channel.port1));
      };
      postMessage(PORT_MESSAGE, location.origin, [channel.port2]);
    };
    const offers = setInterval(offer, OFFER_AGAIN_MS);
    const limit = setTimeout(() => {
      clearInterval(offers);
      reject(new Error("no answer from the script in the page"));
    }, CONNECT_LIMIT_MS);
    offer();
  });
}

function openLink(port: MessagePort): PageLink {
  type Waiting = { resolve(answer: unknown): void; reject(error: Error): void };
  const waiting = new Map<number, Waiting>();
  let lastId = 0;
  const unheard: PageEvent[] = [];
  let hear = (event: PageEvent) => {
    unheard.push(event);
  };

  port.onmessage = ({ data }: MessageEvent<FromPage>) => {
    if ("event" in data) return hear(data);
    const call = waiting.get(data.id);
    waiting.delete(data.id);
    if ("error" in data) call?.reject(new Error(data.error));
    else call?.resolve(data.answer);
  };

  return {
    listen(listener) {
      hear = listener;
      for (const event of unheard.splice(0)) listener(event);
    },
    call: (name, send) =>
      new Promise((resolve, reject) => {
        const id = ++lastId;
        const limit = setTimeout(() => {
          waiting.delete(id);
          reject(new Error(`no answer to "${name}" in time`));
        }, CALL_LIMIT_MS);
        waiting.set(id, {
          resolve: (answer) => {
            clearTimeout(limit);
            resolve(answer as Calls[typeof name]["answer"]);
          },
          reject: (error) => {
            clearTimeout(limit);
            reject(error);
          },
        });
        port.postMessage({ id, name, send } as CallMessage);
      }),
  };
}
