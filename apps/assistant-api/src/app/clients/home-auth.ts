import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { createHash, randomBytes } from 'node:crypto';
import { isAbsolute } from 'node:path';
import { readLocal, SettingsError } from '../configuration/settings';
import { record } from '../home/home';
import { HOME_CONFIG, type HomeConfig } from '../home/home.config';
import { connectionOrigin } from '../home/origin';
import { homeUser, InvalidHomeSession } from '../home/registry';

export interface Assignment {
  id: string;
  userId: string;
  control: boolean;
  tokenSha256?: string;
}
export interface HomeGrant {
  assignment: Assignment;
  token: string;
  refresh?: string;
  expires: number;
  client?: string;
}
const idPattern = /^[a-z][a-z0-9-]{0,47}$/;
const hash = (value: string) =>
  createHash('sha256').update(value).digest('hex');
const invalid = (): never => {
  throw new SettingsError('Invalid satellite assignments');
};
export function assignments(raw: string, home: HomeConfig): Assignment[] {
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return invalid();
  }
  if (
    !record(data) ||
    data.version !== 1 ||
    Object.keys(data).length !== 2 ||
    !Array.isArray(data.satellites) ||
    !data.satellites.length ||
    data.satellites.length > 32
  )
    return invalid();
  const ids = new Set<string>(),
    keys = new Set<string>();
  return data.satellites.map((entry: unknown) => {
    if (
      !record(entry) ||
      Object.keys(entry).some(
        (k) => !['id', 'userId', 'control', 'tokenSha256'].includes(k),
      )
    )
      return invalid();
    const { id, userId, control = false, tokenSha256 } = entry;
    if (
      typeof id !== 'string' ||
      !idPattern.test(id) ||
      ids.has(id) ||
      typeof userId !== 'string' ||
      !/^[a-f0-9]{32}$/.test(userId) ||
      typeof control !== 'boolean' ||
      (tokenSha256 !== undefined &&
        (typeof tokenSha256 !== 'string' ||
          !/^[a-f0-9]{64}$/.test(tokenSha256) ||
          keys.has(tokenSha256) ||
          tokenSha256 === hash(home.token)))
    )
      return invalid();
    ids.add(id);
    if (tokenSha256) keys.add(tokenSha256);
    return { id, userId, control, tokenSha256 };
  });
}

