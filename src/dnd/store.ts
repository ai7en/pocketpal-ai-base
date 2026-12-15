import * as RNFS from '@dr.pogodin/react-native-fs';
import {makeAutoObservable, observable, runInAction} from 'mobx';
import Share from 'react-native-share';

import {modelStore} from '../store';
import {listCampaigns, parkCampaign, readCampaign, removeCampaign} from './campaigns';
import type {CampaignInfo} from './campaigns';
import {attack, choosePerk, rest, consumeItem, castSkill} from './core/actions';
import {addChronicle, CHRONICLE_TOKENS, chroniclePrompt, unrecorded} from './core/chronicle';
import {inCombat} from './core/combat';
import {buy} from './core/shop';
import {addEntry, applyReply, applyRoll, newGame, nextTurn} from './core/engine';
import type {Adventure, ReadyHero} from './core/presets';
import {asidePrompt, buildPrompt, epiloguePrompt, replyTokens} from './core/prompt';
import type {Message} from './core/prompt';
import {parseReply, visibleText} from './core/protocol';
import {MAX_PLAYERS, newHero} from './core/rules';
import {chunkStory} from './core/story';
import type {Ability, Difficulty, Game, Hero, Length, Loyalty, Plan, Tone} from './core/types';
import {addAnalysis, analysisParts, analysisPrompt, emptyPlan, exportText, isRepeat, markRealDie} from './core/world';
import {roll} from './core/dice';
import {diceFeedback, setAmbience} from './effects';
import type {Ambience} from './effects';
import type {ThemeId} from './ui/theme';
import {DEFAULT_NARRATOR, speakEntries, stopSpeaking} from './voice';

const DEFAULT_TITLE = 'Новое приключение';

/** How long the die tumbles, and how long the result stays on screen. */
export const TUMBLE_MS = 1300;
const HOLD_MS = 1500;

export interface Rolling {
  id: number;
  sides: number;
  value: number;
  label: string;
  bonus?: number;
  dc?: number;
  real: boolean;
}

const FILE = `${RNFS.DocumentDirectoryPath}/dnd-save.json`;
/** The journal, one entry per line: a turn adds a line instead of rewriting all. */
const LOG_FILE = `${RNFS.DocumentDirectoryPath}/dnd-log.jsonl`;
const lines = (log: Game['log']): string => log.map(e => JSON.stringify(e)).join('\n') + (log.length ? '\n' : '');

class DndStore {
  game: Game | null = null;
  heroes: Hero[] = [];
  title = DEFAULT_TITLE;
  difficulty: Difficulty = 'normal';
  loyalty: Loyalty = 'fair';
  story: string[] = [];
  guide: string[] = [];
  guideName = '';
  themeId: ThemeId = 'tavern';
  voiceOn = true;
  chronicleOn = true;
  length: Length = 'normal';
  tone: Tone = 'neutral';
  /** What was found in the story, if it has been analysed. */
  plan: Plan | null = null;
  narrator = DEFAULT_NARRATOR;
  soundsOn = true;
  ambience: Ambience = 'none';
  passPhone = false;
  textScale = 1;
  /** The game's memory of the conversation is stored compressed. */
  compactCache = true;
  /** The die on screen right now, if any. */
  rolling: Rolling | null = null;
  /** Show "where we stopped" after a game is brought back. */
  recap = false;
  /** The epilogue is being written. */
  ending = false;
  campaigns: CampaignInfo[] = [];
  /** The line being typed; other screens may fill it. */
  draft = '';
  /** An answer to a question asked outside the game. */
  aside = '';
  /** Progress of reading the story, empty when idle. */
  analysing = '';

  loaded = false;
  busy = false;
  streaming = '';
  error = '';
  /** How fast the last reply was written, for the statistics screen. */
  speed = '';
  tokensPerSecond = 0;
  /** Hero whose backstory is being written, and why it failed if it did. */
  writingFor = '';
  /** A chronicle record is being written; the game does not wait for it. */
  chronicling = false;
  backstoryError: {id: string; text: string} | null = null;

  private saving: Promise<void> = Promise.resolve();
  /** Grows when the game is replaced or stopped, so late replies are dropped. */
  private session = 0;
  /** A game is being put aside or opened; a second tap must wait. */
  private moving = false;
  /** Journal entries already in the log file; -1 when the file must be rewritten. */
  private logSaved = -1;
  private lastLogId = -1;
  private lease: {abort(): void} | null = null;

