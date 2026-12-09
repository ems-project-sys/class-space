import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { getWarsawDateString } from '../common/utils/date.util';
import { PrismaService } from '../prisma.service';
import { RoomsService, type Room } from '../rooms/rooms.service';

export interface RoomAssistantFilters {
  needsProjector: boolean;
  type: string | null;
  capacity: number | null;
  floor: number | null;
  equipmentKeyword: string | null;
  date: string | null;
  startTime: string | null;
  duration: number | null;
}

export interface AssistantResponse {
  success: true;
  filters: RoomAssistantFilters;
  navigationHint: string | null;
  suggestedRooms: Room[];
  message: string;
  meta: {
    provider: 'rules' | 'llm' | 'rules-fallback';
    latencyMs: number;
  };
}

// Pomieszczenia nierezerwacyjne budynku TO (WSB Merito Gdynia, bez TEB)
const BUILDING_TO_DIRECTORY: Array<{ keywords: string[]; answer: string }> = [
  {
    keywords: ['administracj', 'pwn2'],
    answer: 'Dział Administracji znajduje się w budynku TO, piętro -1, pokój PWN2.',
  },
  {
    keywords: ['kancelari', 'rekrutacj'],
    answer: 'Kancelaria oraz Biuro Rekrutacji znajdują się w budynku TO, piętro 0 (parter), pokój 1.',
  },
  {
    keywords: ['dyrektor'],
    answer: 'Biuro Dyrektora znajduje się w budynku TO, piętro 0, pokój 1A.',
  },
  {
    keywords: ['bos', 'obsługi studenta', 'obslugi studenta'],
    answer: 'Biuro Obsługi Studenta (BOS) znajduje się w budynku TO, piętro 0, pokój 2 (Kierownik BOS – pokój 7).',
  },
  {
    keywords: ['pokój dydaktyczny', 'pokoj dydaktyczny'],
    answer: 'Pokój Dydaktyczny znajduje się w budynku TO, piętro 0, pokój 4.',
  },
  {
    keywords: ['dostępnośc', 'dostepnosc', 'biuro karier', 'karier'],
    answer: 'Uniwersyteckie Centrum Dostępności oraz Biuro Karier znajdują się w budynku TO, piętro 0, pokój 4A.',
  },
  {
    keywords: ['dziekan'],
    answer: 'Biuro Dziekana znajduje się w budynku TO, piętro 0, pokój 6.',
  },
  {
    keywords: ['kantyn', 'jedzen', 'obiad', 'kawa'],
    answer: 'Kantyna znajduje się w budynku TO, piętro 0, pokój 11.',
  },
  {
    keywords: ['strefa studenta'],
    answer: 'Strefa Studenta znajduje się w budynku TO, piętro 0, pokój 12.',
  },
  {
    keywords: ['bibliotek', 'książk', 'ksiazk'],
    answer: 'Biblioteka znajduje się w budynku TO, piętro 0, pokój 13.',
  },
  {
    keywords: ['marketing'],
    answer: 'Dział Marketingu znajduje się w budynku TO, piętro 1, pokój 117.',
  },
];

@Injectable()
export class AiService {
  private readonly logger = new Logger(AiService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly roomsService: RoomsService,
    private readonly config: ConfigService,
  ) {}

