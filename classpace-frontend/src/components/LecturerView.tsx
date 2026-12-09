import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  ApiService,
  type ApiReservation,
  type ApiRoom,
  type ApiRoomSchedule,
} from '../apiService.js';
import InlineNotice from './InlineNotice';

const ROOM_TYPES = [
  'Aula',
  'Sala Ćwiczeniowa',
  'Lab. Komputerowe',
  'Pracownia Specjalistyczna',
];

const FLOORS = [
  { value: null as number | null, label: 'Wszystkie piętra' },
  { value: -1, label: 'Piętro -1' },
  { value: 0, label: 'Parter (0)' },
  { value: 1, label: 'Piętro 1' },
  { value: 2, label: 'Piętro 2' },
];

const TIME_SLOTS = ['08:00', '09:45', '11:30', '13:15', '15:00', '16:45', '18:30', '20:15'];

const getErrorMessage = (error: unknown, fallback: string) =>
  error instanceof Error ? error.message : fallback;

const calculateEndTime = (start: string, duration: string) => {
  const [hours, minutes] = start.split(':').map(Number);
  const totalMinutes = Math.min(23 * 60 + 55, hours * 60 + minutes + Number(duration));
  return `${String(Math.floor(totalMinutes / 60)).padStart(2, '0')}:${String(
    totalMinutes % 60,
  ).padStart(2, '0')}`;
};

const formatFloor = (floor: number) => (floor === 0 ? 'Parter (0)' : `Piętro ${floor}`);

