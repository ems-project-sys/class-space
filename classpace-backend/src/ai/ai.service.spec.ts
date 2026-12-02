import { AiService } from './ai.service';

describe('AiService', () => {
  const prisma = {
    aiQueryLog: { create: jest.fn().mockResolvedValue({ id: 'ai-1' }) },
  };
  const roomsService = {
    getAvailableRooms: jest.fn().mockResolvedValue([
      {
        id: '8',
        name: 'Pracownia VR i Pracownia Logistyki',
        building: 'TO',
        floor: 0,
        type: 'Pracownia Specjalistyczna',
        capacity: 24,
        hasProjector: true,
        equipment: ['Gogle VR', 'Pracownia VR'],
        isActive: true,
        hasIssue: false,
        issueDesc: '',
        bookings: [],
      },
    ]),
  };
  const config = {
    get: jest.fn().mockReturnValue(undefined),
  };

  let service: AiService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new AiService(
      prisma as never,
      roomsService as never,
      config as never,
    );
  });

  it('extracts VR lab, ground floor, capacity and projector from natural Polish query', () => {
    const filters = service.parseWithRules(
      'Potrzebuję pracowni VR z rzutnikiem na parterze dla 20 osób o 11:30 na 90 min',
    );

    expect(filters.type).toBe('Pracownia Specjalistyczna');
    expect(filters.equipmentKeyword).toBe('VR');
    expect(filters.floor).toBe(0);
    expect(filters.capacity).toBe(20);
    expect(filters.needsProjector).toBe(true);
    expect(filters.startTime).toBe('11:30');
    expect(filters.duration).toBe(90);
  });

  it('returns building TO directory hint for non-bookable rooms like library', async () => {
    const response = await service.analyzePrompt('Gdzie znajduje się biblioteka?', 'user-1');

    expect(response.navigationHint).toContain('pokój 13');
    expect(response.meta.provider).toBe('rules');
    expect(prisma.aiQueryLog.create).toHaveBeenCalled();
  });
});