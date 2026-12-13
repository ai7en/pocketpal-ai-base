import * as RNFS from '@dr.pogodin/react-native-fs';
import {makeAutoObservable, observable, runInAction} from 'mobx';

import {modelStore} from '../store';
import {addEntry, applyReply, applyRoll, newGame} from './core/engine';
import {buildPrompt, forgotten, REPLY_TOKENS, summaryPrompt, turnTask} from './core/prompt';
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
  themeId: ThemeId = 'tavern';
  voiceOn = true;

  loaded = false;
  busy = false;
  streaming = '';
  error = '';
  /** How fast the last reply was written, for the statistics screen. */
  speed = '';

  private saving: Promise<void> = Promise.resolve();
  /** Grows when the game is replaced or stopped, so late replies are dropped. */
  private session = 0;
  /** Grows only when a game starts or ends; a late summary checks it. */
  private epoch = 0;
  private lease: {abort(): void} | null = null;

  constructor() {
    makeAutoObservable<DndStore, 'saving' | 'session' | 'epoch' | 'lease'>(this, {
      game: observable.ref,
      heroes: observable.ref,
      story: observable.ref,
      saving: false,
      session: false,
      epoch: false,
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
          this.themeId = data.themeId ?? this.themeId;
          this.voiceOn = data.voiceOn ?? this.voiceOn;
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
      themeId: this.themeId,
      voiceOn: this.voiceOn,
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

  setSetup(patch: Partial<Pick<DndStore, 'title' | 'difficulty' | 'loyalty' | 'themeId' | 'voiceOn'>>): void {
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
    this.epoch++;
    this.game = newGame(this.title, this.difficulty, this.loyalty, this.heroes, this.story);
    this.error = '';
    this.save();
    this.generate();
  }

  finish(): void {
    this.stop();
    this.epoch++;
    if (this.game) {
      this.heroes = this.game.heroes;
      this.game = null;
    }
    this.save();
  }

  send(text: string): void {
    const game = this.game;
    if (!game || this.busy || game.pending || !text.trim()) {
      return;
    }
    const hero = game.heroes[game.activeHero];
    this.game = addEntry(game, 'player', hero.name, text.trim());
    this.save();
    this.generate();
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
    system: string,
    user: string,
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
          messages: [
            {role: 'system', content: system},
            {role: 'user', content: user},
          ],
          temperature: 0.8,
          top_p: 0.95,
          n_predict: maxTokens,
          stop: [...(modelStore.activeModel?.stopWords ?? [])],
          enable_thinking: false,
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
          const reused = t.cache_n === undefined ? '' : `, повторно использовано ${t.cache_n} токенов`;
          this.speed = `${t.predicted_per_second!.toFixed(1)} ток/с, ответ за ${Math.round(seconds)} с${reused}`;
        });
      }
      return result.content || result.text;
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
    this.busy = true;
    this.error = '';
    this.streaming = '';
    stopSpeaking();
    try {
      const prompt = buildPrompt(game, turnTask(game), this.contextSize());
      const reply = await this.complete(prompt.system, prompt.user, REPLY_TOKENS, partial => {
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
      // The player can type while the older turns are being retold.
      this.summarize(prompt.oldestId).catch(error =>
        console.warn('[dnd] could not summarise', error),
      );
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

  /** Folds entries that no longer fit the context into the running summary. */
  private async summarize(oldestId: number): Promise<void> {
    const epoch = this.epoch;
    const game = this.game;
    if (!game) {
      return;
    }
    const lost = forgotten(game, oldestId);
    if (lost.length < 4) {
      return;
    }
    const summary = await this.complete(
      'Ты ведёшь летопись игры. Отвечай только пересказом.',
      summaryPrompt(game, lost),
      300,
    );
    if (epoch === this.epoch && this.game && summary) {
      runInAction(() => {
        this.game = {
          ...this.game!,
          summary: visibleText(summary).slice(0, 900),
          summarizedUpTo: lost[lost.length - 1].id,
        };
      });
      this.save();
    }
  }

  /** Asks the model to invent a hero's past. */
  async writeBackstory(id: string): Promise<void> {
    const hero = (this.game?.heroes ?? this.heroes).find(h => h.id === id);
    if (!hero || this.busy) {
      return;
    }
    const session = ++this.session;
    this.busy = true;
    this.error = '';
    try {
      const text = await this.complete(
        'Ты помогаешь создать героя фэнтезийной игры. Отвечай по-русски, только текстом истории.',
        `Придумай историю героя в 3 предложениях: откуда он, чего хочет, чего боится. Имя: ${hero.name}. Раса: ${hero.race}. Класс: ${hero.heroClass}. Приключение: ${this.story[0]?.slice(0, 500) ?? this.title}`,
        220,
      );
      if (session === this.session) {
        if (text === null) {
          runInAction(() => {
            this.error = 'Сначала загрузите модель в меню «Модели».';
          });
        } else {
          this.updateHero(id, {backstory: visibleText(text)});
        }
      }
    } catch (error) {
      runInAction(() => {
        this.error = `Ошибка генерации: ${error instanceof Error ? error.message : String(error)}`;
      });
    } finally {
      if (session === this.session) {
        runInAction(() => {
          this.busy = false;
        });
      }
    }
  }
}

export const dndStore = new DndStore();
