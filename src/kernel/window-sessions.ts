import type { AsyncDisposable, DomainModule } from "./types";

interface Session {
  readonly win: Window;
  readonly attached: Set<DomainModule>;
  closing: boolean;
  tail?: Promise<void>;
}

/**
 * One FIFO per host window. A reopened window waits for its predecessor's
 * teardown, while other windows can finish attaching independently.
 */
export class WindowSessions {
  private readonly sessions = new Map<Window, Session>();
  private readonly disabled = new Set<DomainModule>();
  private calling?: Window;

  constructor(
    private readonly alive: () => boolean,
    private readonly invoke: (operation: AsyncDisposable) => ReturnType<AsyncDisposable>,
    private readonly report: (scope: string, error: unknown) => void,
  ) {}

  private enqueue(session: Session, operation: () => Promise<void>): Promise<void> {
    const previous = session.tail;
    // Publish readiness before the first synchronous host hook can reenter.
    let start!: (completion: Promise<void>) => void;
    const ready = new Promise<void>((resolve) => {
      start = resolve;
    });
    session.tail = ready;
    start(previous ? previous.then(operation, operation) : operation());
    return ready;
  }

  private call(win: Window, operation: AsyncDisposable) {
    const previous = this.calling;
    this.calling = win;
    try {
      return this.invoke(operation);
    }
    finally {
      this.calling = previous;
    }
  }

  // A load/unload callback may itself return the request to close or reopen.
  // Queue that request, but only outside callers can await its completion.
  private join(win: Window, pending: Promise<void>) {
    return this.calling === win ? Promise.resolve() : pending;
  }

  private canAttach(session: Session) {
    return this.alive() && !session.closing && !session.win.closed;
  }

  private async attach(session: Session, domain: DomainModule) {
    if (!this.canAttach(session) || this.disabled.has(domain) || session.attached.has(domain) || !domain.isActive())
      return;
    session.attached.add(domain);
    try {
      await this.call(session.win, () => domain.onMainWindowLoad?.(session.win));
    }
    catch (error) {
      this.report(`windowLoad:${domain.id}`, error);
      await this.detach(session, domain);
    }
  }

  private async detach(session: Session, domain: DomainModule) {
    if (!session.attached.delete(domain))
      return;
    try {
      await this.call(session.win, () => domain.onMainWindowUnload?.(session.win));
    }
    catch (error) {
      this.report(`windowUnload:${domain.id}`, error);
    }
  }

  open(win: Window, domains: Iterable<DomainModule>): Promise<void> {
    if (!this.alive() || !win || win.closed)
      return Promise.resolve();
    const current = this.sessions.get(win);
    if (current && !current.closing)
      return this.join(win, current.tail!);
    const session: Session = { win, attached: new Set(), closing: false, tail: current?.tail };
    this.sessions.set(win, session);
    return this.join(win, this.enqueue(session, async () => {
      for (const domain of domains) {
        if (!this.canAttach(session))
          return;
        await this.attach(session, domain);
      }
    }));
  }

  close(win: Window): Promise<void> {
    const session = this.sessions.get(win);
    if (!session)
      return Promise.resolve();
    if (session.closing)
      return this.join(win, session.tail!);
    session.closing = true;
    return this.join(win, this.enqueue(session, async () => {
      try {
        for (const domain of [...session.attached].reverse())
          await this.detach(session, domain);
      }
      finally {
        if (this.sessions.get(win) === session)
          this.sessions.delete(win);
      }
    }));
  }

  block(domain: DomainModule) {
    this.disabled.add(domain);
  }

  async setEnabled(domain: DomainModule, enabled: boolean) {
    if (enabled)
      this.disabled.delete(domain);
    else
      this.disabled.add(domain);
    const pending = [...this.sessions.values()].map((session) => {
      if (session.closing)
        return session.tail!;
      return this.enqueue(session, () => enabled ? this.attach(session, domain) : this.detach(session, domain));
    });
    await Promise.all(pending);
  }

  async closeAll() {
    await Promise.all([...this.sessions.keys()].map(win => this.close(win)));
    this.disabled.clear();
  }
}