  async analyzePrompt(
    prompt: string,
    userId?: string,
    context?: { date?: string; startTime?: string; endTime?: string },
  ): Promise<AssistantResponse> {
    const trimmed = prompt?.trim();
    if (!trimmed) {
      throw new BadRequestException('Wpisz treść zapytania dla asystenta.');
    }
    if (trimmed.length > 500) {
      throw new BadRequestException('Zapytanie nie może przekraczać 500 znaków.');
    }

    const startedAt = Date.now();
    let provider: 'rules' | 'llm' | 'rules-fallback' = 'rules';
    let filters: RoomAssistantFilters;
    let errorMessage: string | null = null;

    const llmApiKey = this.config.get<string>('AI_API_KEY');
    const llmApiUrl =
      this.config.get<string>('AI_API_URL') ||
      'https://api.openai.com/v1/chat/completions';
    const llmModel = this.config.get<string>('AI_MODEL') || 'gpt-4o-mini';

    try {
      if (llmApiKey) {
        try {
          filters = await this.parseWithLlm(trimmed, llmApiUrl, llmApiKey, llmModel);
          provider = 'llm';
        } catch (err) {
          this.logger.warn(
            `LLM fallback to deterministic parser: ${err instanceof Error ? err.message : 'unknown'}`,
          );
          filters = this.parseWithRules(trimmed);
          provider = 'rules-fallback';
          errorMessage = err instanceof Error ? err.message : 'LLM error';
        }
      } else {
        filters = this.parseWithRules(trimmed);
      }

      const navigationHint = this.matchDirectoryHint(trimmed);

      const safeContextDate =
        context?.date && /^\d{4}-\d{2}-\d{2}$/.test(context.date)
          ? context.date
          : null;
      const safeContextStart =
        context?.startTime && /^\d{2}:\d{2}$/.test(context.startTime)
          ? context.startTime
          : null;
      const safeContextEnd =
        context?.endTime && /^\d{2}:\d{2}$/.test(context.endTime)
          ? context.endTime
          : null;

      const queryDate = filters.date || safeContextDate || getWarsawDateString();
      const queryStart = filters.startTime || safeContextStart || '08:00';
      const queryEnd =
        filters.startTime || filters.duration
          ? this.addMinutes(queryStart, filters.duration || 90)
          : safeContextEnd || '09:30';

      const suggestedRooms = await this.roomsService.getAvailableRooms(
        queryDate,
        queryStart,
        queryEnd,
        {
          floor: filters.floor ?? undefined,
          minCapacity: filters.capacity ?? undefined,
          needsProjector: filters.needsProjector || undefined,
          type: filters.type ?? undefined,
          equipmentKeyword: filters.equipmentKeyword ?? undefined,
        },
      );

      const latencyMs = Date.now() - startedAt;

      await this.recordMetric({
        userId,
        prompt: trimmed,
        provider,
        status: errorMessage ? 'DEGRADED' : 'SUCCESS',
        latencyMs,
        matchedRooms: suggestedRooms.length,
        errorMessage,
      });

      const message = navigationHint
        ? navigationHint
        : suggestedRooms.length > 0
          ? `Znaleziono ${suggestedRooms.length} pasujących sal w budynku TO.`
          : 'Rozpoznano parametry, ale w wybranym terminie brak wolnych sal o tych kryteriach.';

      return {
        success: true,
        filters,
        navigationHint,
        suggestedRooms,
        message,
        meta: {
          provider,
          latencyMs,
        },
      };
    } catch (error) {
      const latencyMs = Date.now() - startedAt;
      await this.recordMetric({
        userId,
        prompt: trimmed,
        provider,
        status: 'ERROR',
        latencyMs,
        matchedRooms: 0,
        errorMessage: error instanceof Error ? error.message : 'Unknown error',
      });
      throw error;
    }
  }