  constructor() {
    makeAutoObservable<DndStore, 'saving' | 'session' | 'moving' | 'lease' | 'logSaved' | 'lastLogId'>(this, {
      game: observable.ref,
      heroes: observable.ref,
      story: observable.ref,
      guide: observable.ref,
      saving: false,
      session: false,
      moving: false,
      logSaved: false,
      lastLogId: false,
      lease: false,
    });
  }

  async load(): Promise<void> {
    if (this.loaded) {
      return;
    }
    try {
      if (await RNFS.exists(FILE)) {
        const data = JSON.parse(await RNFS.readFile(FILE, 'utf8'));
        let logSaved = -1;
        // A newer save keeps the journal in its own file; an older one inside.
        if (data.game && typeof data.logCount === 'number') {
          try {
            const text = (await RNFS.exists(LOG_FILE)) ? await RNFS.readFile(LOG_FILE, 'utf8') : '';
            const rows = text.split('\n').filter(Boolean);
            data.game.log = rows.slice(0, data.logCount).map(row => JSON.parse(row));
            // Anything else in the file is left over from a save that was cut short.
            logSaved = rows.length === data.logCount ? data.logCount : -1;
          } catch (error) {
            console.warn('[dnd] could not read the journal', error);
            data.game.log = data.game.log ?? [];
          }
        }
        runInAction(() => {
          this.restore(data);
          this.logSaved = logSaved;
          this.lastLogId = this.game?.log[this.game.log.length - 1]?.id ?? -1;
          this.themeId = data.themeId ?? this.themeId;
          this.voiceOn = data.voiceOn ?? this.voiceOn;
          this.chronicleOn = data.chronicleOn ?? this.chronicleOn;
          this.narrator = data.narrator ?? this.narrator;
          this.soundsOn = data.soundsOn ?? this.soundsOn;
          this.passPhone = data.passPhone ?? this.passPhone;
          this.ambience = data.ambience ?? this.ambience;
          this.textScale = data.textScale ?? this.textScale;
          this.compactCache = data.compactCache ?? this.compactCache;
          this.recap = !!this.game?.chronicle?.length;
        });
        setAmbience(this.ambience);
      }
      const campaigns = await listCampaigns();
      runInAction(() => {
        this.campaigns = campaigns;
      });
    } catch (error) {
      console.warn('[dnd] could not load the save', error);
    }
    runInAction(() => {
      this.loaded = true;
    });
  }

  /** Everything that belongs to one adventure. */
  private snapshot() {
    return {
      game: this.game,
      heroes: this.heroes,
      title: this.title,
      difficulty: this.difficulty,
      loyalty: this.loyalty,
      length: this.length,
      tone: this.tone,
      story: this.story,
      guide: this.guide,
      guideName: this.guideName,
      plan: this.plan,
    };
  }

  private restore(data: Partial<ReturnType<DndStore['snapshot']>>): void {
    // Ids restart with every game, so the old journal file is no use to this one.
    this.logSaved = -1;
    this.game = data.game ?? null;
    this.heroes = data.heroes ?? [];
    this.title = data.title ?? DEFAULT_TITLE;
    this.difficulty = data.difficulty ?? 'normal';
    this.loyalty = data.loyalty ?? 'fair';
    this.length = data.length ?? 'normal';
    this.tone = data.tone ?? 'neutral';
    this.story = data.story ?? [];
    this.guide = data.guide ?? [];
    this.guideName = data.guideName ?? '';
    this.plan = data.plan ?? null;
  }