type Pending = {
  client: string;
  verifier: string;
  expires: number;
  id?: string;
  speech: boolean;
  satellite: boolean;
};
@Injectable()
export class HomeAuth {
  private readonly file = process.env.ASSISTANT_SATELLITES_FILE;
  private readonly pending = new Map<string, Pending>();
  private readonly renewing = new WeakMap<HomeGrant, Promise<void>>();
  private readonly machineTurns = new Map<string, Set<string>>();
  constructor(@Inject(HOME_CONFIG) private readonly home: HomeConfig | null) {
    if (this.file !== undefined) {
      if (
        !this.file ||
        !isAbsolute(this.file) ||
        !home ||
        process.env.API_BIND_HOST !== 'assistant-ingress'
      )
        invalid();
      this.profiles();
    }
  }
  get enabled() {
    return this.file !== undefined;
  }
  private profiles() {
    if (!this.home || !this.file) throw new ForbiddenException();
    return assignments(readLocal(this.file, 65536), this.home);
  }
  private get origin() {
    if (!this.enabled || !this.home) throw new ForbiddenException();
    return this.home.origin;
  }
  start(client: string, input: unknown) {
    if (
      !record(input) ||
      Object.keys(input).some(
        (k) => !['id', 'speech', 'satellite'].includes(k),
      ) ||
      (input.id !== undefined &&
        (typeof input.id !== 'string' || !idPattern.test(input.id))) ||
      typeof input.speech !== 'boolean' ||
      typeof input.satellite !== 'boolean'
    )
      throw new BadRequestException();
    const url = new URL('/auth/authorize', this.origin);
    for (const [state, flow] of this.pending)
      if (flow.expires <= Date.now()) this.pending.delete(state);
    if (this.pending.size >= 32) throw new ServiceUnavailableException();
    const state = randomBytes(32).toString('hex'),
      verifier = randomBytes(32).toString('base64url');
    this.pending.set(state, {
      client,
      id: input.id,
      speech: input.speech,
      satellite: input.satellite,
      verifier,
      expires: Date.now() + 300000,
    });
    url.search = new URLSearchParams({
      response_type: 'code',
      client_id: client,
      redirect_uri: client + 'api/browser/callback',
      state,
      code_challenge_method: 'S256',
      code_challenge: createHash('sha256').update(verifier).digest('base64url'),
    }).toString();
    return { state, url: url.href };
  }
  private async exchange(fields: Record<string, string>) {
    const signal = AbortSignal.timeout(6000);
    const endpoint = await connectionOrigin(this.origin, signal);
    const r = await fetch(endpoint + '/auth/token', {
      method: 'POST',
      redirect: 'error',
      signal,
      body: new URLSearchParams(fields),
    });
    if (!r.ok) throw new UnauthorizedException();
    const data: unknown = await r.json();
    if (
      !record(data) ||
      typeof data.access_token !== 'string' ||
      !/^\S{16,8192}$/.test(data.access_token) ||
      typeof data.expires_in !== 'number' ||
      !Number.isSafeInteger(data.expires_in) ||
      data.expires_in <= 0 ||
      data.expires_in > 86400
    )
      throw new UnauthorizedException();
    return {
      token: data.access_token,
      expires: Date.now() + data.expires_in * 1000,
      refresh:
        typeof data.refresh_token === 'string' ? data.refresh_token : undefined,
    };
  }
  async finish(client: string, state: string, code: string) {
    const flow = this.pending.get(state);
    this.pending.delete(state);
    if (
      !flow ||
      flow.client !== client ||
      flow.expires <= Date.now() ||
      !code ||
      code.length > 1024
    )
      throw new UnauthorizedException();
    const tokens = await this.exchange({
      grant_type: 'authorization_code',
      client_id: client,
      code,
      code_verifier: flow.verifier,
    });
    if (!tokens.refresh) throw new UnauthorizedException();
    try {
      const owner = await this.owner(tokens.token);
      const matches = this.profiles().filter(
        (p) =>
          !p.tokenSha256 &&
          p.userId === owner &&
          (!flow.id || p.id === flow.id),
      );
      if (matches.length !== 1) throw new ForbiddenException();
      const assignment = matches[0];
      return {
        grant: { ...tokens, assignment, client },
        speech: flow.speech,
        satellite: flow.satellite,
      };
    } catch (error) {
      await this.revoke(tokens.refresh);
      throw error;
    }
  }
  private async owner(token: string) {
    try {
      return await homeUser(this.origin, token, AbortSignal.timeout(4000));
    } catch (error) {
      if (error instanceof InvalidHomeSession)
        throw new UnauthorizedException();
      throw new ServiceUnavailableException();
    }
  }
  async revoke(refresh: string) {
    try {
      const signal = AbortSignal.timeout(3000);
      const endpoint = await connectionOrigin(this.origin, signal);
      const result = await fetch(endpoint + '/auth/revoke', {
        method: 'POST',
        body: new URLSearchParams({ token: refresh }),
        signal,
        redirect: 'error',
      });
      if (!result.ok) throw Error();
    } catch {
      console.warn(
        JSON.stringify({
          event: 'satellite.logout',
          outcome: 'remote_revoke_unconfirmed',
        }),
      );
    }
  }
  async verify(grant: HomeGrant) {
    const profile = this.profiles().find((p) => p.id === grant.assignment.id);
    if (
      !profile ||
      JSON.stringify(profile) !== JSON.stringify(grant.assignment)
    )
      throw new UnauthorizedException();
    if (grant.refresh && grant.client && grant.expires < Date.now() + 30000) {
      let work = this.renewing.get(grant);
      if (!work) {
        work = this.exchange({
          grant_type: 'refresh_token',
          refresh_token: grant.refresh,
          client_id: grant.client,
        })
          .then((next) => {
            grant.token = next.token;
            grant.expires = next.expires;
            if (next.refresh) grant.refresh = next.refresh;
          })
          .finally(() => this.renewing.delete(grant));
        this.renewing.set(grant, work);
      }
      await work;
    }
    if ((await this.owner(grant.token)) !== profile.userId)
      throw new UnauthorizedException();
  }
  async machine(header?: string) {
    const token = /^Bearer (\S{16,8192})$/.exec(header ?? '')?.[1];
    if (!token) throw new UnauthorizedException();
    const digest = hash(token);
    const assignment = this.profiles().find((p) => p.tokenSha256 === digest);
    if (!assignment) throw new UnauthorizedException();
    const grant = { assignment, token, expires: Infinity };
    await this.verify(grant);
    return grant;
  }
  claimMachine(grant: HomeGrant, turn: string | undefined) {
    const key = grant.assignment.tokenSha256;
    if (!key) throw new UnauthorizedException();
    if (!this.machineTurns.has(key) && this.machineTurns.size >= 32) {
      const permitted = this.profiles().map((p) => p.tokenSha256);
      for (const id of this.machineTurns.keys())
        if (!permitted.includes(id)) this.machineTurns.delete(id);
    }
    const turns = this.machineTurns.get(key) ?? new Set<string>();
    claimTurn(turns, turn);
    this.machineTurns.set(key, turns);
  }
}
export function claimTurn(
  turns: Set<string>,
  turn: string | string[] | undefined,
) {
  if (
    typeof turn !== 'string' ||
    !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(
      turn,
    )
  )
    throw new BadRequestException();
  if (turns.has(turn)) throw new ConflictException();
  if (turns.size >= 4096) throw new ServiceUnavailableException();
  turns.add(turn);
}