  parseWithRules(prompt: string): RoomAssistantFilters {
    const lower = prompt.toLocaleLowerCase('pl-PL');

    // Wykrywanie typu sali
    let type: string | null = null;
    if (lower.includes('aul') || lower.includes('wykład') || lower.includes('wyklad')) {
      type = 'Aula';
    } else if (
      lower.includes('komputer') ||
      lower.includes('pc') ||
      lower.includes('programow') ||
      lower.includes('aplikacj') ||
      lower.includes('elektronik') ||
      lower.includes('cyfrow') ||
      lower.includes('inżynier') ||
      lower.includes('inzynier')
    ) {
      type = 'Lab. Komputerowe';
    } else if (
      lower.includes('vr') ||
      lower.includes('logist') ||
      lower.includes('kryminalist') ||
      lower.includes('rfid') ||
      lower.includes('film') ||
      lower.includes('studio') ||
      lower.includes('specjalist')
    ) {
      type = 'Pracownia Specjalistyczna';
    } else if (
      lower.includes('ćwicz') ||
      lower.includes('cwicz') ||
      lower.includes('dydaktycz')
    ) {
      type = 'Sala Ćwiczeniowa';
    }

    // Wykrywanie specjalizacji / wyposażenia
    let equipmentKeyword: string | null = null;
    if (lower.includes('vr') || lower.includes('wirtualn')) {
      equipmentKeyword = 'VR';
    } else if (lower.includes('logist')) {
      equipmentKeyword = 'Logistyki';
    } else if (lower.includes('kryminalist')) {
      equipmentKeyword = 'kryminalistyczna';
    } else if (lower.includes('rfid')) {
      equipmentKeyword = 'RFID';
    } else if (lower.includes('film') || lower.includes('studio')) {
      equipmentKeyword = 'Studio filmowe';
    } else if (lower.includes('elektronik') || lower.includes('cyfrow')) {
      equipmentKeyword = 'Elektronika';
    } else if (lower.includes('aplikacj')) {
      equipmentKeyword = 'Projektowanie aplikacji';
    } else if (lower.includes('mikrofon') || lower.includes('nagłośn') || lower.includes('naglosn')) {
      equipmentKeyword = 'Nagłośnienie';
    }

    // Wykrywanie piętra
    let floor: number | null = null;
    if (lower.includes('-1') || lower.includes('piwnic') || lower.includes('przyziem')) {
      floor = -1;
    } else if (lower.includes('parter') || /pi[eę]tr[oa]?\s*0\b/.test(lower)) {
      floor = 0;
    } else if (
      /1\s*\.?\s*pi[eę]tr/.test(lower) ||
      /pi[eę]tr[oa]?\s*1\b/.test(lower) ||
      lower.includes('pierwsze piętro') ||
      lower.includes('pierwszym piętrze')
    ) {
      floor = 1;
    } else if (
      /2\s*\.?\s*pi[eę]tr/.test(lower) ||
      /pi[eę]tr[oa]?\s*2\b/.test(lower) ||
      lower.includes('drugie piętro') ||
      lower.includes('drugim piętrze')
    ) {
      floor = 2;
    }

    // Wykrywanie daty (YYYY-MM-DD, dziś, jutro, pojutrze w strefie Europe/Warsaw)
    let date: string | null = null;
    const explicitDate = lower.match(/\b(\d{4}-\d{2}-\d{2})\b/);
    if (explicitDate) {
      date = explicitDate[1];
    } else if (lower.includes('pojutrze')) {
      date = getWarsawDateString(2);
    } else if (lower.includes('jutro')) {
      date = getWarsawDateString(1);
    } else if (lower.includes('dziś') || lower.includes('dzis') || lower.includes('dzisiaj')) {
      date = getWarsawDateString(0);
    }

    // Wykrywanie godziny rozpoczęcia
    let startTime: string | null = null;
    const timeMatch =
      lower.match(/(?:o|od|godz\.?)\s*(\d{1,2})[:.](\d{2})/) ||
      lower.match(/\b(\d{1,2}):(\d{2})\b/) ||
      lower.match(/(?:o|od|godz\.?)\s*(\d{1,2})\b/);
    if (timeMatch) {
      const hh = Number.parseInt(timeMatch[1], 10);
      const mm = timeMatch[2] ? Number.parseInt(timeMatch[2], 10) : 0;
      if (hh >= 7 && hh <= 21 && mm >= 0 && mm < 60) {
        startTime = `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
      }
    }

    // Wykrywanie czasu trwania
    let duration: number | null = null;
    if (/180\s*min|3\s*godz|2\s*bloki/.test(lower)) {
      duration = 180;
    } else if (/90\s*min|1[.,]5\s*godz|półtorej|poltorej/.test(lower)) {
      duration = 90;
    } else if (/45\s*min|1\s*godz/.test(lower)) {
      duration = 45;
    }

    // Wykrywanie liczby osób (unika mylenia z godziną, piętrem, datą i numerem sali)
    let capacity: number | null = null;
    const capExplicit =
      lower.match(/(?:dla|min\.?|minimum|ok\.?|około|okolo|na)\s*(\d{1,3})\s*(?:os[oó]b|student|miejsc|ludzi|uczestnik)/) ||
      lower.match(/(\d{1,3})\s*(?:os[oó]b|student|miejsc|stanowisk)/);
    if (capExplicit) {
      capacity = Number.parseInt(capExplicit[1], 10);
    } else {
      const cleanedForNumber = lower
        .replace(/\d{4}-\d{2}-\d{2}/g, ' ')
        .replace(/(?:o|od|godz\.?)\s*\d{1,2}(?:[:.]\d{2})?/g, ' ')
        .replace(/\b\d{1,2}:\d{2}\b/g, ' ')
        .replace(/(?:sal[aiyęe]|pok[oó]j|nr\.?|aula)\s*\d{1,3}(?:\/\d{1,3})?/g, ' ')
        .replace(/pi[eę]tr[oa]?\s*-?\d/g, ' ')
        .replace(/-1\b/g, ' ')
        .replace(/(?:45|90|180)\s*min/g, ' ');
      const fallbackNum = cleanedForNumber.match(/\b(\d{1,3})\b/);
      if (fallbackNum) {
        const parsed = Number.parseInt(fallbackNum[1], 10);
        if (parsed >= 5 && parsed <= 300) {
          capacity = parsed;
        }
      }
    }

    return {
      needsProjector:
        lower.includes('rzutnik') || lower.includes('projektor'),
      type,
      capacity,
      floor,
      equipmentKeyword,
      date,
      startTime,
      duration,
    };
  }

  private matchDirectoryHint(prompt: string): string | null {
    const lower = prompt.toLocaleLowerCase('pl-PL');
    for (const entry of BUILDING_TO_DIRECTORY) {
      if (entry.keywords.some((kw) => lower.includes(kw))) {
        return entry.answer;
      }
    }
    return null;
  }

  private async parseWithLlm(
    prompt: string,
    apiUrl: string,
    apiKey: string,
    model: string,
  ): Promise<RoomAssistantFilters> {
    const today = getWarsawDateString();
    const response = await fetch(apiUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        temperature: 0,
        response_format: { type: 'json_object' },
        messages: [
          {
            role: 'system',
            content: `Jesteś parserem zapytań o sale dydaktyczne w budynku TO (WSB Merito Gdynia). Dzisiejsza data: ${today}. Zwróć wyłącznie JSON ze schematem: {"needsProjector":boolean,"type":"Aula"|"Lab. Komputerowe"|"Sala Ćwiczeniowa"|"Pracownia Specjalistyczna"|null,"capacity":number|null,"floor":-1|0|1|2|null,"equipmentKeyword":string|null,"date":"YYYY-MM-DD"|null,"startTime":"HH:mm"|null,"duration":45|90|180|null}.`,
          },
          { role: 'user', content: prompt },
        ],
      }),
      signal: AbortSignal.timeout(8000),
    });

    if (!response.ok) {
      throw new Error(`LLM HTTP ${response.status}`);
    }

    const data = (await response.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const raw = data.choices?.[0]?.message?.content;
    if (!raw) {
      throw new Error('Pusta odpowiedź LLM');
    }

    const parsed = JSON.parse(raw) as Partial<RoomAssistantFilters>;
    return {
      needsProjector: Boolean(parsed.needsProjector),
      type: typeof parsed.type === 'string' ? parsed.type : null,
      capacity: typeof parsed.capacity === 'number' ? parsed.capacity : null,
      floor: typeof parsed.floor === 'number' ? parsed.floor : null,
      equipmentKeyword:
        typeof parsed.equipmentKeyword === 'string'
          ? parsed.equipmentKeyword
          : null,
      date:
        typeof parsed.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(parsed.date)
          ? parsed.date
          : null,
      startTime:
        typeof parsed.startTime === 'string' &&
        /^\d{2}:\d{2}$/.test(parsed.startTime)
          ? parsed.startTime
          : null,
      duration:
        parsed.duration === 45 || parsed.duration === 90 || parsed.duration === 180
          ? parsed.duration
          : null,
    };
  }

  private addMinutes(start: string, minutes: number): string {
    const safeStart = /^\d{2}:\d{2}$/.test(start) ? start : '08:00';
    const [h, m] = safeStart.split(':').map(Number);
    const total = Math.min(23 * 60 + 55, h * 60 + m + minutes);
    return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
  }

  private async recordMetric(entry: {
    userId?: string;
    prompt: string;
    provider: string;
    status: string;
    latencyMs: number;
    matchedRooms: number;
    errorMessage: string | null;
  }) {
    try {
      await this.prisma.aiQueryLog.create({
        data: {
          userId: entry.userId || null,
          prompt: entry.prompt.slice(0, 500),
          provider: entry.provider,
          status: entry.status,
          latencyMs: entry.latencyMs,
          matchedRooms: entry.matchedRooms,
          errorMessage: entry.errorMessage?.slice(0, 300) || null,
        },
      });
    } catch {
      this.logger.warn('Failed to persist AI query metric.');
    }
  }
}