  save(): void {
    const game = this.game;
    const log = game?.log ?? [];
    const data = JSON.stringify({
      ...this.snapshot(),
      game: game && {...game, log: []},
      logCount: log.length,
      themeId: this.themeId,
      voiceOn: this.voiceOn,
      chronicleOn: this.chronicleOn,
      narrator: this.narrator,
      soundsOn: this.soundsOn,
      passPhone: this.passPhone,
      ambience: this.ambience,
      textScale: this.textScale,
      compactCache: this.compactCache,
    });
    // Write beside the save and rename, so a killed app keeps the old one.
    this.saving = this.saving
      .then(async () => {
        // The journal first: a cut-short save then only leaves extra lines,
        // which the next start ignores.
        const saved = this.logSaved;
        const same = saved >= 0 && saved <= log.length && (saved === 0 || log[saved - 1].id === this.lastLogId);
        if (!same) {
          await RNFS.writeFile(LOG_FILE, lines(log), 'utf8');
        } else if (saved < log.length) {
          await RNFS.appendFile(LOG_FILE, lines(log.slice(saved)), 'utf8');
        }
        this.logSaved = log.length;
        this.lastLogId = log[log.length - 1]?.id ?? -1;
        await RNFS.writeFile(`${FILE}.tmp`, data, 'utf8');
        if (await RNFS.exists(FILE)) {
          await RNFS.unlink(FILE);
        }
        await RNFS.moveFile(`${FILE}.tmp`, FILE);
      })
      .catch(error => console.warn('[dnd] could not save', error));
  }

  setSetup(
    patch: Partial<
      Pick<
        DndStore,
        | 'title' | 'difficulty' | 'loyalty' | 'themeId' | 'voiceOn' | 'chronicleOn'
        | 'length' | 'tone' | 'narrator' | 'soundsOn' | 'passPhone' | 'ambience' | 'textScale' | 'compactCache'
      >
    >,
  ): void {
    Object.assign(this, patch);
    if (patch.voiceOn === false) {
      stopSpeaking();
    }
    if (patch.ambience) {
      setAmbience(patch.ambience);
    }
    // Length and tone can be changed in the middle of a game.
    if (this.game && (patch.length || patch.tone)) {
      this.game = {...this.game, length: this.length, tone: this.tone};
    }
    this.save();
  }

  setStory(text: string): void {
    this.story = chunkStory(text);
    this.plan = null;
    this.save();
  }

  chooseAdventure(adventure: Adventure): void {
    this.title = adventure.title;
    this.story = chunkStory(adventure.story);
    this.plan = adventure.plan;
    this.save();
  }

  addReadyHero(ready: ReadyHero): void {
    this.addHero(ready.name, '', ready.race, ready.heroClass, ready.backstory);
  }

  /** Empty text removes the instructions. Applies to a running game too. */
  setGuide(name: string, text: string): void {
    this.guide = chunkStory(text);
    this.guideName = this.guide.length ? name : '';
    if (this.game) {
      this.game = {...this.game, guide: this.guide};
    }
    this.save();
  }

  addHero(name: string, player: string, race: string, className: string, backstory = ''): void {
    if (this.heroes.length >= MAX_PLAYERS || !name.trim()) {
      return;
    }
    const taken = this.heroes.some(h => h.name.toLowerCase() === name.trim().toLowerCase());
    if (taken) {
      this.error = 'Герой с таким именем уже есть.';
      return;
    }
    const hero = newHero(String(Date.now()), name.trim(), player.trim(), race, className);
    this.heroes = [...this.heroes, {...hero, backstory, portrait: this.heroes.length}];
    this.error = '';
    this.save();
  }

  removeHero(id: string): void {
    this.heroes = this.heroes.filter(h => h.id !== id);
    this.save();
  }

  /** Edits a hero both on the setup list and in the running game. */
  updateHero(id: string, patch: Partial<Hero>): void {
    const edit = (heroes: Hero[]) => heroes.map(h => (h.id === id ? {...h, ...patch} : h));
    this.heroes = edit(this.heroes);
    if (this.game) {
      this.game = {...this.game, heroes: edit(this.game.heroes)};
    }
    this.save();
  }

  start(): void {
    if (this.heroes.length === 0 || this.busy) {
      return;
    }
    this.session++;
    const rested = this.heroes.map(h => ({...h, hp: h.maxHp, used: {}, dead: false, dying: undefined}));
    this.recap = false;
    this.game = newGame(
      this.title,
      this.difficulty,
      this.loyalty,
      rested,
      this.story,
      this.guide,
      this.plan ?? undefined,
      {length: this.length, tone: this.tone},
    );
    this.aside = '';
    this.draft = '';
    this.error = '';
    this.save();
    this.generate();
  }

  finish(): void {
    this.stop();
    if (this.game) {
      this.heroes = this.game.heroes;
      this.game = null;
    }
    this.save();
  }

