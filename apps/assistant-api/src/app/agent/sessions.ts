import { HttpException, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { ChatContext } from '../inference/language-model';

const system =
  'You are the local Home Assist chat assistant. Respond conversationally. You cannot inspect or operate devices in chat mode. Never claim to have performed or verified a household action.';
const idleMs = 10 * 60 * 1000;
interface Session {
  history: ChatContext['history'];
  busy: boolean;
  timer?: NodeJS.Timeout;
}

export class ChatSessions {
  private readonly sessions = new Map<string, Session>();
  private get(id: string) {
    const session = this.sessions.get(id);
    if (!session) throw new NotFoundException();
    if (session.busy) throw new HttpException('busy', 429);
    return session;
  }
  end(id: string) {
    const session = this.get(id);
    clearTimeout(session.timer);
    this.sessions.delete(id);
  }
  clear() {
    for (const session of this.sessions.values()) clearTimeout(session.timer);
    this.sessions.clear();
  }
  async turn(
    requested: string | undefined,
    message: string,
    generate: (context: ChatContext) => Promise<string>,
  ) {
    if (requested === undefined)
      return { text: await generate({ system, history: [] }) };
    if (requested === 'new' && this.sessions.size >= 32)
      throw new HttpException('busy', 429);
    const id = requested === 'new' ? randomUUID() : requested;
    const session: Session =
      requested === 'new' ? { busy: false, history: [] } : this.get(id);
    clearTimeout(session.timer);
    session.busy = true;
    this.sessions.set(id, session);
    try {
      const text = await generate({ system, history: session.history });
      const history: ChatContext['history'][number][] = [
        ...session.history,
        { role: 'user', content: message },
        { role: 'assistant', content: text },
      ];
      while (
        history.length > 8 ||
        history.reduce((n, m) => n + m.content.length, 0) > 24576
      )
        history.splice(0, 2);
      session.history = history;
      return { text, sessionId: id };
    } finally {
      session.busy = false;
      if (!session.history.length) this.sessions.delete(id);
      else if (this.sessions.has(id))
        session.timer = setTimeout(
          () => this.sessions.delete(id),
          idleMs,
        ).unref();
    }
  }
}