export default function LecturerView() {
  const [rooms, setRooms] = useState<ApiRoom[]>([]);
  const [reservations, setReservations] = useState<ApiReservation[]>([]);
  const [reservationTab, setReservationTab] = useState<'ACTIVE' | 'HISTORY'>('ACTIVE');

  const [selectedType, setSelectedType] = useState<string | null>(null);
  const [selectedFloor, setSelectedFloor] = useState<number | null>(null);
  const [needsProjector, setNeedsProjector] = useState(false);
  const [requiredCapacity, setRequiredCapacity] = useState('');
  const [equipmentFilter, setEquipmentFilter] = useState('');

  const [date, setDate] = useState(() => new Date().toLocaleDateString('en-CA'));
  const [time, setTime] = useState('08:00');
  const [duration, setDuration] = useState('90');

  const [assistantPrompt, setAssistantPrompt] = useState('');
  const [assistantFeedback, setAssistantFeedback] = useState<string | null>(null);
  const [assistantHint, setAssistantHint] = useState<string | null>(null);
  const [isAssistantLoading, setIsAssistantLoading] = useState(false);

  const [selectedRoom, setSelectedRoom] = useState<ApiRoom | null>(null);
  const [roomSchedule, setRoomSchedule] = useState<ApiRoomSchedule | null>(null);
  const [isScheduleLoading, setIsScheduleLoading] = useState(false);
  const [subject, setSubject] = useState('');

  const [showIssueForm, setShowIssueForm] = useState(false);
  const [issueDescription, setIssueDescription] = useState('');

  const [cancelTarget, setCancelTarget] = useState<ApiReservation | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [notice, setNotice] = useState<{
    message: string;
    type: 'success' | 'error' | 'info';
  } | null>(null);

  const loadData = useCallback(async () => {
    if (!date || !time || !duration) return;
    try {
      const endTime = calculateEndTime(time, duration);
      const [availableRooms, myReservations] = await Promise.all([
        ApiService.fetchAvailableRooms(date, time, endTime),
        ApiService.fetchMyReservations('ALL'),
      ]);
      setRooms(availableRooms);
      setReservations(myReservations);
    } catch (error: unknown) {
      setNotice({
        message: getErrorMessage(error, 'Nie udało się pobrać danych sal.'),
        type: 'error',
      });
    }
  }, [date, time, duration]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useEffect(() => {
    if (!selectedRoom) {
      setRoomSchedule(null);
      setShowIssueForm(false);
      setIssueDescription('');
      return;
    }
    let active = true;
    setIsScheduleLoading(true);
    ApiService.fetchRoomSchedule(selectedRoom.id, date)
      .then((schedule) => {
        if (active) setRoomSchedule(schedule);
      })
      .catch(() => {
        if (active) setRoomSchedule(null);
      })
      .finally(() => {
        if (active) setIsScheduleLoading(false);
      });

    return () => {
      active = false;
    };
  }, [selectedRoom, date]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setSelectedRoom(null);
        setCancelTarget(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const handleAssistantQuery = async (event: FormEvent) => {
    event.preventDefault();
    if (!assistantPrompt.trim()) return;

    setIsAssistantLoading(true);
    setAssistantFeedback(null);
    setAssistantHint(null);
    try {
      const endTime = calculateEndTime(time, duration);
      const result = await ApiService.parseRoomPrompt(assistantPrompt.trim(), {
        date,
        startTime: time,
        endTime,
      });

      const { filters } = result;
      setNeedsProjector(filters.needsProjector);
      setSelectedType(filters.type);
      setSelectedFloor(filters.floor);
      setRequiredCapacity(filters.capacity ? String(filters.capacity) : '');
      setEquipmentFilter(filters.equipmentKeyword || '');

      if (filters.date) setDate(filters.date);
      if (filters.startTime && TIME_SLOTS.includes(filters.startTime)) {
        setTime(filters.startTime);
      }
      if (filters.duration) setDuration(String(filters.duration));

      const summaryParts = [
        filters.type ? `Typ: ${filters.type}` : null,
        filters.floor !== null ? formatFloor(filters.floor) : null,
        filters.capacity ? `Miejsca: min. ${filters.capacity}` : null,
        filters.needsProjector ? 'Rzutnik' : null,
        filters.equipmentKeyword ? `Wyposażenie: ${filters.equipmentKeyword}` : null,
        filters.date ? `Data: ${filters.date}` : null,
      ].filter(Boolean);

      if (result.navigationHint) {
        setAssistantHint(`${result.navigationHint} (${result.meta.latencyMs} ms)`);
        if (summaryParts.length > 0) {
          setAssistantFeedback(`Zastosowane filtry: ${summaryParts.join(', ')}.`);
        }
      } else {
        setAssistantFeedback(
          summaryParts.length > 0
            ? `${result.message} Filtry: ${summaryParts.join(', ')} (${result.meta.latencyMs} ms).`
            : `${result.message} (${result.meta.latencyMs} ms).`,
        );
      }
    } catch (error: unknown) {
      setAssistantFeedback(
        getErrorMessage(error, 'Nie udało się połączyć z asystentem AI.'),
      );
    } finally {
      setIsAssistantLoading(false);
    }
  };

  const resetFilters = () => {
    setSelectedType(null);
    setSelectedFloor(null);
    setNeedsProjector(false);
    setRequiredCapacity('');
    setEquipmentFilter('');
    setAssistantFeedback(null);
    setAssistantHint(null);
  };

  const filteredRooms = useMemo(() => {
    const eqNeedle = equipmentFilter.trim().toLocaleLowerCase('pl-PL');
    return rooms.filter((room) => {
      if (
        selectedType &&
        !room.type.toLocaleLowerCase('pl-PL').includes(selectedType.toLocaleLowerCase('pl-PL'))
      ) {
        return false;
      }
      if (selectedFloor !== null && room.floor !== selectedFloor) {
        return false;
      }
      if (needsProjector && !room.hasProjector) {
        return false;
      }
      if (requiredCapacity && room.capacity < Number(requiredCapacity)) {
        return false;
      }
      if (eqNeedle) {
        const hay = `${room.id} ${room.name} ${room.type} ${(room.equipment || []).join(' ')}`.toLocaleLowerCase('pl-PL');
        if (!hay.includes(eqNeedle)) return false;
      }
      return true;
    });
  }, [rooms, selectedType, selectedFloor, needsProjector, requiredCapacity, equipmentFilter]);

  const todayStr = new Date().toLocaleDateString('en-CA');
  const activeReservations = useMemo(
    () => reservations.filter((r) => r.status === 'ACTIVE' && r.date >= todayStr),
    [reservations, todayStr],
  );
  const historyReservations = useMemo(
    () => reservations.filter((r) => r.status !== 'ACTIVE' || r.date < todayStr),
    [reservations, todayStr],
  );

  const handleBooking = async (event: FormEvent) => {
    event.preventDefault();
    if (!selectedRoom || !subject.trim() || isSubmitting) return;

    setIsSubmitting(true);
    try {
      await ApiService.bookRoom(
        selectedRoom.id,
        date,
        subject.trim(),
        time,
        calculateEndTime(time, duration),
      );
      setNotice({
        message: `Zarezerwowano salę ${selectedRoom.id} (${date}, ${time}–${calculateEndTime(time, duration)}).`,
        type: 'success',
      });
      setSelectedRoom(null);
      setSubject('');
      await loadData();
    } catch (error: unknown) {
      setNotice({
        message: getErrorMessage(error, 'Nie udało się zarezerwować sali.'),
        type: 'error',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleReportIssue = async (event: FormEvent) => {
    event.preventDefault();
    if (!selectedRoom || issueDescription.trim().length < 5 || isSubmitting) return;

    setIsSubmitting(true);
    try {
      await ApiService.reportIssue(selectedRoom.id, issueDescription.trim());
      setNotice({
        message: `Zgłoszono usterkę w sali ${selectedRoom.id}. Portiernia została powiadomiona.`,
        type: 'info',
      });
      setSelectedRoom(null);
      setIssueDescription('');
      setShowIssueForm(false);
      await loadData();
    } catch (error: unknown) {
      setNotice({
        message: getErrorMessage(error, 'Nie udało się zgłosić usterki.'),
        type: 'error',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const confirmCancelReservation = async (event: FormEvent) => {
    event.preventDefault();
    if (!cancelTarget || isSubmitting) return;

    setIsSubmitting(true);
    try {
      await ApiService.cancelRoom(cancelTarget.id, cancelReason.trim() || undefined);
      setNotice({
        message: `Rezerwacja sali ${cancelTarget.room.id} została anulowana.`,
        type: 'success',
      });
      setCancelTarget(null);
      setCancelReason('');
      await loadData();
    } catch (error: unknown) {
      setNotice({
        message: getErrorMessage(error, 'Nie udało się anulować rezerwacji.'),
        type: 'error',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleExportIcs = async (reservation: ApiReservation) => {
    try {
      await ApiService.downloadReservationIcs(
        reservation.id,
        `classspace-sala-${reservation.room.id.replace('/', '-')}-${reservation.date}.ics`,
      );
      setNotice({ message: 'Pobrano plik kalendarza (.ics).', type: 'success' });
    } catch (error: unknown) {
      setNotice({
        message: getErrorMessage(error, 'Nie udało się pobrać pliku .ics.'),
        type: 'error',
      });
    }
  };

  const displayedReservations =
    reservationTab === 'ACTIVE' ? activeReservations : historyReservations;

  return (
    <div className="lecturer-dashboard">
      <InlineNotice
        message={notice?.message || null}
        type={notice?.type || 'info'}
        onDismiss={() => setNotice(null)}
      />

      <section className="ai-bar" aria-labelledby="ai-heading">
        <h2 id="ai-heading" className="panel-subtitle">
          Asystent AI – wyszukiwanie sal i budynku TO
        </h2>
        <form onSubmit={handleAssistantQuery} className="ai-input-wrapper">
          <label htmlFor="ai-prompt-input" className="sr-only">
            Opisz potrzebną salę lub zapytaj o pomieszczenie
          </label>
          <input
            id="ai-prompt-input"
            className="ai-input"
            value={assistantPrompt}
            onChange={(event) => setAssistantPrompt(event.target.value)}
            placeholder="Np. 'Pracownia VR na parterze dla 20 osób' albo 'Gdzie jest biblioteka?'"
          />
          <button type="submit" className="btn-ai" disabled={isAssistantLoading}>
            {isAssistantLoading ? 'Analiza...' : 'Szukaj'}
          </button>
        </form>
        {assistantHint && (
          <div className="ai-hint-box" role="status">
            <strong>Informacja o budynku TO:</strong> {assistantHint}
          </div>
        )}
        {assistantFeedback && !isAssistantLoading && (
          <div className="ai-status" role="status">
            {assistantFeedback}
          </div>
        )}
      </section>

      <section className="filter-bar" aria-label="Filtry sal">
        <div className="filter-pills">
          {ROOM_TYPES.map((type) => (
            <button
              type="button"
              key={type}
              aria-pressed={selectedType === type}
              className={`pill ${selectedType === type ? 'active' : ''}`}
              onClick={() => setSelectedType(selectedType === type ? null : type)}
            >
              {type}
            </button>
          ))}
        </div>

        <div className="filter-controls">
          <label className="inline-field">
            Piętro
            <select
              value={selectedFloor === null ? '' : String(selectedFloor)}
              onChange={(e) =>
                setSelectedFloor(e.target.value === '' ? null : Number(e.target.value))
              }
            >
              {FLOORS.map((f) => (
                <option key={f.label} value={f.value === null ? '' : String(f.value)}>
                  {f.label}
                </option>
              ))}
            </select>
          </label>

          <button
            type="button"
            aria-pressed={needsProjector}
            className={`pill ${needsProjector ? 'active' : ''}`}
            onClick={() => setNeedsProjector((prev) => !prev)}
          >
            Wymagany rzutnik
          </button>

          <label className="inline-field">
            Min. osób
            <input
              type="number"
              min="1"
              max="300"
              placeholder="np. 24"
              value={requiredCapacity}
              onChange={(event) => setRequiredCapacity(event.target.value)}
            />
          </label>

          <label className="inline-field">
            Wyposażenie / nazwa
            <input
              type="text"
              placeholder="np. VR, RFID, Elektronika"
              value={equipmentFilter}
              onChange={(event) => setEquipmentFilter(event.target.value)}
            />
          </label>

          {(selectedType ||
            selectedFloor !== null ||
            needsProjector ||
            requiredCapacity ||
            equipmentFilter) && (
            <button type="button" className="btn btn-outline btn-sm" onClick={resetFilters}>
              Wyczyść filtry
            </button>
          )}
        </div>
      </section>

      <section className="booking-date-bar" aria-label="Wybór terminu rezerwacji">
        <label>
          Data
          <input
            type="date"
            value={date}
            min={todayStr}
            onChange={(event) => setDate(event.target.value)}
          />
        </label>
        <label>
          Godzina rozpoczęcia
          <select value={time} onChange={(event) => setTime(event.target.value)}>
            {TIME_SLOTS.map((slot) => (
              <option key={slot} value={slot}>
                {slot}
              </option>
            ))}
          </select>
        </label>
        <label>
          Czas trwania
          <select value={duration} onChange={(event) => setDuration(event.target.value)}>
            <option value="45">45 min</option>
            <option value="90">90 min</option>
            <option value="180">180 min</option>
          </select>
        </label>
        <div className="slot-summary">
          Wybrany blok: <strong>{time} – {calculateEndTime(time, duration)}</strong>
        </div>
      </section>

      <h2 className="section-title">
        Dostępne sale w budynku TO ({filteredRooms.length})
      </h2>
      <div className="grid">
        {filteredRooms.map((room) => (
          <button
            type="button"
            key={room.id}
            className="card room-card-button"
            onClick={() => setSelectedRoom(room)}
          >
            <div className="room-card-top">
              <h3>Sala {room.id}</h3>
              <span className="badge badge-subtle">
                {room.building} &middot; {formatFloor(room.floor)}
              </span>
            </div>
            <p className="room-card-name">{room.name || room.type}</p>
            <p className="room-card-type">{room.type}</p>
            {room.equipment && room.equipment.length > 0 && (
              <div className="equipment-tags">
                {room.equipment.slice(0, 3).map((item) => (
                  <span key={item} className="tag">
                    {item}
                  </span>
                ))}
              </div>
            )}
            <div className="room-card-meta">
              <span>Miejsca: {room.capacity}</span>
              <span>Rzutnik: {room.hasProjector ? 'Tak' : 'Nie'}</span>
            </div>
          </button>
        ))}
        {filteredRooms.length === 0 && (
          <div className="empty-rooms">
            Brak dostępnych sal spełniających wybrane kryteria w tym terminie.
          </div>
        )}
      </div>

      <section className="reservations-section" aria-labelledby="my-res-heading">
        <div className="section-header-row">
          <h2 id="my-res-heading" className="section-title">
            Moje rezerwacje
          </h2>
          <div className="tabs-inline" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={reservationTab === 'ACTIVE'}
              className={`pill ${reservationTab === 'ACTIVE' ? 'active' : ''}`}
              onClick={() => setReservationTab('ACTIVE')}
            >
              Nadchodzące ({activeReservations.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={reservationTab === 'HISTORY'}
              className={`pill ${reservationTab === 'HISTORY' ? 'active' : ''}`}
              onClick={() => setReservationTab('HISTORY')}
            >
              Historia ({historyReservations.length})
            </button>
          </div>
        </div>

        <div className="reservation-list">
          {displayedReservations.length === 0 ? (
            <p className="reservation-empty">
              {reservationTab === 'ACTIVE'
                ? 'Nie masz aktywnych rezerwacji.'
                : 'Brak archiwalnych lub anulowanych rezerwacji.'}
            </p>
          ) : (
            displayedReservations.map((reservation) => (
              <div
                className={`reservation-card ${
                  reservation.status === 'CANCELLED' ? 'reservation-cancelled' : ''
                }`}
                key={reservation.id}
              >
                <div>
                  <div className="reservation-title-row">
                    <h3>
                      Sala {reservation.room.id} – {reservation.room.name || reservation.room.type}
                    </h3>
                    <span
                      className={`badge ${
                        reservation.status === 'ACTIVE' ? 'badge-success' : 'badge-taken'
                      }`}
                    >
                      {reservation.status === 'ACTIVE' ? 'Aktywna' : 'Anulowana'}
                    </span>
                  </div>
                  <p>
                    Budynek {reservation.room.building}, {formatFloor(reservation.room.floor)} &middot;{' '}
                    <strong>{reservation.date}</strong> | {reservation.startTime} – {reservation.endTime}
                  </p>
                  <p>Temat: {reservation.subject}</p>
                  {reservation.cancelReason && (
                    <p className="cancel-reason-note">
                      Powód anulowania: {reservation.cancelReason}
                    </p>
                  )}
                </div>

                {reservation.status === 'ACTIVE' && (
                  <div className="card-actions">
                    <button
                      type="button"
                      className="btn btn-outline btn-sm"
                      onClick={() => void handleExportIcs(reservation)}
                    >
                      Kalendarz (.ics)
                    </button>
                    <button
                      type="button"
                      className="btn btn-danger-outline btn-sm"
                      onClick={() => {
                        setCancelTarget(reservation);
                        setCancelReason('');
                      }}
                    >
                      Anuluj
                    </button>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      </section>

      {/* Modal szczegółów, harmonogramu i rezerwacji sali */}
      {selectedRoom && (
        <div
          className="modal-overlay"
          role="dialog"
          aria-modal="true"
          aria-labelledby="modal-room-title"
          onClick={() => setSelectedRoom(null)}
        >
          <div className="modal-content" onClick={(event) => event.stopPropagation()}>
            <button
              type="button"
              className="modal-close"
              aria-label="Zamknij okno"
              onClick={() => setSelectedRoom(null)}
            >
              &times;
            </button>
            <h2 id="modal-room-title">
              Sala {selectedRoom.id} – {selectedRoom.name}
            </h2>
            <p className="modal-room-details">
              Budynek {selectedRoom.building}, {formatFloor(selectedRoom.floor)} &middot;{' '}
              {selectedRoom.type} &middot; {selectedRoom.capacity} os. &middot;{' '}
              {selectedRoom.hasProjector ? 'Rzutnik' : 'Brak rzutnika'}
            </p>

            <div className="timeline-container">
              <strong>Harmonogram dostępności na {date}</strong>
              {isScheduleLoading ? (
                <p className="helper-text">Ładowanie harmonogramu...</p>
              ) : roomSchedule ? (
                <div className="schedule-grid">
                  {roomSchedule.slots.map((slot) => (
                    <div
                      key={slot.startTime}
                      className={`schedule-cell ${slot.isBooked ? 'slot-booked' : 'slot-free'}`}
                      title={
                        slot.isBooked
                          ? `Zajęte: ${slot.subject} (${slot.bookedBy})`
                          : 'Wolny blok'
                      }
                    >
                      <span>{slot.startTime}</span>
                      <small>{slot.isBooked ? 'Zajęta' : 'Wolna'}</small>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="helper-text">Nie udało się pobrać harmonogramu.</p>
              )}
            </div>

            <form onSubmit={handleBooking}>
              <div className="input-group">
                <label htmlFor="booking-subject">Przedmiot / cel rezerwacji</label>
                <input
                  id="booking-subject"
                  className="form-input"
                  value={subject}
                  onChange={(event) => setSubject(event.target.value)}
                  placeholder="np. Programowanie obiektowe – laboratorium"
                  minLength={2}
                  required
                />
              </div>
              <div className="modal-booking-summary">
                <span>Data: {date}</span>
                <span>
                  Godziny: {time} – {calculateEndTime(time, duration)}
                </span>
              </div>
              <button
                type="submit"
                className="btn btn-primary btn-full"
                disabled={isSubmitting}
              >
                {isSubmitting ? 'Rezerwowanie...' : 'Zatwierdź rezerwację'}
              </button>
            </form>

            <div className="modal-issue-toggle">
              <button
                type="button"
                className="btn-link"
                onClick={() => setShowIssueForm((prev) => !prev)}
              >
                {showIssueForm ? 'Ukryj zgłoszenie usterki' : 'Zgłoś usterkę sprzętu w tej sali'}
              </button>
            </div>

            {showIssueForm && (
              <form className="issue-inline-form" onSubmit={handleReportIssue}>
                <div className="input-group">
                  <label htmlFor="issue-desc-input">Opis usterki (min. 5 znaków)</label>
                  <input
                    id="issue-desc-input"
                    className="form-input"
                    value={issueDescription}
                    onChange={(e) => setIssueDescription(e.target.value)}
                    placeholder="np. Brak sygnału HDMI w rzutniku"
                    minLength={5}
                    required
                  />
                </div>
                <button
                  type="submit"
                  className="btn btn-danger-outline btn-full"
                  disabled={isSubmitting}
                >
                  {isSubmitting ? 'Wysyłanie...' : 'Wyślij zgłoszenie do portierni'}
                </button>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Modal potwierdzenia anulowania rezerwacji */}
      {cancelTarget && (
        <div
          className="modal-overlay"
          role="dialog"
          aria-modal="true"
          aria-labelledby="cancel-modal-title"
          onClick={() => setCancelTarget(null)}
        >
          <div className="modal-content" onClick={(event) => event.stopPropagation()}>
            <button
              type="button"
              className="modal-close"
              aria-label="Zamknij okno"
              onClick={() => setCancelTarget(null)}
            >
              &times;
            </button>
            <h2 id="cancel-modal-title">Potwierdź anulowanie rezerwacji</h2>
            <p className="modal-room-details">
              Sala {cancelTarget.room.id} &middot; {cancelTarget.date} ({cancelTarget.startTime}–
              {cancelTarget.endTime}) &middot; {cancelTarget.subject}
            </p>
            <form onSubmit={confirmCancelReservation}>
              <div className="input-group">
                <label htmlFor="cancel-reason-input">Powód anulowania (opcjonalnie)</label>
                <input
                  id="cancel-reason-input"
                  className="form-input"
                  value={cancelReason}
                  onChange={(e) => setCancelReason(e.target.value)}
                  placeholder="np. Zmiana terminu zajęć"
                  maxLength={300}
                />
              </div>
              <div className="modal-actions">
                <button
                  type="button"
                  className="btn btn-outline"
                  onClick={() => setCancelTarget(null)}
                  disabled={isSubmitting}
                >
                  Wróć
                </button>
                <button type="submit" className="btn btn-danger" disabled={isSubmitting}>
                  {isSubmitting ? 'Anulowanie...' : 'Potwierdź anulowanie'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}