  send(text: string): void {
    const game = this.game;
    // A requested roll has to be made before anyone moves on.
    if (!game || this.busy || this.rolling || game.pending || !text.trim()) {
      return;
    }
    const hero = game.heroes[game.activeHero];
    if (hero.hp <= 0) {
      return;
    }
    this.recap = false;
    this.game = addEntry(game, 'player', hero.name, text.trim());
    this.save();
    this.generate();
  }

  /** Applies what the app settles itself; true when the master must tell it. */
  private resolve(result: Game, real = false): void {
    const before = this.game!;
    if (result === before) {
      return;
    }
    const next = real ? markRealDie(before, result) : result;
    this.game = next;
    this.save();
    if (next.resolved && next.log.length > before.log.length && (inCombat(before) || next.resolved === 'rest')) {
      this.generate();
    }
  }

  attack(enemyId: number, die: number, real = false): void {
    if (this.game && !this.busy && !this.game.pending) {
      this.resolve(attack(this.game, enemyId, die), real);
    }
  }

  castSkill(
    heroId: string,
    skillId: string,
    target: {enemyId?: number; heroId?: string; die?: number},
    real = false,
  ): void {
    if (this.game && !this.busy && !this.game.pending) {
      this.resolve(castSkill(this.game, heroId, skillId, target), real);
    }
  }

  consumeItem(heroId: string, item: string): void {
    if (this.game && !this.busy && !this.game.pending) {
      this.resolve(consumeItem(this.game, heroId, item));
    }
  }

  rest(): void {
    if (this.game && !this.busy) {
      this.resolve(rest(this.game));
    }
  }

  buy(heroId: string, ware: string): void {
    if (this.game && !this.busy) {
      this.game = buy(this.game, heroId, ware);
      this.save();
    }
  }

  /** The turn of a hero who cannot act; the fallen throw for their lives. */
  passTurn(): void {
    const game = this.game;
    if (game && !this.busy && !game.pending && !inCombat(game)) {
      this.game = nextTurn(game);
      this.save();
    }
  }

  closeRecap(): void {
    this.recap = false;
  }

  async writeEpilogue(): Promise<void> {
    const game = this.game;
    if (!game || this.busy) {
      return;
    }
    const session = ++this.session;
    this.lease?.abort();
    this.busy = true;
    this.ending = true;
    this.error = '';
    stopSpeaking();
    try {
      const reply = await this.complete(epiloguePrompt(game, this.contextSize()), 700);
      if (session !== this.session || !this.game) {
        return;
      }
      const text = reply === null ? '' : visibleText(reply);
      runInAction(() => {
        if (text) {
          this.game = {...this.game!, epilogue: text};
          this.save();
        } else {
          this.error = reply === null ? 'Модель не загружена.' : 'Модель вернула пустой ответ.';
        }
      });
    } catch (error) {
      if (session === this.session) {
        runInAction(() => {
          this.error = `Ошибка генерации: ${error instanceof Error ? error.message : String(error)}`;
        });
      }
    } finally {
      runInAction(() => {
        this.ending = false;
        if (session === this.session) {
          this.busy = false;
        }
      });
    }
  }

  choosePerk(heroId: string, choice: Ability | 'hp'): void {
    const hero = (this.game?.heroes ?? this.heroes).find(h => h.id === heroId);
    if (hero) {
      this.updateHero(heroId, choosePerk(hero, choice));
    }
  }

  /** Hand corrections of anything the master got wrong. */
  editGame(patch: Partial<Pick<Game, 'facts' | 'npcs' | 'quests' | 'chronicle' | 'places'>>): void {
    if (this.game) {
      this.game = {...this.game, ...patch};
      this.save();
    }
  }

  setDraft(text: string): void {
    this.draft = text;
  }

  closeAside(): void {
    this.aside = '';
  }

  speak(entries: Game['log']): void {
    const npcs: Record<string, string> = {};
    for (const n of this.game?.npcs ?? []) {
      if (n.voice) {
        npcs[n.name] = n.voice;
      }
    }
    speakEntries(entries, {narrator: this.narrator, npcs});
  }

  rattle(): void {
    diceFeedback(this.soundsOn);
  }

