import * as RNFS from '@dr.pogodin/react-native-fs';
import {makeAutoObservable, observable, runInAction} from 'mobx';

import {modelStore} from '../store';
import {addChronicle, CHRONICLE_TOKENS, chroniclePrompt, unrecorded} from './core/chronicle';
import {addEntry, applyReply, applyRoll, newGame} from './core/engine';
import {buildPrompt, REPLY_TOKENS} from './core/prompt';
import type {Message} from './core/prompt';
import {visibleText} from './core/protocol';
import {MAX_PLAYERS, newHero} from './core/rules';
import {chunkStory} from './core/story';
import type {Difficulty, Game, Hero, Loyalty} from './core/types';
import type {ThemeId} from './ui/theme';
import {speakEntries, stopSpeaking} from './voice';

const FILE = `${RNFS.DocumentDirectoryPath}/dnd-save.json`;

class DndStore {
  game: Game | null = null;
  heroes: Hero[] = [];
  title = 'Новое приключение';
  difficulty: Difficulty = 'normal';
  loyalty: Loyalty = 'fair';
  story: string[] = [];
  guide: string[] = [];
  guideName = '';
  themeId: ThemeId = 'tavern';
  voiceOn = true;
  chronicleOn = true;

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
  private lease: {abort(): void} | null = null;

  constructor() {
    makeAutoObservable<DndStore, 'saving' | 'session' | 'lease'>(this, {
      game: observable.ref,
      heroes: observable.ref,
      story: observable.ref,
      guide: observable.ref,
      saving: false,
      session: false,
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
        runInAction(() => {
          this.game = data.game ?? null;
          this.heroes = data.heroes ?? [];
          this.title = data.title ?? this.title;
          this.difficulty = data.difficulty ?? this.difficulty;
          this.loyalty = data.loyalty ?? this.loyalty;
          this.story = data.story ?? [];
          this.guide = data.guide ?? [];
          this.guideName = data.guideName ?? '';
          this.themeId = data.themeId ?? this.themeId;
          this.voiceOn = data.voiceOn ?? this.voiceOn;
          this.chronicleOn = data.chronicleOn ?? this.chronicleOn;
        });
      }
    } catch (error) {
      console.warn('[dnd] could not load the save', error);
    }
    runInAction(() => {
      this.loaded = true;
    });
  }

  save(): void {
    const data = JSON.stringify({
      game: this.game,
      heroes: this.heroes,
      title: this.title,
      difficulty: this.difficulty,
      loyalty: this.loyalty,
      story: this.story,
      guide: this.guide,
      guideName: this.guideName,
      themeId: this.themeId,
      voiceOn: this.voiceOn,
      chronicleOn: this.chronicleOn,
    });
    // Write beside the save and rename, so a killed app keeps the old one.
    this.saving = this.saving
      .then(async () => {
        await RNFS.writeFile(`${FILE}.tmp`, data, 'utf8');
        if (await RNFS.exists(FILE)) {
          await RNFS.unlink(FILE);
        }
        await RNFS.moveFile(`${FILE}.tmp`, FILE);
      })
      .catch(error => console.warn('[dnd] could not save', error));
  }

  setSetup(patch: Partial<Pick<DndStore, 'title' | 'difficulty' | 'loyalty' | 'themeId' | 'voiceOn' | 'chronicleOn'>>): void {
    Object.assign(this, patch);
    if (patch.voiceOn === false) {
      stopSpeaking();
    }
    this.save();
  }

  setStory(text: string): void {
    this.story = chunkStory(text);
    this.save();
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

  addHero(name: string, player: string, race: string, className: string): void {
    if (this.heroes.length >= MAX_PLAYERS || !name.trim()) {
      return;
    }
    const taken = this.heroes.some(h => h.name.toLowerCase() === name.trim().toLowerCase());
    if (taken) {
      this.error = 'Герой с таким именем уже есть.';
      return;
    }
    const hero = newHero(String(Date.now()), name.trim(), player.trim(), race, className);
    this.heroes = [...this.heroes, {...hero, portrait: this.heroes.length}];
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
    this.game = newGame(this.title, this.difficulty, this.loyalty, this.heroes, this.story, this.guide);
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
    if (!game || this.busy || !text.trim()) {
      return;
    }
    const hero = game.heroes[game.activeHero];
    // Answering in words instead of rolling drops the requested check.
    this.game = addEntry({...game, pending: null}, 'player', hero.name, text.trim());
    this.save();
    this.generate();
  }

  skipCheck(): void {
    if (this.game?.pending && !this.busy) {
      this.game = {...this.game, pending: null};
      this.save();
    }
  }

  submitRoll(die: number): void {
    if (!this.game || this.busy) {
      return;
    }
    const rolled = applyRoll(this.game, die);
    if (rolled) {
      this.game = rolled.game;
      this.save();
      this.generate();
    }
  }

  setActiveHero(index: number): void {
    if (this.game && !this.busy && !this.game.pending) {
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
          const reused = t.cache_n === undefined ? '' : `, повторно использовано ${t.cache_n} токенов`;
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
    stopSpeaking();
    try {
      const messages = buildPrompt(game, this.contextSize());
      const reply = await this.complete(messages, REPLY_TOKENS, partial => {
        if (session === this.session) {
          runInAction(() => {
            this.streaming = visibleText(partial);
          });
        }
      });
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
        speakEntries(next.log.slice(before));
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