  /**
   * Throws a die in front of the players. The result is known at once but
   * enters the game only when the die has stopped. A number read from a real
   * die is shown without the tumble.
   */
  throwDie(
    sides: number,
    label: string,
    apply: (value: number) => void,
    real?: number,
    extra?: {bonus?: number; dc?: number},
  ): void {
    if (this.rolling) {
      return;
    }
    const value = real ?? roll(sides);
    const id = Date.now();
    this.rolling = {id, sides, value, label, real: real !== undefined, ...extra};
    if (real === undefined) {
      this.rattle();
    }
    const wait = real === undefined ? TUMBLE_MS + 100 : 300;
    setTimeout(() => {
      apply(value);
      setTimeout(() => {
        runInAction(() => {
          if (this.rolling?.id === id) {
            this.rolling = null;
          }
        });
      }, HOLD_MS);
    }, wait);
  }

  async ask(question: string): Promise<void> {
    const game = this.game;
    if (!game || this.busy || !question.trim()) {
      return;
    }
    const session = ++this.session;
    this.lease?.abort();
    this.busy = true;
    this.error = '';
    this.aside = 'Мастер вспоминает…';
    stopSpeaking();
    try {
      const reply = await this.complete(asidePrompt(game, question.trim(), this.contextSize()), 300, partial => {
        if (session === this.session) {
          runInAction(() => {
            this.aside = visibleText(partial) || this.aside;
          });
        }
      });
      if (session === this.session) {
        runInAction(() => {
          this.aside = reply === null ? 'Модель не загружена.' : visibleText(reply) || 'Мастеру нечего ответить.';
        });
      }
    } catch (error) {
      if (session === this.session) {
        runInAction(() => {
          this.aside = `Не получилось ответить: ${error instanceof Error ? error.message : String(error)}`;
        });
      }
    } finally {
      if (session === this.session) {
        runInAction(() => {
          this.busy = false;
        });
      }
    }
  }

  /** Lets the model list the scenes, goal and characters of the story. */
  async analyse(): Promise<void> {
    if (!this.story.length || this.busy) {
      return;
    }
    const session = ++this.session;
    this.lease?.abort();
    this.busy = true;
    this.error = '';
    const story = this.story;
    const parts = analysisParts(story);
    let plan = emptyPlan();
    try {
      for (let i = 0; i < parts.length; i++) {
        runInAction(() => {
          this.analysing = `Разбираю сюжет: часть ${i + 1} из ${parts.length}`;
        });
        const reply = await this.complete(analysisPrompt(parts[i].text), 400);
        if (session !== this.session || story !== this.story) {
          return;
        }
        if (reply === null) {
          runInAction(() => {
            this.error = 'Чтобы разобрать сюжет, сначала загрузите модель.';
          });
          return;
        }
        plan = addAnalysis(plan, reply, parts[i].chunk);
      }
      runInAction(() => {
        if (plan.scenes.length || plan.npcs.length || plan.goal) {
          this.plan = plan;
          this.save();
        } else {
          this.error = 'Модель не смогла разобрать сюжет. Играть можно и без разбора.';
        }
      });
    } catch (error) {
      if (session === this.session) {
        runInAction(() => {
          this.error = `Ошибка разбора: ${error instanceof Error ? error.message : String(error)}`;
        });
      }
    } finally {
      runInAction(() => {
        this.analysing = '';
        if (session === this.session) {
          this.busy = false;
        }
      });
    }
  }

  async share(): Promise<void> {
    if (!this.game) {
      return;
    }
    try {
      const path = `${RNFS.CachesDirectoryPath}/adventure.txt`;
      await RNFS.writeFile(path, exportText(this.game), 'utf8');
      await Share.open({url: `file://${path}`, type: 'text/plain', filename: 'adventure', failOnCancel: false});
    } catch (error) {
      runInAction(() => {
        this.error = `Не удалось отправить файл: ${error instanceof Error ? error.message : String(error)}`;
      });
    }
  }

  /** Puts the current adventure into the list; false if it could not be written. */
  private async park(): Promise<boolean> {
    try {
      const name = this.game?.title ?? this.title;
      const info = {id: String(Date.now()), name, turn: this.game?.turn ?? 0, date: Date.now()};
      const list = await parkCampaign(info, this.snapshot());
      runInAction(() => {
        this.campaigns = list;
      });
      return true;
    } catch (error) {
      runInAction(() => {
        this.error = `Не удалось отложить партию: ${error instanceof Error ? error.message : String(error)}`;
      });
      return false;
    }
  }

  async shelve(): Promise<void> {
    if (!this.game || this.moving) {
      return;
    }
    this.moving = true;
    this.stop();
    if (await this.park()) {
      runInAction(() => {
        this.restore({});
        this.save();
      });
    }
    this.moving = false;
  }

  async openCampaign(id: string): Promise<void> {
    if (this.moving) {
      return;
    }
    this.moving = true;
    this.stop();
    try {
      const data = await readCampaign(id);
      // Whatever is being prepared or played goes to the list, not away.
      if ((this.game || this.heroes.length || this.story.length) && !(await this.park())) {
        return;
      }
      const list = await removeCampaign(id);
      runInAction(() => {
        this.restore(data);
        this.campaigns = list;
        this.aside = '';
        this.recap = !!this.game?.chronicle?.length;
        this.save();
      });
    } catch (error) {
      runInAction(() => {
        this.error = `Не удалось открыть партию: ${error instanceof Error ? error.message : String(error)}`;
      });
    } finally {
      this.moving = false;
    }
  }

  async deleteCampaign(id: string): Promise<void> {
    const list = await removeCampaign(id);
    runInAction(() => {
      this.campaigns = list;
    });
  }

  submitRoll(die: number, real = false): void {
    if (!this.game || this.busy) {
      return;
    }
    const rolled = applyRoll(this.game, die);
    if (rolled) {
      this.game = real ? markRealDie(this.game, rolled.game) : rolled.game;
      this.save();
      this.generate();
    }
  }

  setActiveHero(index: number): void {
    if (this.game && !this.busy && !this.game.pending && !inCombat(this.game)) {
      this.game = {...this.game, activeHero: index};
      this.save();
    }
  }

  stop(): void {
    this.session++;
    this.lease?.abort();
    this.lease = null;
    this.busy = false;
    this.streaming = '';
    stopSpeaking();
  }

  /** One completion on the loaded model; null when there is no model. */
  private async complete(
    messages: Message[],
    maxTokens: number,
    onText?: (text: string) => void,
  ): Promise<string | null> {
    const session = this.session;
    const lease = await modelStore.acquireGeneration();
    if (!lease) {
      return null;
    }
    // "Stop" may have been pressed while waiting for the model.
    if (session !== this.session) {
      lease.end();
      return null;
    }
    this.lease = lease;
    const abort = () => {
      lease.engine.stopCompletion().catch(() => {});
    };
    lease.signal.addEventListener('abort', abort, {once: true});
    try {
      let partial = '';
      const result = await lease.engine.completion(
        {
          messages,
          temperature: 0.7,
          top_p: 0.95,
          penalty_repeat: 1.05,
          n_predict: maxTokens,
          stop: ['</s>', ...(modelStore.activeModel?.stopWords ?? [])],
          // As the chat does: the model's own template (Gemma 4 needs it),
          // with any reasoning kept out of the text.
          jinja: true,
          reasoning_format: 'auto',
          enable_thinking: false,
          chat_template_kwargs: {enable_thinking: false},
        },
        data => {
          partial += data.token ?? '';
          onText?.(partial);
        },
      );
      const t = result.timings;
      if (onText && t?.predicted_per_second) {
        const seconds = ((t.prompt_ms ?? 0) + (t.predicted_ms ?? 0)) / 1000;
        runInAction(() => {
          this.tokensPerSecond = t.predicted_per_second!;
          const reused =
            t.cache_n === undefined
              ? ''
              : `, из кэша ${t.cache_n} из ${t.cache_n + (t.prompt_n ?? 0)} токенов запроса`;
          this.speed = `${t.predicted_per_second!.toFixed(1)} ток/с, ответ за ${Math.round(seconds)} с${reused}`;
        });
      }
      // "text" still holds the raw markers when the reply was only reasoning.
      return result.content || (result.reasoning_content ? '' : result.text);
    } finally {
      lease.signal.removeEventListener('abort', abort);
      lease.end();
      if (this.lease === lease) {
        this.lease = null;
      }
    }
  }

  private contextSize(): number {
    return modelStore.activeContextSettings?.n_ctx ?? modelStore.contextInitParams.n_ctx;
  }

  async generate(): Promise<void> {
    const game = this.game;
    if (!game || this.busy) {
      return;
    }
    const session = ++this.session;
    // A chronicle record still being written gives way to the game.
    this.lease?.abort();
    this.busy = true;
    this.error = '';
    this.streaming = '';
    this.aside = '';
    stopSpeaking();
    try {
      const messages = buildPrompt(game, this.contextSize());
      const show = (partial: string) => {
        if (session === this.session) {
          runInAction(() => {
            this.streaming = visibleText(partial);
          });
        }
      };
      let reply = await this.complete(messages, replyTokens(game), show);
      // A reply that only says the same again is asked for once more.
      if (reply && session === this.session && isRepeat(game, parseReply(reply).narration)) {
        const last = messages[messages.length - 1];
        const again = [
          ...messages.slice(0, -1),
          {...last, content: `${last.content}\n(Не повторяй уже сказанное: напиши, что изменилось и что нового случилось.)`},
        ];
        reply = (await this.complete(again, replyTokens(game), show)) || reply;
      }
      if (session !== this.session || !this.game) {
        return;
      }
      if (reply === null) {
        runInAction(() => {
          this.error = 'Модель не загружена. Откройте меню «Модели», загрузите модель и нажмите «Повторить».';
        });
        return;
      }
      if (!reply.trim()) {
        runInAction(() => {
          this.error = 'Модель вернула пустой ответ. Нажмите «Повторить».';
        });
        return;
      }
      const before = this.game.log.length;
      const next = applyReply(this.game, reply);
      runInAction(() => {
        this.game = next;
        this.streaming = '';
      });
      this.save();
      if (this.voiceOn) {
        this.speak(next.log.slice(before));
      }
      // The turn is now with the players; write down the past meanwhile.
      setTimeout(() => this.writeChronicle(), 0);
    } catch (error) {
      if (session === this.session) {
        runInAction(() => {
          this.error = `Ошибка генерации: ${error instanceof Error ? error.message : String(error)}`;
        });
      }
    } finally {
      if (session === this.session) {
        runInAction(() => {
          this.busy = false;
          this.streaming = '';
        });
      }
    }
  }

  private async writeChronicle(): Promise<void> {
    const game = this.game;
    const fresh = game && unrecorded(game);
    if (!game || !fresh || !this.chronicleOn || this.busy || this.chronicling) {
      return;
    }
    const session = this.session;
    this.chronicling = true;
    try {
      const reply = await this.complete(chroniclePrompt(game, fresh, this.contextSize()), CHRONICLE_TOKENS);
      // A player who moved on in the meantime made this record stale.
      if (reply && session === this.session && this.game) {
        const next = addChronicle(this.game, fresh, reply);
        runInAction(() => {
          this.game = next;
        });
        this.save();
      }
    } catch (error) {
      console.warn('[dnd] could not write the chronicle', error);
    } finally {
      runInAction(() => {
        this.chronicling = false;
      });
    }
  }

  /** Asks the model to invent a hero's past. */
  async writeBackstory(id: string): Promise<void> {
    const hero = (this.game?.heroes ?? this.heroes).find(h => h.id === id);
    if (!hero || this.writingFor) {
      return;
    }
    const fail = (text: string) =>
      runInAction(() => {
        this.backstoryError = {id, text};
      });
    this.backstoryError = null;
    if (this.busy) {
      fail('Мастер сейчас отвечает. Попробуйте после его ответа.');
      return;
    }
    const session = ++this.session;
    this.lease?.abort();
    this.busy = true;
    this.writingFor = id;
    try {
      const text = await this.complete(
        [
          {role: 'system', content: 'Ты помогаешь создать героя фэнтезийной игры. Отвечай по-русски, только текстом истории.'},
          {role: 'user', content: `Придумай историю героя в 3 предложениях: откуда он, чего хочет, чего боится. Имя: ${hero.name}. Раса: ${hero.race}. Класс: ${hero.heroClass}. Приключение: ${this.story[0]?.slice(0, 500) ?? this.title}`},
        ],
        350,
      );
      if (session !== this.session) {
        return;
      }
      if (text === null) {
        fail('Модель не загружена. Нажмите «Загрузить» в карточке модели вверху экрана.');
      } else if (!visibleText(text)) {
        fail('Модель вернула пустой ответ. Нажмите ещё раз.');
      } else {
        this.updateHero(id, {backstory: visibleText(text)});
      }
    } catch (error) {
      fail(`Ошибка генерации: ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      runInAction(() => {
        this.writingFor = '';
        if (session === this.session) {
          this.busy = false;
        }
      });
    }
  }
}

export const dndStore = new DndStore();
